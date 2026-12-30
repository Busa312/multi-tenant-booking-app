import { BadRequestException } from "@nestjs/common";
import type { ImportProblem, ImportProblemCode } from "@booking/shared-types";
import { IMPORT_COLUMNS } from "./import-rows.js";

type Values = NonNullable<ImportProblem["values"]>;

const unknown = (what: string) => (v: Values) => `The salon has no ${what} called "${v.name}".`;
const ambiguous = (what: string) => (v: Values) =>
  `"${v.name}" is the name of more than one ${what}; rename one of them in the CMS first.`;

/**
 * R650: each problem in English, for the admin page. The CMS says the same
 * things in the owner's language from its own catalogs (`bookingImport.problems`),
 * by code.
 */
const ENGLISH: Record<ImportProblemCode, (values: Values) => string> = {
  file_missing: () => "Choose a file first.",
  file_too_big: () => "The file is too big. Split it into smaller files.",
  file_old_xls: () => "This is an old Excel file (.xls). Save it as .xlsx, or as CSV UTF-8, and upload that.",
  file_not_utf8: () => "The CSV isn't UTF-8, so Georgian text would be garbled. In Excel choose Save As → \"CSV UTF-8\".",
  file_unreadable: () => "The Excel file couldn't be read. Save it again as .xlsx and upload it again.",
  file_no_sheets: () => "The Excel file has no sheets.",
  file_columns_missing: (v) =>
    `The file's header row is missing: ${columnNames(v.columns)}. Start from the salon's template, or name the columns as it does.`,
  file_no_rows: () => "The file has no bookings under its header row.",
  file_too_many_rows: (v) => `The file has ${v.count} bookings; split it into files of at most ${v.max}.`,

  date_missing: () => "The date is missing.",
  date_invalid: (v) => `"${v.value}" isn't a date — write it as day.month.year, e.g. 15.01.2027.`,
  time_missing: () => "The time is missing.",
  time_invalid: (v) => `"${v.value}" isn't a time — write it as hours:minutes, e.g. 14:30.`,
  customer_missing: () => "The customer's name is missing.",
  customer_too_long: (v) => `The customer's name is longer than ${v.max} characters.`,
  phone_missing: () => "The phone number is missing.",
  phone_invalid: (v) =>
    `"${v.value}" isn't a phone number that can be texted: give a Georgian mobile (5XX XX XX XX) or the country code (+995 …).`,
  service_missing: () => "No service is given.",
  notes_too_long: (v) => `The notes are longer than ${v.max} characters.`,
  in_the_past: () => "It's in the past: only upcoming bookings are imported.",
  branch_missing: () => "The branch is missing: the business has several.",
  unknown_service: unknown("service"),
  unknown_professional: unknown("professional"),
  unknown_branch: unknown("branch"),
  ambiguous_service: ambiguous("service"),
  ambiguous_professional: ambiguous("professional"),
  ambiguous_branch: ambiguous("branch"),
  nobody_free: () => "Nobody who does these services is free then. Name a professional to book it anyway.",

  duplicate_in_file: (v) => `Same customer and time as row ${v.row}.`,
  duplicate_in_calendar: () => "Already in the calendar.",
  not_imported: () => "Not imported: something went wrong partway. Import the file again; what is in the calendar already is skipped.",

  // R60's warnings; one sentence for all of a row's, see describeProblems.
  clash_appointment: (v) => `${v.professional} overlaps another booking`,
  clash_outside_business_hours: (v) => `${v.professional} is outside working hours`,
  clash_time_off: (v) => `${v.professional} falls in time off`,
  clash_hold: (v) => `${v.professional} overlaps a time a customer is booking online`,

  professional_inactive: (v) => `${v.professional} is deactivated and can't take new bookings`,
  service_not_performed: (v) => `${v.professional} doesn't perform "${v.service}"`,
  service_inactive: (v) => `"${v.service}" is deactivated and can't take new bookings`,
  service_repeated: () => "a service can only be booked once per appointment",
  service_home_only: (v) => `"${v.service}" is only offered at the customer's address`,
  branch_closed: (v) => `${v.branch} is closed and can't take new bookings`,
  professional_other_branch: (v) => `${v.professional} doesn't work at ${v.branch}`,
  other: (v) => String(v.reason),
};

const columnNames = (keys: string | number | undefined) =>
  String(keys)
    .split(",")
    .map((key) => IMPORT_COLUMNS.find((column) => column.key === key)?.en ?? key)
    .join(", ");

/** A row's problems as the admin page shows them; null when it has none. */
export function describeProblems(problems: readonly ImportProblem[]): string | null {
  if (problems.length === 0) return null;
  const texts = problems.map((problem) => ENGLISH[problem.code](problem.values ?? {}).trim());
  if (problems.every((problem) => problem.code.startsWith("clash_"))) return `Clash: ${texts.join("; ")}.`;
  return texts.join(" ");
}

/** The whole file can't be used. */
export class ImportFileException extends BadRequestException {
  constructor(problem: ImportProblem) {
    super({ code: "import_file", message: describeProblems([problem]), problem });
  }
}
