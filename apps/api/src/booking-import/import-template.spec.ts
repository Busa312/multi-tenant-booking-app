import ExcelJS from "exceljs";
import { parseImportTable } from "./import-rows.js";
import { readSheet } from "./import-sheet.js";
import { buildImportTemplate } from "./import-template.js";

const catalog = { services: ["მანიკური", "Pedicure"], professionals: ["Nino", "Ana"], branches: ["Vake", "Saburtalo"] };

async function load(file: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(file as unknown as ArrayBuffer);
  return workbook;
}

// R650: the business's own template
describe("buildImportTemplate", () => {
  it("is read back by the import: its header names every column, and a filled row is a booking", async () => {
    const workbook = await load(await buildImportTemplate(catalog));
    const sheet = workbook.getWorksheet("Bookings");
    sheet?.addRow([new Date(Date.UTC(2027, 0, 15)), new Date(Date.UTC(1899, 11, 30, 14, 30)), "Nino K.", "555123456", "მანიკური", "", "", "Ana", "Vake", ""]);

    const table = parseImportTable(await readSheet(Buffer.from(await workbook.xlsx.writeBuffer())));

    expect(table.ok && table.rows).toEqual([
      expect.objectContaining({ date: "2027-01-15", time: "14:30", customer: "Nino K.", services: ["მანიკური"], professional: "Ana", branch: "Vake", problems: [] }),
    ]);
  });

  // R720
  it("in Russian is read back too, and explains itself in Russian", async () => {
    const workbook = await load(await buildImportTemplate(catalog, "ru"));
    const sheet = workbook.getWorksheet("Bookings");
    sheet?.addRow([new Date(Date.UTC(2027, 0, 15)), new Date(Date.UTC(1899, 11, 30, 14, 30)), "Нино К.", "555123456", "Pedicure", "", "", "Nino", "Vake", "Окно"]);

    const table = parseImportTable(await readSheet(Buffer.from(await workbook.xlsx.writeBuffer())));

    expect(table.ok && table.rows).toEqual([
      expect.objectContaining({ date: "2027-01-15", time: "14:30", services: ["Pedicure"], professional: "Nino", branch: "Vake", notes: "Окно", problems: [] }),
    ]);
    expect(workbook.getWorksheet("How to fill in")?.getCell("B1").value).toBe("Как заполнить лист Bookings");
  });

  it("offers the business's own services, team and branches as dropdowns", async () => {
    const workbook = await load(await buildImportTemplate(catalog));
    const sheet = workbook.getWorksheet("Bookings");

    expect(sheet?.getCell("E2").dataValidation).toMatchObject({ type: "list", formulae: ["'Lists'!$A$2:$A$3"] });
    expect(sheet?.getCell("H500").dataValidation).toMatchObject({ type: "list", formulae: ["'Lists'!$B$2:$B$3"] });
    expect(sheet?.getCell("I2").dataValidation).toMatchObject({ type: "list", formulae: ["'Lists'!$C$2:$C$3"] });
    expect(workbook.getWorksheet("Lists")?.state).toBe("hidden");
  });

  it("leaves the branch out when there's nothing to choose", async () => {
    const workbook = await load(await buildImportTemplate({ ...catalog, branches: ["Vake"] }));
    const headers = (workbook.getWorksheet("Bookings")?.getRow(1).values as unknown[]).filter(Boolean);

    expect(headers).not.toContain("Branch / ფილიალი");
    expect(headers).toContain("Notes / შენიშვნა");
  });
});
