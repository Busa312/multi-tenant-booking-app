import ExcelJS from "exceljs";
import { BOOKINGS_SHEET } from "./import-sheet.js";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS, columnHeader, type ImportColumn } from "./import-rows.js";

export interface TemplateCatalog {
  /** The bookable names, in the business's default language — what the dropdowns offer. */
  services: string[];
  professionals: string[];
  /** Active branches; the column is left out when there's one or none (nothing to choose). */
  branches: string[];
}

const LISTS_SHEET = "Lists";
const HELP_SHEET = "How to fill in";
const LAST_ROW = MAX_IMPORT_ROWS + 1;

/** What a merchant reads before filling the sheet in: English, then Georgian. */
const HELP: readonly (readonly [string, string])[] = [
  ["One row per booking. Only upcoming bookings: a row in the past isn't imported.", "ერთი სტრიქონი — ერთი ჯავშანი. მხოლოდ მომავალი ჯავშნები: წარსული თარიღის სტრიქონი არ შეიტანება."],
  ["Date: day.month.year, e.g. 15.01.2027. Time: when it starts, hours:minutes, e.g. 14:30.", "თარიღი: დღე.თვე.წელი, მაგ. 15.01.2027. დრო: დაწყების დრო, საათი:წუთი, მაგ. 14:30."],
  ["Customer name and phone are required. Phone: a Georgian mobile (5XX XX XX XX), or any number with its country code (+995 …).", "კლიენტის სახელი და ტელეფონი სავალდებულოა. ტელეფონი: ქართული მობილური (5XX XX XX XX) ან ნებისმიერი ნომერი ქვეყნის კოდით (+995 …)."],
  ["Service 1 is required. For a longer visit add Service 2 and 3, in the order they're done. Choose from the list: these are your own services.", "სერვისი 1 სავალდებულოა. გრძელი ვიზიტისთვის დაამატეთ სერვისი 2 და 3, შესრულების თანმიმდევრობით. აირჩიეთ სიიდან: ეს თქვენი სერვისებია."],
  ["Professional: who does it. Leave it empty and the booking goes to whoever is free then.", "სპეციალისტი: ვინ შეასრულებს. თუ ცარიელს დატოვებთ, ჯავშანი იმ დროს თავისუფალ სპეციალისტს მიენიჭება."],
  ["Branch (only when you have several): where it takes place.", "ფილიალი (მხოლოდ რამდენიმე ფილიალის შემთხვევაში): სად ტარდება ვიზიტი."],
  ["Notes are optional; your staff see them on the booking.", "შენიშვნა არასავალდებულოა; მას თანამშრომლები ჯავშანზე ხედავენ."],
  ["How long it takes and what it costs come from your services, as for any booking.", "ხანგრძლივობა და ფასი, როგორც ნებისმიერ ჯავშანზე, თქვენი სერვისებიდან აიღება."],
];

/** ExcelJS adds a validation to a whole range at once; its typings only know the per-cell form. */
type RangeValidations = { dataValidations: { add(range: string, validation: ExcelJS.DataValidation): void } };

/**
 * R650: a business's import template — the bookings sheet with its columns,
 * dropdowns of the business's own services, professionals and branches (so a
 * name can't be mistyped), date and time cells Excel understands, and the
 * instructions in English and Georgian.
 */
export async function buildImportTemplate(catalog: TemplateCatalog): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(BOOKINGS_SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  const help = workbook.addWorksheet(HELP_SHEET);
  const lists = workbook.addWorksheet(LISTS_SHEET, { state: "hidden" });

  const columns = IMPORT_COLUMNS.filter((column) => column.key !== "branch" || catalog.branches.length > 1);
  sheet.columns = columns.map((column) => ({ header: columnHeader(column), key: column.key, width: widthOf(column) }));
  sheet.getRow(1).font = { bold: true };

  // Lists the dropdowns read: one column each, under a heading.
  const listRanges = new Map<string, string>();
  const addList = (key: string, heading: string, names: string[], column: number) => {
    if (names.length === 0) return;
    const letter = String.fromCharCode(64 + column);
    lists.getCell(1, column).value = heading;
    names.forEach((name, index) => (lists.getCell(index + 2, column).value = name));
    listRanges.set(key, `'${LISTS_SHEET}'!$${letter}$2:$${letter}$${names.length + 1}`);
  };
  addList("service", "Services", catalog.services, 1);
  addList("professional", "Professionals", catalog.professionals, 2);
  addList("branch", "Branches", catalog.branches, 3);

  const validations = (sheet as unknown as RangeValidations).dataValidations;
  columns.forEach((column, index) => {
    const letter = String.fromCharCode(65 + index);
    const range = `${letter}2:${letter}${LAST_ROW}`;
    const list = listRanges.get(column.key.startsWith("service") ? "service" : column.key);
    if (column.key === "date") sheet.getColumn(index + 1).numFmt = "dd.mm.yyyy";
    if (column.key === "time") sheet.getColumn(index + 1).numFmt = "hh:mm";
    // Text, so Excel keeps a leading 0 or + and doesn't write 5.98E+08.
    if (column.key === "phone") sheet.getColumn(index + 1).numFmt = "@";
    if (list) {
      validations.add(range, {
        type: "list",
        allowBlank: true,
        formulae: [list],
        showErrorMessage: true,
        errorTitle: column.en,
        error: "Choose from the list. / აირჩიეთ სიიდან.",
      });
    }
  });

  help.columns = [{ width: 90 }, { width: 90 }];
  help.addRow(["How to fill in the Bookings sheet", "როგორ შევავსოთ Bookings ფურცელი"]).font = { bold: true };
  for (const [en, ka] of HELP) help.addRow([en, ka]);
  help.eachRow((row) => (row.alignment = { wrapText: true, vertical: "top" }));

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function widthOf(column: ImportColumn): number {
  if (column.key === "notes") return 40;
  if (column.key === "customer" || column.key.startsWith("service") || column.key === "professional") return 26;
  return 18;
}
