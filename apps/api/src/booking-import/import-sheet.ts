import { BadRequestException } from "@nestjs/common";
import ExcelJS from "exceljs";

/** The template's bookings sheet; any other workbook is read from its first sheet. */
export const BOOKINGS_SHEET = "Bookings";

/** A spreadsheet row as text, with its own row number for messages. */
export interface SheetRow {
  row: number;
  cells: string[];
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * R650: a file's first sheet (or the template's "Bookings" sheet) as text
 * cells. Excel date and time cells become `YYYY-MM-DD` and `HH:mm`; a cell
 * holding both becomes `YYYY-MM-DD HH:mm`. An .xlsx is recognised by its
 * bytes, not its name; anything else must be UTF-8 CSV.
 */
export async function readSheet(file: Buffer): Promise<SheetRow[]> {
  if (file.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]))) return readXlsx(file);
  if (file.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) {
    throw new BadRequestException("This is an old Excel file (.xls). Save it as .xlsx, or as CSV UTF-8, and upload that.");
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(file);
  } catch {
    throw new BadRequestException("The CSV isn't UTF-8, so Georgian text would be garbled. In Excel choose Save As → \"CSV UTF-8\".");
  }
  return parseCsv(text.replace(/^\uFEFF/, ""));
}

async function readXlsx(file: Buffer): Promise<SheetRow[]> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(file as unknown as ArrayBuffer);
  } catch {
    throw new BadRequestException("The Excel file couldn't be read. Save it again as .xlsx and upload it again.");
  }
  const sheet = workbook.getWorksheet(BOOKINGS_SHEET) ?? workbook.worksheets[0];
  if (!sheet) throw new BadRequestException("The Excel file has no sheets.");
  const rows: SheetRow[] = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const cells: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, column) => {
      cells[column - 1] = cellText(cell.value);
    });
    rows.push({ row: rowNumber, cells: Array.from(cells, (cell) => cell ?? "") });
  });
  return rows;
}

/** An Excel cell's value as the text a person would read in it. */
export function cellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return dateText(value);
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if ("richText" in value) return value.richText.map((part) => part.text).join("").trim();
  if ("formula" in value || "sharedFormula" in value) return cellText((value as { result?: ExcelJS.CellValue }).result ?? null);
  if ("text" in value) return String(value.text).trim();
  return "";
}

/**
 * Excel keeps dates and times as a wall-clock serial, which ExcelJS hands over
 * as that wall-clock reading in UTC. A time alone sits on Excel's day zero
 * (30 Dec 1899).
 */
function dateText(value: Date): string {
  const time = `${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}`;
  if (value.getUTCFullYear() < 1900) return time;
  const date = `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}`;
  return value.getUTCHours() === 0 && value.getUTCMinutes() === 0 ? date : `${date} ${time}`;
}

/**
 * RFC 4180 CSV: quoted fields may hold the delimiter, quotes ("") and line
 * breaks. The delimiter is whichever of `,` `;` or tab the first line uses
 * most — Excel in a European locale saves with `;`.
 */
export function parseCsv(text: string): SheetRow[] {
  const delimiter = detectDelimiter(text);
  const rows: SheetRow[] = [];
  let cells: string[] = [];
  let field = "";
  let quoted = false;
  let line = 1;
  let rowStart = 1;

  const endRow = () => {
    cells.push(field.trim());
    if (cells.some((cell) => cell !== "")) rows.push({ row: rowStart, cells });
    cells = [];
    field = "";
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        if (char === "\n") line++;
        field += char;
      }
    } else if (char === '"' && field.trim() === "") {
      field = "";
      quoted = true;
    } else if (char === delimiter) {
      cells.push(field.trim());
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      endRow();
      line++;
      rowStart = line;
    } else {
      field += char;
    }
  }
  if (field !== "" || cells.length > 0) endRow();
  return rows;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const count = (char: string) => firstLine.split(char).length - 1;
  return [";", "\t"].reduce((best, char) => (count(char) > count(best) ? char : best), ",");
}
