import { useEffect, useRef } from "react";
import type { ImportBookingsResponse, ImportRowOutcome } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { cx } from "../lib/cx.js";
import { importColumns } from "../lib/importRowClasses.js";
import { usePagination } from "../lib/usePagination.js";
import { ImportResultRow } from "./ImportResultRow.js";
import { Alert, Button, ButtonLink, Checkbox, Pagination, Table } from "./ui/index.js";

interface ImportResultsProps {
  result: ImportBookingsResponse;
  bookOverClashes: boolean;
  onBookOverClashes: (value: boolean) => void;
  importing: boolean;
  onImport: () => void;
}

const PAGE_SIZE = 20;
// What needs the owner first.
const ORDER: Record<ImportRowOutcome, number> = { error: 0, clash: 1, duplicate: 2, ready: 3, imported: 3 };
const OUTCOMES: readonly ImportRowOutcome[] = ["imported", "ready", "clash", "duplicate", "error"];

/** R720: what the check found, row by row, and the import itself; after it, what was imported and what was left out. */
export function ImportResults({ result, bookOverClashes, onBookOverClashes, importing, onImport }: ImportResultsProps) {
  const { t } = useI18n();
  const { committed, counts } = result;
  const rows = [...result.rows].sort((a, b) => ORDER[a.outcome] - ORDER[b.outcome] || a.row - b.row);
  const topRef = useRef<HTMLDivElement>(null);
  // The import button is under the list, what came of it above: bring it into view.
  useEffect(() => {
    if (committed) topRef.current?.scrollIntoView({ block: "start" });
  }, [committed]);
  const pager = usePagination(rows, PAGE_SIZE);
  const importable = counts.ready + (bookOverClashes ? counts.clash : 0);
  const summary = OUTCOMES.filter((outcome) => counts[outcome] > 0)
    .map((outcome) => `${t(`bookingImport.outcome_${outcome}`)}: ${counts[outcome]}`)
    .join(" · ");
  const firstDay = result.rows
    .filter((row) => row.outcome === "imported")
    .map((row) => row.date)
    .sort()[0];

  return (
    // scroll-mt: clear of the sticky page header
    <div ref={topRef} className="scroll-mt-28">
      {committed ? (
        <Alert variant={counts.imported > 0 ? "success" : "warning"}>
          <p>{t(counts.imported > 0 ? "bookingImport.done" : "bookingImport.doneNothing", { count: counts.imported })}</p>
          {firstDay && (
            <ButtonLink className="mt-2" to={`/bookings?date=${firstDay}`} size="sm" variant="secondary" icon="event_available">
              {t("bookingImport.seeCalendar")}
            </ButtonLink>
          )}
        </Alert>
      ) : (
        <p className="mb-1 text-sm text-base-content/70">{t("bookingImport.checkedNote")}</p>
      )}
      <p className="mb-3 font-semibold tabular-nums" role="status">
        {summary}
      </p>

      <Table>
        <div
          className={cx(
            "hidden items-center bg-base-200/60 py-2.5 text-sm font-semibold text-base-content/70 sm:grid",
            importColumns,
          )}
        >
          <div>{t("bookingImport.colRow")}</div>
          <div>{t("bookingImport.colResult")}</div>
          <div>{t("bookingImport.colWhen")}</div>
          <div>{t("bookingImport.colBooking")}</div>
        </div>
        {pager.pageItems.map((row) => (
          <ImportResultRow key={row.row} row={row} />
        ))}
      </Table>
      <Pagination {...pager} />

      {!committed && (
        <div className="mt-5 border-t border-base-300 pt-4">
          {counts.clash > 0 && (
            <div className="mb-3">
              <Checkbox checked={bookOverClashes} disabled={importing} onChange={onBookOverClashes}>
                {t("bookingImport.bookOverClashes")}
              </Checkbox>
            </div>
          )}
          <Button icon="check" disabled={importing || importable === 0} onClick={onImport}>
            {importing ? t("bookingImport.importing") : t("bookingImport.import", { count: importable })}
          </Button>
          {importable < result.rows.length && (
            <p className="mt-2 text-sm text-base-content/70">{t("bookingImport.leftOutNote")}</p>
          )}
        </div>
      )}
    </div>
  );
}
