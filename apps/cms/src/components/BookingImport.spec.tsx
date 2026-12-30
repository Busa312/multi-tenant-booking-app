import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@booking/api-client";
import type { ImportBookingsResponse, ImportRowOutcome, ImportRowResult } from "@booking/shared-types";
import { I18nProvider } from "../i18n/I18nContext.js";
import { cachedApi } from "../lib/cache.js";
import { MAX_IMPORT_BYTES } from "../lib/importFile.js";
import { BookingImport } from "./BookingImport.js";

jest.mock("../lib/cache.js", () => ({ cachedApi: { importBookings: jest.fn(), getImportTemplate: jest.fn() } }));

const api = jest.mocked(cachedApi);

const row = (number: number, outcome: ImportRowOutcome, extra: Partial<ImportRowResult> = {}): ImportRowResult => ({
  row: number,
  outcome,
  problems: [],
  message: null,
  date: "2027-01-15",
  time: "14:30",
  customer: `Customer ${number}`,
  services: ["Manicure"],
  professional: "Nino",
  ...extra,
});
const answer = (committed: boolean, rows: ImportRowResult[]): ImportBookingsResponse => {
  const counts = { ready: 0, imported: 0, duplicate: 0, clash: 0, error: 0 };
  for (const { outcome } of rows) counts[outcome] += 1;
  return { committed, counts, rows };
};
const clash = row(3, "clash", { problems: [{ code: "clash_time_off", values: { professional: "Nino" } }] });

const onImported = jest.fn();
const file = (size = 5) => new File(["x".repeat(size)], "january.csv", { type: "text/csv" });
const choose = (picked = file()) => {
  fireEvent.change(screen.getByLabelText(/Choose (another )?file/), { target: { files: [picked] } });
};
const show = () =>
  render(
    <I18nProvider>
      <MemoryRouter>
        <BookingImport onImported={onImported} />
      </MemoryRouter>
    </I18nProvider>,
  );

const scrollIntoView = jest.fn();
beforeEach(() => {
  localStorage.setItem("booking_cms_lang", "en");
  // jsdom has no layout, so no scrolling either
  Element.prototype.scrollIntoView = scrollIntoView;
});

// R720
describe("BookingImport", () => {
  it("checks a chosen file without saving anything, then imports it", async () => {
    api.importBookings
      .mockResolvedValueOnce(answer(false, [row(2, "ready")]))
      .mockResolvedValueOnce(answer(true, [row(2, "imported")]));
    show();
    choose();

    const button = await screen.findByRole("button", { name: "Import (1)" });
    expect(api.importBookings).toHaveBeenCalledWith({ fileName: "january.csv", data: btoa("xxxxx"), commit: false });
    expect(onImported).not.toHaveBeenCalled();
    expect(scrollIntoView).not.toHaveBeenCalled();

    fireEvent.click(button);
    const link = await screen.findByRole("link", { name: /See them in the calendar/ });
    expect(link.getAttribute("href")).toBe("/bookings?date=2027-01-15");
    expect(api.importBookings).toHaveBeenLastCalledWith(expect.objectContaining({ commit: true, bookOverClashes: false }));
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it("books over clashes only when the owner says so", async () => {
    api.importBookings
      .mockResolvedValueOnce(answer(false, [row(2, "ready"), clash]))
      .mockResolvedValueOnce(answer(true, [row(2, "imported"), row(3, "imported")]));
    show();
    choose();

    expect(await screen.findByText("Nino: time off then.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Import (1)" })).toBeTruthy();
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Import (2)" }));

    await screen.findByText(/Imported bookings: 2/);
    expect(api.importBookings).toHaveBeenLastCalledWith(expect.objectContaining({ commit: true, bookOverClashes: true }));
  });

  it("has nothing to import when every row has a problem", async () => {
    api.importBookings.mockResolvedValue(answer(false, [row(2, "error", { problems: [{ code: "date_missing" }] })]));
    show();
    choose();

    expect(await screen.findByText("The date is missing.")).toBeTruthy();
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Import (0)" }).disabled).toBe(true);
  });

  it("says what's wrong with a file that can't be used", async () => {
    api.importBookings.mockRejectedValue(
      new ApiError(400, { code: "import_file", message: "…", problem: { code: "file_old_xls" } }),
    );
    show();
    choose();

    expect(await screen.findByText(/This is an old Excel file/)).toBeTruthy();
  });

  it("doesn't send a file that's too big", async () => {
    show();
    choose(file(MAX_IMPORT_BYTES + 1));

    expect(await screen.findByText(/The file is too big/)).toBeTruthy();
    expect(api.importBookings).not.toHaveBeenCalled();
  });

  it("doesn't tell anyone about an import that added nothing", async () => {
    api.importBookings
      .mockResolvedValueOnce(answer(false, [row(2, "ready")]))
      .mockResolvedValueOnce(answer(true, [row(2, "duplicate")]));
    show();
    choose();
    fireEvent.click(await screen.findByRole("button", { name: "Import (1)" }));

    await waitFor(() => expect(screen.getByText("No bookings were imported.")).toBeTruthy());
    expect(onImported).not.toHaveBeenCalled();
  });
});
