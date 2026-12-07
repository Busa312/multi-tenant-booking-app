import { anonymizedCustomer, bookingDetailsCutoff, invoiceCutoff } from "./retention-rules";

// R680
describe("retention rules", () => {
  it("removes a customer's details from bookings that started more than two years ago", () => {
    expect(bookingDetailsCutoff(new Date("2026-12-07T10:00:00Z")).toISOString()).toBe("2024-12-07T10:00:00.000Z");
  });

  it("keeps an invoice through the sixth full year after it was issued, on Tbilisi's calendar", () => {
    // In 2033 the 2026 invoices go: everything issued before 1 January 2027, Tbilisi time.
    expect(invoiceCutoff(new Date("2033-03-01T12:00:00Z")).toISOString()).toBe("2026-12-31T20:00:00.000Z");
    // New Year's Eve in UTC is already 1 January in Tbilisi.
    expect(invoiceCutoff(new Date("2032-12-31T21:00:00Z")).toISOString()).toBe("2026-12-31T20:00:00.000Z");
    expect(invoiceCutoff(new Date("2032-12-31T19:00:00Z")).toISOString()).toBe("2025-12-31T20:00:00.000Z");
  });

  it("leaves nothing that names or reaches the customer", () => {
    const now = new Date("2026-12-07T10:00:00Z");
    expect(anonymizedCustomer(now)).toEqual({
      userName: "",
      phoneNumber: "",
      phoneKey: "",
      email: "",
      notes: null,
      customerAddress: null,
      customerAddressDetails: null,
      customerAddressNote: null,
      anonymizedAt: now,
    });
  });
});
