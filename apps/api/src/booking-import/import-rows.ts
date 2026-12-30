import type { ImportProblem } from "@booking/shared-types";
import type { SheetRow } from "./import-sheet.js";

/** R650: at most this many bookings per file. */
export const MAX_IMPORT_ROWS = 1000;
/** Services per booking in the template: R210 allows five, a staff booking rarely needs more than three. */
export const SERVICE_COLUMNS = 3;

const MAX_NAME = 120;
const MAX_NOTES = 1000;

export type ImportColumnKey = "date" | "time" | "customer" | "phone" | `service${number}` | "professional" | "branch" | "notes";

export interface ImportColumn {
  key: ImportColumnKey;
  /** The template's header: "English / ქართული", or "English / Русский" (R720). */
  en: string;
  ka: string;
  ru: string;
  /** Other headers taken to mean the same, for a sheet that isn't the template. */
  aliases: readonly string[];
  required: boolean;
}

const serviceColumns: ImportColumn[] = Array.from({ length: SERVICE_COLUMNS }, (_, index) => ({
  key: `service${index + 1}` as const,
  en: `Service ${index + 1}`,
  ka: `სერვისი ${index + 1}`,
  ru: `Услуга ${index + 1}`,
  aliases: index === 0 ? ["service", "services", "სერვისი", "услуга", "услуги"] : [],
  required: index === 0,
}));

/** The template's columns, in order. */
export const IMPORT_COLUMNS: readonly ImportColumn[] = [
  { key: "date", en: "Date", ka: "თარიღი", ru: "Дата", aliases: [], required: true },
  { key: "time", en: "Time", ka: "დრო", ru: "Время", aliases: ["start", "start time", "დაწყება"], required: true },
  { key: "customer", en: "Customer name", ka: "კლიენტის სახელი", ru: "Имя клиента", aliases: ["customer", "client", "name", "კლიენტი", "клиент", "имя"], required: true },
  { key: "phone", en: "Phone", ka: "ტელეფონი", ru: "Телефон", aliases: ["phone number", "mobile", "ნომერი"], required: true },
  ...serviceColumns,
  { key: "professional", en: "Professional", ka: "სპეციალისტი", ru: "Специалист", aliases: ["staff", "master", "employee", "პროფესიონალი", "мастер"], required: false },
  { key: "branch", en: "Branch", ka: "ფილიალი", ru: "Филиал", aliases: ["location", "ლოკაცია"], required: false },
  { key: "notes", en: "Notes", ka: "შენიშვნა", ru: "Заметки", aliases: ["note", "comment", "კომენტარი", "комментарий"], required: false },
];

/** The template's texts are in English and one of these. */
export type TemplateLang = "ka" | "ru";

export const columnHeader = (column: ImportColumn, lang: TemplateLang): string => `${column.en} / ${column[lang]}`;

/** One booking as the file says it; `problems` are what's wrong with it before the salon's data is looked at. */
export interface ParsedRow {
  row: number;
  /** YYYY-MM-DD, or "" when it couldn't be read. */
  date: string;
  /** HH:mm, or "". */
  time: string;
  customer: string;
  phone: string;
  services: string[];
  professional: string;
  branch: string;
  notes: string;
  problems: ImportProblem[];
}

export type ParsedTable = { ok: true; rows: ParsedRow[] } | { ok: false; problem: ImportProblem };

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Which column a header names, if any: "Date / თარიღი", "Date", "თარიღი" and "дата" all name the date. */
function columnFor(header: string): ImportColumn | undefined {
  const parts = [normalize(header), ...header.split("/").map(normalize)];
  return IMPORT_COLUMNS.find((column) => {
    const names = [column.en, column.ka, column.ru, ...column.aliases].map(normalize);
    return parts.some((part) => names.includes(part));
  });
}

/**
 * R650: the file's rows as bookings. The header is the first row (of the
 * first five, to allow a title above it) that names every required column;
 * columns may come in any order, and unknown ones are ignored.
 */
export function parseImportTable(sheet: readonly SheetRow[]): ParsedTable {
  const headerAt = sheet.slice(0, 5).findIndex((row) => missingColumns(row.cells).length === 0);
  if (headerAt < 0) {
    const best = sheet.slice(0, 5).reduce<ImportColumnKey[] | null>((fewest, row) => {
      const missing = missingColumns(row.cells);
      return fewest === null || missing.length < fewest.length ? missing : fewest;
    }, null);
    const missing = best ?? IMPORT_COLUMNS.filter((column) => column.required).map((column) => column.key);
    return { ok: false, problem: { code: "file_columns_missing", values: { columns: missing.join(",") } } };
  }
  const header = sheet[headerAt]?.cells ?? [];
  const index = new Map<ImportColumnKey, number>();
  header.forEach((cell, position) => {
    const column = columnFor(cell);
    if (column && !index.has(column.key)) index.set(column.key, position);
  });

  const rows = sheet
    .slice(headerAt + 1)
    .map((row) => parseRow(row, (key) => {
      const position = index.get(key);
      return position === undefined ? "" : (row.cells[position] ?? "").trim();
    }))
    .filter((row): row is ParsedRow => row !== null);
  if (rows.length === 0) return { ok: false, problem: { code: "file_no_rows" } };
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, problem: { code: "file_too_many_rows", values: { count: rows.length, max: MAX_IMPORT_ROWS } } };
  return { ok: true, rows };
}

function missingColumns(cells: readonly string[]): ImportColumnKey[] {
  const found = new Set(cells.map(columnFor).filter((column) => column !== undefined).map((column) => column.key));
  return IMPORT_COLUMNS.filter((column) => column.required && !found.has(column.key)).map((column) => column.key);
}

function parseRow(sheetRow: SheetRow, get: (key: ImportColumnKey) => string): ParsedRow | null {
  const raw = IMPORT_COLUMNS.map((column) => get(column.key));
  if (raw.every((cell) => cell === "")) return null;
  const problems: ImportProblem[] = [];

  // A date cell may carry the time too ("2027-01-15 10:30"), when Excel kept them together.
  const [dateCell, timeInDate] = splitDateTime(get("date"));
  const date = parseDate(dateCell);
  if (!get("date")) problems.push({ code: "date_missing" });
  else if (!date) problems.push({ code: "date_invalid", values: { value: get("date") } });

  const timeCell = get("time") || timeInDate;
  const time = parseTime(timeCell);
  if (!timeCell) problems.push({ code: "time_missing" });
  else if (!time) problems.push({ code: "time_invalid", values: { value: timeCell } });

  const customer = get("customer");
  if (!customer) problems.push({ code: "customer_missing" });
  else if (customer.length > MAX_NAME) problems.push({ code: "customer_too_long", values: { max: MAX_NAME } });

  const phone = get("phone");
  if (!phone) problems.push({ code: "phone_missing" });

  const services = IMPORT_COLUMNS.filter((column) => column.key.startsWith("service")).map((column) => get(column.key)).filter((name) => name !== "");
  if (services.length === 0) problems.push({ code: "service_missing" });

  const notes = get("notes");
  if (notes.length > MAX_NOTES) problems.push({ code: "notes_too_long", values: { max: MAX_NOTES } });

  return { row: sheetRow.row, date: date ?? "", time: time ?? "", customer, phone, services, professional: get("professional"), branch: get("branch"), notes, problems };
}

function splitDateTime(cell: string): [string, string] {
  const match = /^(\S+)\s+(\d{1,2}[:.]\d{2}(?::\d{2})?(?:\s*[ap]m)?)$/i.exec(cell.trim());
  return match?.[1] && match[2] ? [match[1], match[2]] : [cell, ""];
}

const pad = (value: number) => String(value).padStart(2, "0");

/**
 * YYYY-MM-DD, or day first as Georgian dates are written (15.01.2027,
 * 15/01/2027, 15-01-2027), or an Excel serial number left in a CSV.
 */
export function parseDate(cell: string): string | null {
  const text = cell.trim();
  let year: number, month: number, day: number;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text);
  const dayFirst = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(text);
  if (iso?.[1] && iso[2] && iso[3]) [year, month, day] = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (dayFirst?.[1] && dayFirst[2] && dayFirst[3]) [day, month, year] = [Number(dayFirst[1]), Number(dayFirst[2]), Number(dayFirst[3])];
  else if (/^\d{5}$/.test(text) && Number(text) > 40000 && Number(text) < 80000) {
    // Excel's day zero is 30 Dec 1899.
    const date = new Date(Date.UTC(1899, 11, 30) + Number(text) * 86_400_000);
    [year, month, day] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  } else return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) return null;
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** 14:30, 9.30, 2:30 pm, or an Excel day fraction (0.604166…) left in a CSV → HH:mm. */
export function parseTime(cell: string): string | null {
  const text = cell.trim().toLowerCase();
  let hour: number, minute: number;
  const clock = /^(\d{1,2})[:.](\d{2})(?::\d{2})?\s*([ap]m)?$/.exec(text);
  if (clock?.[1] && clock[2]) {
    hour = Number(clock[1]);
    minute = Number(clock[2]);
    if (clock[3]) {
      if (hour < 1 || hour > 12) return null;
      hour = (hour % 12) + (clock[3] === "pm" ? 12 : 0);
    }
  } else if (/^0?\.\d+$/.test(text)) {
    const minutes = Math.round(Number(text) * 24 * 60);
    [hour, minute] = [Math.floor(minutes / 60), minutes % 60];
  } else return null;
  if (hour > 23 || minute > 59) return null;
  return `${pad(hour)}:${pad(minute)}`;
}
