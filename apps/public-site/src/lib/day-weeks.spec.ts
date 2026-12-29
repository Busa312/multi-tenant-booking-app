import { hasEarlierWeek, hasLaterWeek, shiftWeeks, weekDays, weekStart } from "./day-weeks";

// Today is a Monday; the salon asks for two weeks' notice (R280)
const TODAY = "2026-12-28";
const EARLIEST = "2027-01-11";
const LAST = "2027-03-01";

describe("weekStart", () => {
  it("counts weeks from today, not from Monday or from the first bookable day", () => {
    expect(weekStart("2027-01-13", TODAY)).toBe("2027-01-11");
    expect(weekStart("2027-01-10", TODAY)).toBe("2027-01-04");
    expect(weekDays("2026-12-28")).toEqual([
      "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03",
    ]);
  });
});

// R280: the site offers no day before the first bookable one
describe("going back a week", () => {
  it("stops at the first day that can be booked, not at today", () => {
    expect(shiftWeeks("2027-01-14", -1, EARLIEST, LAST)).toBe(EARLIEST);
    expect(shiftWeeks("2027-01-21", -1, EARLIEST, LAST)).toBe("2027-01-14");
  });

  it("is offered only when the week before has a bookable day", () => {
    expect(hasEarlierWeek("2027-01-11", EARLIEST)).toBe(false);
    expect(hasEarlierWeek("2027-01-18", EARLIEST)).toBe(true);
    // The first bookable day is the last one of the week before
    expect(hasEarlierWeek("2027-01-11", "2027-01-10")).toBe(true);
  });

  it("without a notice, works down to today", () => {
    expect(hasEarlierWeek(TODAY, TODAY)).toBe(false);
    expect(shiftWeeks("2027-01-02", -1, TODAY, LAST)).toBe(TODAY);
  });
});

// R290
describe("going on a week", () => {
  it("stops at the last day that can be booked", () => {
    expect(shiftWeeks("2027-02-25", 1, EARLIEST, LAST)).toBe(LAST);
    expect(hasLaterWeek("2027-02-22", LAST)).toBe(true);
    expect(hasLaterWeek("2027-03-01", LAST)).toBe(false);
  });
});
