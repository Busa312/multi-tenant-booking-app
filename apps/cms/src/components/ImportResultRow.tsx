import type { ImportRowOutcome, ImportRowResult } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { cx } from "../lib/cx.js";
import { importProblemText } from "../lib/importProblems.js";
import { importColumns } from "../lib/importRowClasses.js";
import { formatDateLabel } from "../lib/tenantTime.js";
import { Pill, type PillTone } from "./ui/index.js";

interface ImportResultRowProps {
  row: ImportRowResult;
}

const TONES: Record<ImportRowOutcome, PillTone> = {
  ready: "success",
  imported: "success",
  duplicate: "neutral",
  clash: "warning",
  error: "danger",
};

/** R720: one row of the file — what it says, and what will (or did) become of it. */
export function ImportResultRow({ row }: ImportResultRowProps) {
  const { t, lang, messages } = useI18n();
  return (
    <div className={cx("grid grid-cols-[auto_minmax(0,1fr)] items-center gap-y-1 py-3.5", importColumns)}>
      <div className="text-base-content/70 tabular-nums">
        {/* The heading that says so is hidden on a phone. */}
        <span className="sm:sr-only">{t("bookingImport.colRow")} </span>
        {row.row}
      </div>
      <div className="min-w-0">
        <Pill tone={TONES[row.outcome]}>{t(`bookingImport.outcome_${row.outcome}`)}</Pill>
      </div>
      <div className="col-span-2 flex min-w-0 flex-wrap items-baseline gap-x-2 sm:col-span-1 sm:block">
        <div>{row.date ? formatDateLabel(row.date, lang) : "—"}</div>
        <div className="text-sm text-base-content/70 tabular-nums">{row.time || "—"}</div>
      </div>
      <div className="col-span-2 min-w-0 sm:col-span-1">
        <div className="font-semibold break-words">{row.customer || "—"}</div>
        <div className="text-sm break-words text-base-content/70">
          {[row.services.join(", "), row.professional].filter(Boolean).join(" · ")}
        </div>
        {row.problems.map((problem, index) => (
          <div key={index} className="mt-1 text-sm break-words">
            {importProblemText(problem, messages, t)}
          </div>
        ))}
      </div>
    </div>
  );
}
