import { BOOKING_ADVANCE_OPTIONS, BOOKING_NOTICE_OPTIONS, isBeforeCutoff, noticeFitsAdvance } from "./booking-rules.js";

const DAY = 1440;

// R280
describe("BOOKING_NOTICE_OPTIONS", () => {
  it("offers three to six days, one week and two weeks", () => {
    expect(BOOKING_NOTICE_OPTIONS).toEqual(expect.arrayContaining([3, 4, 5, 6, 7, 14].map((days) => days * DAY)));
  });
});

// R280/R290
describe("noticeFitsAdvance", () => {
  it("refuses a notice as long as the days customers can book ahead, or longer", () => {
    expect(noticeFitsAdvance(7 * DAY, 7)).toBe(false);
    expect(noticeFitsAdvance(14 * DAY, 7)).toBe(false);
    expect(noticeFitsAdvance(14 * DAY, 14)).toBe(false);
  });

  it("allows any notice under the default horizon, and six days under the shortest", () => {
    expect(BOOKING_NOTICE_OPTIONS.every((notice) => noticeFitsAdvance(notice, Math.max(...BOOKING_ADVANCE_OPTIONS)))).toBe(true);
    expect(noticeFitsAdvance(6 * DAY, 7)).toBe(true);
  });
});

// R300
describe("isBeforeCutoff", () => {
  const start = new Date("2026-11-26T11:00:00Z");

  it("closes exactly the set number of hours before the start", () => {
    expect(isBeforeCutoff(start, 48, new Date("2026-11-24T10:59:59Z"))).toBe(true);
    expect(isBeforeCutoff(start, 48, new Date("2026-11-24T11:00:00Z"))).toBe(false);
  });

  it("with no deadline, closes at the start", () => {
    expect(isBeforeCutoff(start, 0, new Date("2026-11-26T10:59:00Z"))).toBe(true);
    expect(isBeforeCutoff(start, 0, start)).toBe(false);
  });
});
