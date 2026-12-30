import { useState } from "react";
import { ApiError } from "@booking/api-client";
import type { ImportBookingsResponse } from "@booking/shared-types";
import { useI18n } from "../i18n/I18nContext.js";
import { cachedApi } from "../lib/cache.js";
import { MAX_IMPORT_BYTES, readAsBase64, saveFile } from "../lib/importFile.js";
import { fileProblemFromError, importProblemText } from "../lib/importProblems.js";
import { ImportFilePicker } from "./ImportFilePicker.js";
import { ImportResults } from "./ImportResults.js";
import { Alert, Button } from "./ui/index.js";

interface BookingImportProps {
  /** After an import that put bookings in the calendar. */
  onImported?: () => void;
}

interface PickedFile {
  name: string;
  /** base64 */
  data: string;
}

/**
 * R720: the owner's upcoming bookings from a spreadsheet: their own template,
 * a check of every row the moment a file is chosen (which saves nothing), then
 * the import. Used by the import page and the setup guide's step alike.
 */
export function BookingImport({ onImported }: BookingImportProps) {
  const { t, lang, messages } = useI18n();
  const [file, setFile] = useState<PickedFile | null>(null);
  const [result, setResult] = useState<ImportBookingsResponse | null>(null);
  const [bookOverClashes, setBookOverClashes] = useState(false);
  const [busy, setBusy] = useState<"template" | "check" | "import" | null>(null);
  const [error, setError] = useState<string | null>(null);

  function explain(err: unknown) {
    const problem = fileProblemFromError(err);
    if (problem) setError(importProblemText(problem, messages, t));
    else setError(t(err instanceof ApiError && err.status === 429 ? "bookingImport.errTooMany" : "common.somethingWrong"));
  }

  async function downloadTemplate() {
    setBusy("template");
    setError(null);
    try {
      saveFile(await cachedApi.getImportTemplate(lang), "bookings.xlsx");
    } catch (err) {
      explain(err);
    } finally {
      setBusy(null);
    }
  }

  async function check(picked: File) {
    setError(null);
    setResult(null);
    setBookOverClashes(false);
    setFile(null);
    if (picked.size > MAX_IMPORT_BYTES) {
      setError(t("bookingImport.problems.file_too_big"));
      return;
    }
    setBusy("check");
    try {
      const read = { name: picked.name, data: await readAsBase64(picked) };
      setFile(read);
      // The check never books over a clash, so every clash is shown; that choice is for the import.
      setResult(await cachedApi.importBookings({ fileName: read.name, data: read.data, commit: false }));
    } catch (err) {
      explain(err);
    } finally {
      setBusy(null);
    }
  }

  async function importChecked() {
    if (!file) return;
    setBusy("import");
    setError(null);
    try {
      const imported = await cachedApi.importBookings({ fileName: file.name, data: file.data, commit: true, bookOverClashes });
      setResult(imported);
      if (imported.counts.imported > 0) onImported?.();
    } catch (err) {
      explain(err);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <ol className="list-decimal space-y-5 pl-5 marker:font-semibold">
        <li>
          <p className="mb-2">{t("bookingImport.stepTemplate")}</p>
          <Button variant="secondary" icon="download" disabled={busy !== null} onClick={() => void downloadTemplate()}>
            {t("bookingImport.downloadTemplate")}
          </Button>
        </li>
        <li>
          <p className="mb-2">{t("bookingImport.stepFile")}</p>
          <ImportFilePicker fileName={file?.name ?? null} disabled={busy !== null} onPick={(picked) => void check(picked)} />
        </li>
      </ol>

      {busy === "check" && (
        <p className="mt-5 flex items-center gap-2 text-sm" role="status">
          <span className="loading loading-spinner loading-sm" aria-hidden="true" />
          {t("bookingImport.checking")}
        </p>
      )}
      {error && <Alert flush className="mt-5">{error}</Alert>}
      {result && (
        <div className="mt-6">
          <ImportResults
            // A new list: back to its first page
            key={`${file?.name}:${result.committed}`}
            result={result}
            bookOverClashes={bookOverClashes}
            onBookOverClashes={setBookOverClashes}
            importing={busy === "import"}
            onImport={() => void importChecked()}
          />
        </div>
      )}
    </div>
  );
}
