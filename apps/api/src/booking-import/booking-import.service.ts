import { BadRequestException, ConflictException, HttpException, Injectable, Logger } from "@nestjs/common";
import type {
  ImportBookingsRequest,
  ImportBookingsResponse,
  BookingConflict,
  BookingConflictResponse,
  ImportProblem,
  ImportRowOutcome,
  ImportRowResult,
} from "@booking/shared-types";
import type { Prisma } from "../../generated/prisma/index.js";
import { AvailabilityService } from "../booking/availability.service.js";
import { BookingRefusedException } from "../booking/booking-refused.exception.js";
import { lockBookingDay } from "../booking/booking-lock.js";
import { BookingService } from "../booking/booking.service.js";
import { phoneKey } from "../common/phone-key.js";
import { parseTimeOfDay, zonedTimeToUtc } from "../common/timezone.js";
import { toSmsNumber } from "../notifications/sms-number.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { nameMatcher, type MatchResult, type NamedItem } from "./catalog-match.js";
import { ImportFileException, describeProblems } from "./import-problems.js";
import { parseImportTable, type ParsedRow, type TemplateLang } from "./import-rows.js";
import { readSheet } from "./import-sheet.js";
import { buildImportTemplate } from "./import-template.js";

/** The request body's limit is 1 MiB, so a file up to ~700 KB (base64 inflates by a third) — far beyond 1000 bookings. */
const MAX_FILE_CHARS = 1_000_000;
/** A check tries every row in one transaction; a full file of 1000 takes well under this. */
const CHECK_TIMEOUT_MS = 120_000;
/** Bookings of one day written per transaction: a fraction of a second, which is how long a customer booking that day may wait. */
const BATCH_ROWS = 25;
const BATCH_TIMEOUT_MS = 30_000;

interface Professional extends NamedItem {
  isActive: boolean;
  locationId: string | null;
}

interface Catalog {
  timezone: string;
  ownerUserId: string;
  services: (q: string) => MatchResult<NamedItem>;
  professionals: (q: string) => MatchResult<Professional>;
  branches: (q: string) => MatchResult<NamedItem>;
  activeBranches: NamedItem[];
}

/** Thrown at the end of a check so its transaction is rolled back, carrying what it found. */
class CheckOnly extends Error {
  constructor(readonly rows: ImportRowResult[]) {
    super("check only");
  }
}

/**
 * R650: a business's upcoming bookings, from a spreadsheet the platform admin
 * — or, in the CMS, the owner (R720) — uploads. Every row goes through the same path as a booking staff enter in
 * the CMS (`BookingService.createIn`: services and who does them, the branch,
 * clashes as R60 warnings), a day at a time. A check is one transaction that
 * is rolled back and takes no day lock; an import commits small batches, each
 * of one day behind that day's lock (R260), so a business that is open for
 * bookings stays open meanwhile. Rows the file gets wrong are reported, never
 * guessed at, and a booking already in the calendar is skipped, so the same
 * file can be imported again after fixing a few rows, or after a failure.
 */
@Injectable()
export class BookingImportService {
  private readonly logger = new Logger(BookingImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenantContext: TenantContextService,
    private readonly booking: BookingService,
    private readonly availability: AvailabilityService,
  ) {}

  /** The business's template, with its own services, professionals and branches in the dropdowns. */
  async template(lang: TemplateLang = "ka"): Promise<{ fileName: string; file: Buffer }> {
    const { tenantId } = this.tenantContext.current;
    const { subdomain, services, professionals, branches } = await this.prisma.forTenant(async (tx) => ({
      subdomain: (await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { subdomain: true } })).subdomain,
      services: await tx.service.findMany({ where: { tenantId, isActive: true }, select: { name: true }, orderBy: [{ position: "asc" }, { name: "asc" }] }),
      professionals: await tx.professional.findMany({ where: { tenantId, isActive: true }, select: { name: true }, orderBy: { name: "asc" } }),
      branches: await tx.location.findMany({ where: { tenantId, isActive: true }, select: { name: true }, orderBy: { position: "asc" } }),
    }));
    const file = await buildImportTemplate({
      services: services.map((s) => s.name),
      professionals: professionals.map((p) => p.name),
      branches: branches.map((b) => b.name),
    }, lang);
    return { fileName: `bookings-${subdomain}.xlsx`, file };
  }

  async run(request: ImportBookingsRequest): Promise<ImportBookingsResponse> {
    const commit = request?.commit;
    const override = request?.bookOverClashes ?? false;
    if (typeof commit !== "boolean") throw new BadRequestException("commit must be true or false");
    if (typeof override !== "boolean") throw new BadRequestException("bookOverClashes must be true or false");
    if (typeof request.data !== "string" || request.data === "") throw new ImportFileException({ code: "file_missing" });
    if (request.data.length > MAX_FILE_CHARS) throw new ImportFileException({ code: "file_too_big" });

    const table = parseImportTable(await readSheet(Buffer.from(request.data, "base64")));
    if (!table.ok) throw new ImportFileException(table.problem);
    const catalog = await this.loadCatalog();
    const { tenantId } = this.tenantContext.current;

    const batches = dayBatches(table.rows);
    const found = commit ? await this.importBatches(batches, catalog, override) : await this.checkBatches(batches, catalog, override);
    // Tried a day at a time, answered in the file's order.
    const rows = found.sort((a, b) => a.row - b.row);

    const counts: Record<ImportRowOutcome, number> = { ready: 0, imported: 0, duplicate: 0, clash: 0, error: 0 };
    for (const row of rows) counts[row.outcome]++;
    if (commit) this.logger.log(`imported ${counts.imported} bookings into ${tenantId} (${rows.length} rows; ${JSON.stringify(counts)})`);
    return { committed: commit, rows, counts };
  }

  /** Every row as the import would try it, each seeing the ones before it; then nothing is kept. */
  private async checkBatches(batches: ParsedRow[][], catalog: Catalog, override: boolean): Promise<ImportRowResult[]> {
    const seen = new Map<string, number>();
    try {
      return await this.prisma.forTenant(
        async (tx) => {
          const results: ImportRowResult[] = [];
          for (const row of batches.flat()) results.push(await this.importRow(tx, row, catalog, { commit: false, override, seen }));
          throw new CheckOnly(results);
        },
        { timeoutMs: CHECK_TIMEOUT_MS },
      );
    } catch (error) {
      if (error instanceof CheckOnly) return error.rows;
      throw error;
    }
  }

  /**
   * One day's lock per transaction, so an import can't deadlock with a booking
   * or with another import. If one fails, what was imported before it stays and
   * is reported; the rest is marked as not imported.
   */
  private async importBatches(batches: ParsedRow[][], catalog: Catalog, override: boolean): Promise<ImportRowResult[]> {
    const { tenantId } = this.tenantContext.current;
    const seen = new Map<string, number>();
    const results: ImportRowResult[] = [];
    for (const [index, batch] of batches.entries()) {
      const date = batch[0]?.date;
      try {
        results.push(
          ...(await this.prisma.forTenant(
            async (tx) => {
              if (date) await lockBookingDay(tx, tenantId, date);
              const done: ImportRowResult[] = [];
              for (const row of batch) done.push(await this.importRow(tx, row, catalog, { commit: true, override, seen }));
              return done;
            },
            { timeoutMs: BATCH_TIMEOUT_MS },
          )),
        );
      } catch (error) {
        if (!results.some((row) => row.outcome === "imported")) throw error;
        this.logger.error(`import into ${tenantId} stopped partway: ${(error as Error).message}`);
        const left = batches.slice(index).flat();
        return [...results, ...left.map((row) => rowResult(row, "error", [{ code: "not_imported" }]))];
      }
    }
    return results;
  }

  private async importRow(
    tx: Prisma.TransactionClient,
    row: ParsedRow,
    catalog: Catalog,
    run: { commit: boolean; override: boolean; seen: Map<string, number> },
  ): Promise<ImportRowResult> {
    const result = (outcome: ImportRowOutcome, problems: ImportProblem[] = [], professional?: string | null) => rowResult(row, outcome, problems, professional);
    const problems = [...row.problems];

    // R400: a customer is their phone; one that can't be texted gets no reminder (R610) either.
    if (row.phone && toSmsNumber(row.phone) === null) {
      problems.push({ code: "phone_invalid", values: { value: row.phone } });
    }
    const services = row.services.map((name) => catalog.services(name));
    for (const match of services) if ("problem" in match) problems.push(match.problem);
    const professional = row.professional ? catalog.professionals(row.professional) : null;
    if (professional && "problem" in professional) problems.push(professional.problem);
    const named = professional && "item" in professional ? professional.item : null;

    // R150: the branch — named, or the only one, or where the named professional works.
    let locationId: string | null = null;
    if (row.branch) {
      const branch = catalog.branches(row.branch);
      if ("problem" in branch) problems.push(branch.problem);
      else locationId = branch.item.id;
    } else if (catalog.activeBranches.length === 1) {
      locationId = catalog.activeBranches[0]?.id ?? null;
    } else if (catalog.activeBranches.length > 1) {
      locationId = named?.locationId ?? null;
      if (!locationId) problems.push({ code: "branch_missing" });
    }

    let startAt: Date | null = null;
    if (row.date && row.time) {
      startAt = zonedTimeToUtc(row.date, parseTimeOfDay(row.time), catalog.timezone);
      if (startAt.getTime() < Date.now()) problems.push({ code: "in_the_past" });
    }
    if (problems.length > 0 || !startAt) return result("error", problems);

    // Already in the calendar, or earlier in this file: skipped, so a file can be imported twice.
    const key = `${phoneKey(row.phone)} ${startAt.toISOString()}`;
    const earlier = run.seen.get(key);
    if (earlier !== undefined) return result("duplicate", [{ code: "duplicate_in_file", values: { row: earlier } }]);
    run.seen.set(key, row.row);
    const existing = await tx.appointment.findFirst({
      where: { tenantId: this.tenantContext.current.tenantId, phoneKey: phoneKey(row.phone), startAt, status: { not: "cancelled" } },
      select: { id: true },
    });
    if (existing) return result("duplicate", [{ code: "duplicate_in_calendar" }]);

    const serviceIds = services.map((match) => ("item" in match ? match.item.id : ""));
    try {
      // R450: left blank, it goes to whoever is free then — seeing the rows imported before it.
      const professionalId =
        named?.id ?? (await this.availability.pickProfessionalAtIn(tx, { serviceIds, locationId, date: row.date, time: row.time }));
      if (!professionalId) {
        // Not a clash: booking over clashes can't help when there's nobody to book it with.
        return result("error", [{ code: "nobody_free" }], null);
      }
      const { appointment } = await this.booking.createIn(tx, {
        serviceIds,
        professionalId,
        locationId,
        date: row.date,
        time: row.time,
        userName: row.customer,
        phoneNumber: row.phone,
        notes: row.notes || null,
        // Entered on the owner's behalf: a staff booking, not an online one (R370 counts those).
        createdByUserId: catalog.ownerUserId,
        override: run.override,
      }, { lockDay: run.commit });
      return result(run.commit ? "imported" : "ready", [], appointment.professional?.name ?? null);
    } catch (error) {
      if (error instanceof ConflictException) {
        const body = error.getResponse() as Partial<BookingConflictResponse>;
        if (body.code === "booking_conflict") return result("clash", clashProblems(body.conflicts ?? [], named?.name ?? ""));
      }
      if (error instanceof BookingRefusedException) return result("error", [{ code: error.code, values: error.values }]);
      if (error instanceof HttpException) return result("error", [{ code: "other", values: { reason: httpMessage(error) } }]);
      throw error;
    }
  }

  private async loadCatalog(): Promise<Catalog> {
    const { tenantId } = this.tenantContext.current;
    const data = await this.prisma.forTenant(async (tx) => ({
      tenant: await tx.tenant.findUniqueOrThrow({ where: { id: tenantId }, select: { timezone: true } }),
      owner: await tx.tenantUser.findFirst({ where: { tenantId, role: "owner" }, orderBy: { createdAt: "asc" }, select: { id: true } }),
      services: await tx.service.findMany({ where: { tenantId }, select: { id: true, name: true, nameI18n: true } }),
      professionals: await tx.professional.findMany({ where: { tenantId }, select: { id: true, name: true, nameI18n: true, isActive: true, locationId: true } }),
      locations: await tx.location.findMany({ where: { tenantId }, select: { id: true, name: true, nameI18n: true, isActive: true } }),
    }));
    if (!data.owner) throw new ConflictException("This business has no owner account to enter the bookings for.");
    const activeBranches = data.locations.filter((location) => location.isActive);
    return {
      timezone: data.tenant.timezone,
      ownerUserId: data.owner.id,
      // Deactivated ones are matched too, so the booking path can say they're deactivated.
      services: nameMatcher(data.services, "service"),
      professionals: nameMatcher(data.professionals, "professional"),
      branches: nameMatcher(data.locations, "branch"),
      activeBranches,
    };
  }
}

/** The rows a day at a time, in the file's order within a day, and at most BATCH_ROWS together. Rows without a date come first. */
export function dayBatches(rows: readonly ParsedRow[]): ParsedRow[][] {
  const days = new Map<string, ParsedRow[]>();
  for (const row of rows) days.set(row.date, [...(days.get(row.date) ?? []), row]);
  return [...days.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([, day]) => Array.from({ length: Math.ceil(day.length / BATCH_ROWS) }, (_, index) => day.slice(index * BATCH_ROWS, (index + 1) * BATCH_ROWS)));
}

function rowResult(row: ParsedRow, outcome: ImportRowOutcome, problems: ImportProblem[], professional: string | null = row.professional || null): ImportRowResult {
  return {
    row: row.row,
    outcome,
    message: describeProblems(problems),
    problems,
    date: row.date,
    time: row.time,
    customer: row.customer,
    services: row.services,
    professional,
  };
}

/** R60's warnings, each said once. */
function clashProblems(conflicts: readonly BookingConflict[], professional: string): ImportProblem[] {
  const byText = new Map<string, ImportProblem>();
  for (const conflict of conflicts) {
    const name = conflict.professionalName ?? professional;
    byText.set(`${conflict.type} ${name}`, { code: `clash_${conflict.type}`, values: { professional: name } });
  }
  return [...byText.values()];
}

function httpMessage(error: HttpException): string {
  const body = error.getResponse();
  if (typeof body === "string") return body;
  const message = (body as { message?: unknown }).message;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : error.message;
}
