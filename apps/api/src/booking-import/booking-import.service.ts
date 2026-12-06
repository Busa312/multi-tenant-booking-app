import { BadRequestException, ConflictException, HttpException, Injectable, Logger } from "@nestjs/common";
import type {
  AdminImportBookingsRequest,
  AdminImportBookingsResponse,
  BookingConflict,
  BookingConflictResponse,
  ImportRowOutcome,
  ImportRowResult,
} from "@booking/shared-types";
import type { Prisma } from "../../generated/prisma/index.js";
import { AvailabilityService } from "../booking/availability.service.js";
import { BookingService } from "../booking/booking.service.js";
import { phoneKey } from "../common/phone-key.js";
import { parseTimeOfDay, zonedTimeToUtc } from "../common/timezone.js";
import { toSmsNumber } from "../notifications/sms-number.js";
import { PrismaService } from "../prisma/prisma.service.js";
import { TenantContextService } from "../tenant/tenant-context.service.js";
import { nameMatcher, type MatchResult, type NamedItem } from "./catalog-match.js";
import { parseImportTable, type ParsedRow } from "./import-rows.js";
import { readSheet } from "./import-sheet.js";
import { buildImportTemplate } from "./import-template.js";

/** The request body's limit is 1 MiB, so a file up to ~700 KB (base64 inflates by a third) — far beyond 1000 bookings. */
const MAX_FILE_CHARS = 1_000_000;
/** Every row is tried in one transaction; a full file of 1000 takes well under this. */
const IMPORT_TIMEOUT_MS = 120_000;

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
 * uploads. Every row goes through the same path as a booking staff enter in
 * the CMS (`BookingService.createIn`: services and who does them, the branch,
 * the day lock, clashes as R60 warnings), all in one transaction: a check
 * rolls it back, an import commits it. Rows the file gets wrong are reported,
 * never guessed at, and a booking already in the calendar is skipped, so the
 * same file can be imported again after fixing a few rows.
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
  async template(): Promise<{ fileName: string; file: Buffer }> {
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
    });
    return { fileName: `bookings-${subdomain}.xlsx`, file };
  }

  async run(request: AdminImportBookingsRequest): Promise<AdminImportBookingsResponse> {
    const commit = request?.commit;
    const override = request?.bookOverClashes ?? false;
    if (typeof commit !== "boolean") throw new BadRequestException("commit must be true or false");
    if (typeof override !== "boolean") throw new BadRequestException("bookOverClashes must be true or false");
    if (typeof request.data !== "string" || request.data === "") throw new BadRequestException("Choose a file first.");
    if (request.data.length > MAX_FILE_CHARS) throw new BadRequestException("The file is too big. Split it into smaller files.");

    const table = parseImportTable(await readSheet(Buffer.from(request.data, "base64")));
    if (!table.ok) throw new BadRequestException(table.problem);
    const catalog = await this.loadCatalog();
    const { tenantId } = this.tenantContext.current;

    let rows: ImportRowResult[];
    try {
      rows = await this.prisma.forTenant(
        async (tx) => {
          const seen = new Map<string, number>();
          const results: ImportRowResult[] = [];
          for (const row of table.rows) results.push(await this.importRow(tx, row, catalog, { commit, override, seen }));
          if (!commit) throw new CheckOnly(results);
          return results;
        },
        { timeoutMs: IMPORT_TIMEOUT_MS },
      );
    } catch (error) {
      if (!(error instanceof CheckOnly)) throw error;
      rows = error.rows;
    }

    const counts: Record<ImportRowOutcome, number> = { ready: 0, imported: 0, duplicate: 0, clash: 0, error: 0 };
    for (const row of rows) counts[row.outcome]++;
    if (commit) this.logger.log(`imported ${counts.imported} bookings into ${tenantId} (${rows.length} rows; ${JSON.stringify(counts)})`);
    return { committed: commit, rows, counts };
  }

  private async importRow(
    tx: Prisma.TransactionClient,
    row: ParsedRow,
    catalog: Catalog,
    run: { commit: boolean; override: boolean; seen: Map<string, number> },
  ): Promise<ImportRowResult> {
    const result = (outcome: ImportRowOutcome, message: string | null, professional: string | null = row.professional || null): ImportRowResult => ({
      row: row.row,
      outcome,
      message,
      date: row.date,
      time: row.time,
      customer: row.customer,
      services: row.services,
      professional,
    });
    const problems = [...row.problems];

    // R400: a customer is their phone; one that can't be texted gets no reminder (R610) either.
    if (row.phone && toSmsNumber(row.phone) === null) {
      problems.push(`"${row.phone}" isn't a phone number that can be texted: give a Georgian mobile (5XX XX XX XX) or the country code (+995 …).`);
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
      if (!locationId) problems.push("The branch is missing: the business has several.");
    }

    let startAt: Date | null = null;
    if (row.date && row.time) {
      startAt = zonedTimeToUtc(row.date, parseTimeOfDay(row.time), catalog.timezone);
      if (startAt.getTime() < Date.now()) problems.push("It's in the past: only upcoming bookings are imported.");
    }
    if (problems.length > 0 || !startAt) return result("error", problems.join(" "));

    // Already in the calendar, or earlier in this file: skipped, so a file can be imported twice.
    const key = `${phoneKey(row.phone)} ${startAt.toISOString()}`;
    const earlier = run.seen.get(key);
    if (earlier !== undefined) return result("duplicate", `Same customer and time as row ${earlier}.`);
    run.seen.set(key, row.row);
    const existing = await tx.appointment.findFirst({
      where: { tenantId: this.tenantContext.current.tenantId, phoneKey: phoneKey(row.phone), startAt, status: { not: "cancelled" } },
      select: { id: true },
    });
    if (existing) return result("duplicate", "Already in the calendar.");

    const serviceIds = services.map((match) => ("item" in match ? match.item.id : ""));
    try {
      // R450: left blank, it goes to whoever is free then — seeing the rows imported before it.
      const professionalId =
        named?.id ?? (await this.availability.pickProfessionalAtIn(tx, { serviceIds, locationId, date: row.date, time: row.time }));
      if (!professionalId) {
        // Not a clash: booking over clashes can't help when there's nobody to book it with.
        return result("error", "Nobody who does these services is free then. Name a professional to book it anyway.", null);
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
      });
      return result(run.commit ? "imported" : "ready", null, appointment.professional?.name ?? null);
    } catch (error) {
      if (error instanceof ConflictException) {
        const body = error.getResponse() as Partial<BookingConflictResponse>;
        if (body.code === "booking_conflict") return result("clash", describeConflicts(body.conflicts ?? []));
      }
      if (error instanceof HttpException) return result("error", httpMessage(error));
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

const CONFLICT_TEXT: Record<BookingConflict["type"], string> = {
  appointment: "overlaps another booking",
  outside_business_hours: "is outside working hours",
  time_off: "falls in time off",
  hold: "overlaps a time a customer is booking online",
};

/** R60's warnings, as one sentence. */
function describeConflicts(conflicts: readonly BookingConflict[]): string {
  const parts = [...new Set(conflicts.map((conflict) => {
    const who = conflict.professionalName ? `${conflict.professionalName} ` : "";
    return `${who}${CONFLICT_TEXT[conflict.type]}`;
  }))];
  return parts.length > 0 ? `Clash: ${parts.join("; ")}.` : "Clash with the calendar.";
}

function httpMessage(error: HttpException): string {
  const body = error.getResponse();
  if (typeof body === "string") return body;
  const message = (body as { message?: unknown }).message;
  return Array.isArray(message) ? message.join(", ") : typeof message === "string" ? message : error.message;
}
