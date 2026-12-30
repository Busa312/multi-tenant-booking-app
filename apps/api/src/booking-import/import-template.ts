import ExcelJS from "exceljs";
import { BOOKINGS_SHEET } from "./import-sheet.js";
import { IMPORT_COLUMNS, MAX_IMPORT_ROWS, columnHeader, type ImportColumn, type TemplateLang } from "./import-rows.js";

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

/** What a merchant reads before filling the sheet in: English, then Georgian or Russian. */
const HELP: readonly { en: string; ka: string; ru: string }[] = [
  {
    en: "One row per booking. Only upcoming bookings: a row in the past isn't imported.",
    ka: "ერთი სტრიქონი — ერთი ჯავშანი. მხოლოდ მომავალი ჯავშნები: წარსული თარიღის სტრიქონი არ შეიტანება.",
    ru: "Одна строка — одна запись. Только предстоящие записи: строки с прошедшей датой не импортируются.",
  },
  {
    en: "Date: day.month.year, e.g. 15.01.2027. Time: when it starts, hours:minutes, e.g. 14:30.",
    ka: "თარიღი: დღე.თვე.წელი, მაგ. 15.01.2027. დრო: დაწყების დრო, საათი:წუთი, მაგ. 14:30.",
    ru: "Дата: день.месяц.год, например 15.01.2027. Время: когда начинается, часы:минуты, например 14:30.",
  },
  {
    en: "Customer name and phone are required. Phone: a Georgian mobile (5XX XX XX XX), or any number with its country code (+995 …).",
    ka: "კლიენტის სახელი და ტელეფონი სავალდებულოა. ტელეფონი: ქართული მობილური (5XX XX XX XX) ან ნებისმიერი ნომერი ქვეყნის კოდით (+995 …).",
    ru: "Имя клиента и телефон обязательны. Телефон: грузинский мобильный (5XX XX XX XX) или любой номер с кодом страны (+995 …).",
  },
  {
    en: "Service 1 is required. For a longer visit add Service 2 and 3, in the order they're done. Choose from the list: these are your own services.",
    ka: "სერვისი 1 სავალდებულოა. გრძელი ვიზიტისთვის დაამატეთ სერვისი 2 და 3, შესრულების თანმიმდევრობით. აირჩიეთ სიიდან: ეს თქვენი სერვისებია.",
    ru: "Услуга 1 обязательна. Для долгого визита добавьте услуги 2 и 3 в порядке выполнения. Выбирайте из списка: это ваши услуги.",
  },
  {
    en: "Professional: who does it. Leave it empty and the booking goes to whoever is free then.",
    ka: "სპეციალისტი: ვინ შეასრულებს. თუ ცარიელს დატოვებთ, ჯავშანი იმ დროს თავისუფალ სპეციალისტს მიენიჭება.",
    ru: "Специалист: кто выполняет. Если оставить пустым, запись получит тот, кто в это время свободен.",
  },
  {
    en: "Branch (only when you have several): where it takes place.",
    ka: "ფილიალი (მხოლოდ რამდენიმე ფილიალის შემთხვევაში): სად ტარდება ვიზიტი.",
    ru: "Филиал (только если их несколько): где проходит визит.",
  },
  {
    en: "Notes are optional; your staff see them on the booking.",
    ka: "შენიშვნა არასავალდებულოა; მას თანამშრომლები ჯავშანზე ხედავენ.",
    ru: "Заметки необязательны; сотрудники видят их в записи.",
  },
  {
    en: "How long it takes and what it costs come from your services, as for any booking.",
    ka: "ხანგრძლივობა და ფასი, როგორც ნებისმიერ ჯავშანზე, თქვენი სერვისებიდან აიღება.",
    ru: "Длительность и цена берутся из ваших услуг, как для любой записи.",
  },
];

const HELP_TITLE = { ka: "როგორ შევავსოთ Bookings ფურცელი", ru: "Как заполнить лист Bookings" };
const CHOOSE = { ka: "აირჩიეთ სიიდან.", ru: "Выберите из списка." };

/** ExcelJS adds a validation to a whole range at once; its typings only know the per-cell form. */
type RangeValidations = { dataValidations: { add(range: string, validation: ExcelJS.DataValidation): void } };

/**
 * R650: a business's import template — the bookings sheet with its columns,
 * dropdowns of the business's own services, professionals and branches (so a
 * name can't be mistyped), date and time cells Excel understands, and the
 * instructions in English and Georgian (Russian for a CMS in Russian, R720).
 */
export async function buildImportTemplate(catalog: TemplateCatalog, lang: TemplateLang = "ka"): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(BOOKINGS_SHEET, { views: [{ state: "frozen", ySplit: 1 }] });
  const help = workbook.addWorksheet(HELP_SHEET);
  const lists = workbook.addWorksheet(LISTS_SHEET, { state: "hidden" });

  const columns = IMPORT_COLUMNS.filter((column) => column.key !== "branch" || catalog.branches.length > 1);
  sheet.columns = columns.map((column) => ({ header: columnHeader(column, lang), key: column.key, width: widthOf(column) }));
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
        error: `Choose from the list. / ${CHOOSE[lang]}`,
      });
    }
  });

  help.columns = [{ width: 90 }, { width: 90 }];
  help.addRow(["How to fill in the Bookings sheet", HELP_TITLE[lang]]).font = { bold: true };
  for (const line of HELP) help.addRow([line.en, line[lang]]);
  help.eachRow((row) => (row.alignment = { wrapText: true, vertical: "top" }));

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

function widthOf(column: ImportColumn): number {
  if (column.key === "notes") return 40;
  if (column.key === "customer" || column.key.startsWith("service") || column.key === "professional") return 26;
  return 18;
}
