import { BadRequestException, ConflictException } from "@nestjs/common";
import type { AdminImportBookingsRequest } from "@booking/shared-types";
import type { AvailabilityService } from "../booking/availability.service.js";
import type { BookingService } from "../booking/booking.service.js";
import type { PrismaService } from "../prisma/prisma.service.js";
import type { TenantContextService } from "../tenant/tenant-context.service.js";
import { BookingImportService } from "./booking-import.service.js";

const TENANT = "11111111-1111-1111-1111-111111111111";
const OWNER = "owner-user";
const pad = (n: number) => String(n).padStart(2, "0");
/** A day this many days from now, as the file would write it (day.month.year). */
function day(offset: number): string {
  const date = new Date(Date.now() + offset * 86_400_000);
  return `${pad(date.getUTCDate())}.${pad(date.getUTCMonth() + 1)}.${date.getUTCFullYear()}`;
}
const HEADER = "Date,Time,Customer name,Phone,Service 1,Service 2,Professional,Branch,Notes";
const csv = (...lines: string[]) => Buffer.from([HEADER, ...lines].join("\n"), "utf-8").toString("base64");

function setup(options: { locations?: { id: string; name: string; isActive: boolean }[]; existing?: boolean; professionalLocation?: string | null } = {}) {
  const tx = {
    tenant: { findUniqueOrThrow: jest.fn().mockResolvedValue({ timezone: "Asia/Tbilisi", subdomain: "demo" }) },
    tenantUser: { findFirst: jest.fn().mockResolvedValue({ id: OWNER }) },
    service: {
      findMany: jest.fn().mockResolvedValue([
        { id: "svc-mani", name: "მანიკური", nameI18n: { en: "Manicure" } },
        { id: "svc-pedi", name: "Pedicure", nameI18n: null },
      ]),
    },
    professional: {
      findMany: jest.fn().mockResolvedValue([{ id: "pro-ana", name: "Ana", nameI18n: null, isActive: true, locationId: options.professionalLocation ?? null }]),
    },
    location: { findMany: jest.fn().mockResolvedValue((options.locations ?? []).map((l) => ({ ...l, nameI18n: null }))) },
    appointment: { findFirst: jest.fn().mockResolvedValue(options.existing ? { id: "a1" } : null) },
  };
  const forTenant = jest.fn((fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  const booking = {
    createIn: jest.fn((_tx: unknown, input: { professionalId: string }) =>
      Promise.resolve({ appointment: { professional: { name: input.professionalId === "pro-ana" ? "Ana" : "Picked" } } }),
    ),
  };
  const availability = { pickProfessionalAtIn: jest.fn().mockResolvedValue("pro-picked") };
  const service = new BookingImportService(
    { forTenant } as unknown as PrismaService,
    { current: { tenantId: TENANT } } as unknown as TenantContextService,
    booking as unknown as BookingService,
    availability as unknown as AvailabilityService,
  );
  return { service, tx, forTenant, booking, availability };
}

const request = (data: string, commit = false, bookOverClashes = false): AdminImportBookingsRequest => ({ fileName: "bookings.csv", data, commit, bookOverClashes });

// R650: upcoming bookings from a spreadsheet, through the same path as a CMS booking
describe("BookingImportService.run", () => {
  it("checks every row as the import would, keeps nothing, and enters bookings for the owner", async () => {
    const { service, booking, forTenant } = setup();

    const result = await service.run(request(csv(`${day(10)},14:30,Nino,555 12 34 56,manicure,Pedicure,Ana,,regular`)));

    expect(result).toMatchObject({ committed: false, counts: { ready: 1, imported: 0 } });
    expect(result.rows[0]).toMatchObject({ row: 2, outcome: "ready", customer: "Nino", professional: "Ana" });
    expect(booking.createIn).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ serviceIds: ["svc-mani", "svc-pedi"], professionalId: "pro-ana", userName: "Nino", notes: "regular", createdByUserId: OWNER, override: false }),
    );
    // One long transaction for the rows, rolled back for a check (the stub sees the throw)
    expect(forTenant).toHaveBeenLastCalledWith(expect.any(Function), { timeoutMs: expect.any(Number) });
  });

  it("imports when told to", async () => {
    const { service } = setup();

    const result = await service.run(request(csv(`${day(10)},14:30,Nino,555123456,Manicure,,Ana,,`), true));

    expect(result).toMatchObject({ committed: true, counts: { imported: 1 } });
  });

  it("gives a row with no professional to whoever is free then (R450)", async () => {
    const { service, availability, booking } = setup();

    const result = await service.run(request(csv(`${day(10)},14:30,Nino,555123456,Manicure,,,,`)));

    expect(availability.pickProfessionalAtIn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ serviceIds: ["svc-mani"], time: "14:30" }));
    expect(booking.createIn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ professionalId: "pro-picked" }));
    expect(result.rows[0]?.professional).toBe("Picked");
  });

  it("reports a row nobody is free for as a problem: booking over clashes can't help", async () => {
    const { service, availability } = setup();
    availability.pickProfessionalAtIn.mockResolvedValue(null);

    const result = await service.run(request(csv(`${day(10)},14:30,Nino,555123456,Manicure,,,,`)));

    expect(result.rows[0]).toMatchObject({ outcome: "error", message: expect.stringContaining("Name a professional") });
  });

  it("reports a clash (R60), and books over it only when told to", async () => {
    const { service, booking } = setup();
    booking.createIn.mockRejectedValueOnce(
      new ConflictException({ code: "booking_conflict", conflicts: [{ type: "appointment", professionalName: "Ana" }, { type: "outside_business_hours", professionalName: "Ana" }], noShowHistory: null }),
    );
    const file = csv(`${day(10)},14:30,Nino,555123456,Manicure,,Ana,,`);

    const checked = await service.run(request(file));
    expect(checked.rows[0]).toMatchObject({ outcome: "clash", message: "Clash: Ana overlaps another booking; Ana is outside working hours." });

    await service.run(request(file, true, true));
    expect(booking.createIn).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ override: true }));
  });

  it("skips a booking already in the calendar, or earlier in the file, so a file can be imported again", async () => {
    const twice = setup();
    const result = await twice.service.run(request(csv(`${day(10)},14:30,Nino,555123456,Manicure,,Ana,,`, `${day(10)},14:30,Nino B.,+995 555 12 34 56,Pedicure,,Ana,,`)));
    expect(result.rows.map((row) => [row.outcome, row.message])).toEqual([["ready", null], ["duplicate", "Same customer and time as row 2."]]);

    const already = setup({ existing: true });
    expect((await already.service.run(request(csv(`${day(10)},14:30,Nino,555123456,Manicure,,Ana,,`)))).rows[0]).toMatchObject({ outcome: "duplicate", message: "Already in the calendar." });
    expect(already.booking.createIn).not.toHaveBeenCalled();
  });

  it("leaves out what it can't book, saying why — never guessing", async () => {
    const { service, booking } = setup();
    booking.createIn.mockRejectedValueOnce(new BadRequestException("Ana doesn't perform \"Pedicure\""));

    const result = await service.run(
      request(
        csv(
          `${day(10)},10:00,Nino,555123456,Pedicure,,Ana,,`,
          `${day(-2)},10:00,Eka,555123457,Manicure,,Ana,,`,
          `${day(10)},11:00,Lia,032 2 123456,Massage,,Ana,,`,
        ),
      ),
    );

    expect(result.rows.map((row) => row.outcome)).toEqual(["error", "error", "error"]);
    expect(result.rows[0]?.message).toBe("Ana doesn't perform \"Pedicure\"");
    expect(result.rows[1]?.message).toContain("in the past");
    expect(result.rows[2]?.message).toContain("can be texted");
    expect(result.rows[2]?.message).toContain('no service called "Massage"');
  });

  // R150: the branch is named, the only one, or where the named professional works
  it("needs the branch when the business has several, unless the professional works at one", async () => {
    const locations = [{ id: "loc-vake", name: "Vake", isActive: true }, { id: "loc-sab", name: "Saburtalo", isActive: true }];
    const missing = setup({ locations });
    expect((await missing.service.run(request(csv(`${day(10)},10:00,Nino,555123456,Manicure,,,,`)))).rows[0]?.message).toContain("branch is missing");

    const named = setup({ locations });
    await named.service.run(request(csv(`${day(10)},10:00,Nino,555123456,Manicure,,,saburtalo,`)));
    expect(named.booking.createIn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ locationId: "loc-sab" }));

    const theirs = setup({ locations, professionalLocation: "loc-vake" });
    await theirs.service.run(request(csv(`${day(10)},10:00,Nino,555123456,Manicure,,Ana,,`)));
    expect(theirs.booking.createIn).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ locationId: "loc-vake" }));
  });

  it("refuses a file whose header it can't read, before trying any row", async () => {
    const { service, booking } = setup();

    await expect(service.run(request(Buffer.from("Name,When\nNino,tomorrow").toString("base64")))).rejects.toThrow(BadRequestException);
    expect(booking.createIn).not.toHaveBeenCalled();
  });
});
