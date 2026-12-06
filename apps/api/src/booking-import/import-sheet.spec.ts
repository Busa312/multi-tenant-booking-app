import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";
import { parseCsv, readSheet } from "./import-sheet.js";

// R650: a spreadsheet as text cells, whatever Excel or the admin saved
describe("parseCsv", () => {
  it("reads quoted fields holding the delimiter, quotes and line breaks", () => {
    const rows = parseCsv('Date,Notes\r\n15.01.2027,"Arrives late, ""regular""\nPrefers Nino"\r\n');

    expect(rows).toEqual([
      { row: 1, cells: ["Date", "Notes"] },
      { row: 2, cells: ["15.01.2027", 'Arrives late, "regular"\nPrefers Nino'] },
    ]);
  });

  it("takes the delimiter Excel used: a semicolon in a European locale", () => {
    expect(parseCsv("Date;Time\n15.01.2027;14:30")[1]?.cells).toEqual(["15.01.2027", "14:30"]);
  });

  it("skips empty lines but keeps each row's own line number", () => {
    expect(parseCsv("a,b\n\n,\nc,d").map((row) => row.row)).toEqual([1, 4]);
  });
});

describe("readSheet", () => {
  it("reads UTF-8 CSV, Georgian included, with or without a byte-order mark", async () => {
    const rows = await readSheet(Buffer.from("\uFEFFკლიენტი,ტელეფონი\nნინო,555123456", "utf-8"));

    expect(rows[0]?.cells).toEqual(["კლიენტი", "ტელეფონი"]);
    expect(rows[1]?.cells).toEqual(["ნინო", "555123456"]);
  });

  it("refuses a CSV that isn't UTF-8, rather than garbling the names", async () => {
    await expect(readSheet(Buffer.from([0x4e, 0x69, 0x6e, 0x6f, 0xe9, 0x0a]))).rejects.toThrow(BadRequestException);
  });

  it("refuses an old .xls with what to do instead", async () => {
    await expect(readSheet(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1]))).rejects.toThrow(/\.xlsx/);
  });

  it("reads Excel's date and time cells as YYYY-MM-DD and HH:mm, and numbers as typed", async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Bookings");
    sheet.addRow(["Date", "Time", "Phone", "Both"]);
    sheet.addRow([new Date(Date.UTC(2027, 0, 15)), new Date(Date.UTC(1899, 11, 30, 14, 30)), 598550594, new Date(Date.UTC(2027, 0, 15, 9, 5))]);
    const file = Buffer.from(await workbook.xlsx.writeBuffer());

    const rows = await readSheet(file);

    expect(rows[1]).toEqual({ row: 2, cells: ["2027-01-15", "14:30", "598550594", "2027-01-15 09:05"] });
  });

  it("reads the sheet named Bookings when there are several", async () => {
    const workbook = new ExcelJS.Workbook();
    workbook.addWorksheet("How to fill in").addRow(["Read me"]);
    workbook.addWorksheet("Bookings").addRow(["Date"]);

    expect((await readSheet(Buffer.from(await workbook.xlsx.writeBuffer())))[0]?.cells).toEqual(["Date"]);
  });
});
