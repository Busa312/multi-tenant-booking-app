import { MAX_IMPORT_ROWS, parseDate, parseImportTable, parseTime } from "./import-rows.js";
import { describeProblems } from "./import-problems.js";
import type { SheetRow } from "./import-sheet.js";

const sheet = (...rows: string[][]): SheetRow[] => rows.map((cells, index) => ({ row: index + 1, cells }));
const HEADER = ["Date / თარიღი", "Time / დრო", "Customer name / კლიენტის სახელი", "Phone / ტელეფონი", "Service 1 / სერვისი 1", "Service 2 / სერვისი 2", "Professional / სპეციალისტი", "Notes / შენიშვნა"];

// R650: the file's rows as bookings
describe("parseImportTable", () => {
  it("reads the template's rows, services in order and empty ones dropped", () => {
    const table = parseImportTable(sheet(HEADER, ["15.01.2027", "14:30", "Nino", "555 12 34 56", "Manicure", "Pedicure", "Ana", "regular"]));

    expect(table).toEqual({
      ok: true,
      rows: [{ row: 2, date: "2027-01-15", time: "14:30", customer: "Nino", phone: "555 12 34 56", services: ["Manicure", "Pedicure"], professional: "Ana", branch: "", notes: "regular", problems: [] }],
    });
  });

  it("knows the columns by English, Georgian or Russian names, in any order, under a title row", () => {
    const table = parseImportTable(sheet(["Bookings for January"], ["ტელეფონი", "Услуга", "Date", "время", "კლიენტი"], ["555123456", "Manicure", "2027-01-15", "9:30", "Nino"]));

    expect(table.ok && table.rows[0]).toMatchObject({ row: 3, date: "2027-01-15", time: "09:30", customer: "Nino", phone: "555123456", services: ["Manicure"] });
  });

  it("names the required columns a header lacks", () => {
    const table = parseImportTable(sheet(["Date", "Time", "Customer name"], ["15.01.2027", "10:00", "Nino"]));

    expect(table).toEqual({ ok: false, problem: { code: "file_columns_missing", values: { columns: "phone,service1" } } });
  });

  it("takes the time from the date cell when Excel kept them together", () => {
    const table = parseImportTable(sheet(HEADER, ["2027-01-15 10:30", "", "Nino", "555123456", "Manicure"]));

    expect(table.ok && table.rows[0]).toMatchObject({ date: "2027-01-15", time: "10:30", problems: [] });
  });

  it("lists everything wrong with a row, and skips blank ones", () => {
    const table = parseImportTable(sheet(HEADER, ["", "", "", "", "", "", "", ""], ["31.02.2027", "25:00", "", "", ""]));

    expect(table.ok && table.rows).toHaveLength(1);
    expect(table.ok && table.rows[0]?.problems.map((problem) => describeProblems([problem]))).toEqual([
      '"31.02.2027" isn\'t a date — write it as day.month.year, e.g. 15.01.2027.',
      '"25:00" isn\'t a time — write it as hours:minutes, e.g. 14:30.',
      "The customer's name is missing.",
      "The phone number is missing.",
      "No service is given.",
    ]);
  });

  it("refuses a file with no bookings, or more than it takes at once", () => {
    expect(parseImportTable(sheet(HEADER)).ok).toBe(false);
    const many = Array.from({ length: MAX_IMPORT_ROWS + 1 }, () => ["15.01.2027", "10:00", "Nino", "555123456", "Manicure"]);
    expect(parseImportTable(sheet(HEADER, ...many))).toEqual({ ok: false, problem: { code: "file_too_many_rows", values: { count: MAX_IMPORT_ROWS + 1, max: MAX_IMPORT_ROWS } } });
  });
});

describe("parseDate", () => {
  it("reads ISO, Georgian day-first and Excel serial dates, and nothing that isn't a day", () => {
    expect(parseDate("2027-01-15")).toBe("2027-01-15");
    expect(parseDate("5.1.2027")).toBe("2027-01-05");
    expect(parseDate("15/01/2027")).toBe("2027-01-15");
    expect(parseDate("46402")).toBe("2027-01-15");
    expect(parseDate("29.02.2027")).toBeNull();
    expect(parseDate("01/15/2027")).toBeNull();
    expect(parseDate("tomorrow")).toBeNull();
  });
});

describe("parseTime", () => {
  it("reads clock times, a dot for the colon, am/pm and Excel day fractions", () => {
    expect(parseTime("14:30")).toBe("14:30");
    expect(parseTime("9.05")).toBe("09:05");
    expect(parseTime("14:30:00")).toBe("14:30");
    expect(parseTime("2:30 pm")).toBe("14:30");
    expect(parseTime("12:00 am")).toBe("00:00");
    expect(parseTime("0.604166666")).toBe("14:30");
    expect(parseTime("24:00")).toBeNull();
    expect(parseTime("13:00 pm")).toBeNull();
  });
});
