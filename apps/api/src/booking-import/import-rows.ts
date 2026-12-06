import type { SheetRow } from "./import-sheet.js";

/** R650: at most this many bookings per file. */
export const MAX_IMPORT_ROWS = 1000;
/** Services per booking in the template: R210 allows five, a staff booking rarely needs more than three. */
export const SERVICE_COLUMNS = 3;

export type ImportColumnKey = "date" | "time" | "customer" | "phone" | `service${number}` | "professional" | "branch" | "notes";

export interface ImportColumn {
  key: ImportColumnKey;
  /** The template's header: "English / ქართული". */
  en: string;
  ka: string;
  /** Other headers taken to mean the same (an admin's own sheet, Russian headers). */
  aliases: readonly string[];
  required: boolean;
}

const serviceColumns: ImportColumn[] = Array.from({ length: SERVICE_COLUMNS }, (_, index) => ({
  key: `service${index + 1}` as const,
  en: `Service ${index + 1}`,
  ka: `სერვისი ${index + 1}`,
  aliases: index === 0 ? ["service", "services", "სერვისი", "услуга", `услуга ${index + 1}`] : [`услуга ${index + 1}`],
  required: index === 0,
}));

/** The template's columns, in order. */
export const IMPORT_COLUMNS: readonly ImportColumn[] = [
  { key: "date", en: "Date", ka: "თარიღი", aliases: ["дата"], required: true },
  { key: "time", en: "Time", ka: "დრო", aliases: ["start", "start time", "დაწყება", "время"], required: true },
  { key: "customer", en: "Customer name", ka: "კლიენტის სახელი", aliases: ["customer", "client", "name", "კლიენტი", "клиент", "имя клиента", "имя"], required: true },
  { key: "phone", en: "Phone", ka: "ტელეფონი", aliases: ["phone number", "mobile", "ნომერი", "телефон"], required: true },
  ...serviceColumns,
  { key: "professional", en: "Professional", ka: "სპეციალისტი", aliases: ["staff", "master", "employee", "специалист", "мастер"], required: false },
  { key: "branch", en: "Branch", ka: "ფილიალი", aliases: ["location", "филиал"], required: false },
  { key: "notes", en: "Notes", ka: "შენიშვნა", aliases: ["note", "comment", "კომენტარი", "заметки", "комментарий"], required: false },
];

export const columnHeader = (column: ImportColumn): string => `${column.en} / ${column.ka}`;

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
  problems: string[];
}

export type ParsedTable = { ok: true; rows: ParsedRow[] } | { ok: false; problem: string };

const normalize = (text: string) => text.normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();

/** Which column a header names, if any: "Date / თარიღი", "Date", "თარიღი" and "дата" all name the date. */
function columnFor(header: string): ImportColumn | undefined {
  const parts = [normalize(header), ...header.split("/").map(normalize)];
  return IMPORT_COLUMNS.find((column) => {
    const names = [column.en, column.ka, ...column.aliases].map(normalize);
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
    const best = sheet.slice(0, 5).reduce<string[] | null>((fewest, row) => {
      const missing = missingColumns(row.cells);
      return fewest === null || missing.length < fewest.length ? missing : fewest;
    }, null);
    const missing = best ?? IMPORT_COLUMNS.filter((column) => column.required).map((column) => column.en);
    return { ok: false, problem: `The file's header row is missing: ${missing.join(", ")}. Start from the salon's template, or name the columns as it does.` };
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
  if (rows.length === 0) return { ok: false, problem: "The file has no bookings under its header row." };
  if (rows.length > MAX_IMPORT_ROWS) return { ok: false, problem: `The file has ${rows.length} bookings; split it into files of at most ${MAX_IMPORT_ROWS}.` };
  return { ok: true, rows };
}

function missingColumns(cells: readonly string[]): string[] {
  const found = new Set(cells.map(columnFor).filter((column) => column !== undefined).map((column) => column.key));
  return IMPORT_COLUMNS.filter((column) => column.required && !found.has(column.key)).map((column) => column.en);
}

function parseRow(sheetRow: SheetRow, get: (key: ImportColumnKey) => string): ParsedRow | null {
  const raw = IMPORT_COLUMNS.map((column) => get(column.key));
  if (raw.every((cell) => cell === "")) return null;
  const problems: string[] = [];

  // A date cell may carry the time too ("2027-01-15 10:30"), when Excel kept them together.
  const [dateCell, timeInDate] = splitDateTime(get("date"));
  const date = parseDate(dateCell);
  if (!get("date")) problems.push("The date is missing.");
  else if (!date) problems.push(`"${get("date")}" isn't a date — write it as day.month.year, e.g. 15.01.2027.`);

  const timeCell = get("time") || timeInDate;
  const time = parseTime(timeCell);
  if (!timeCell) problems.push("The time is missing.");
  else if (!time) problems.push(`"${timeCell}" isn't a time — write it as hours:minutes, e.g. 14:30.`);

  const customer = get("customer");
  if (!customer) problems.push("The customer's name is missing.");
  else if (customer.length > 120) problems.push("The customer's name is longer than 120 characters.");

  const phone = get("phone");
  if (!phone) problems.push("The phone number is missing.");

  const services = IMPORT_COLUMNS.filter((column) => column.key.startsWith("service")).map((column) => get(column.key)).filter((name) => name !== "");
  if (services.length === 0) problems.push("No service is given.");

  const notes = get("notes");
  if (notes.length > 1000) problems.push("The notes are longer than 1000 characters.");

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
