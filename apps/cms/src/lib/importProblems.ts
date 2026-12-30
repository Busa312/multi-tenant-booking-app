import { ApiError } from "@booking/api-client";
import type { ImportFileErrorResponse, ImportProblem, ImportProblemCode } from "@booking/shared-types";
import type { Messages } from "../i18n/I18nContext.js";

type Translate = (key: string, vars?: Record<string, string | number>) => string;

/** R720: what's wrong with a file or a row, in the owner's language. */
export function importProblemText(problem: ImportProblem, messages: Messages, t: Translate): string {
  // Typed by code, so a problem the API can report without a text here is a compile error.
  const texts: Record<ImportProblemCode, string> = messages.bookingImport.problems;
  // A newer API may know a code this page doesn't.
  if (!(problem.code in texts)) return t("common.somethingWrong");
  if (problem.code === "file_columns_missing") {
    const columns = String(problem.values?.columns ?? "")
      .split(",")
      .map((key) => t(`bookingImport.columns.${key}`))
      .join(", ");
    return t("bookingImport.problems.file_columns_missing", { columns });
  }
  return t(`bookingImport.problems.${problem.code}`, problem.values);
}

/** The API's answer when the file as a whole can't be used; null for any other failure. */
export function fileProblemFromError(error: unknown): ImportProblem | null {
  if (!(error instanceof ApiError) || error.status !== 400) return null;
  const body = error.body as Partial<ImportFileErrorResponse> | undefined;
  return body?.code === "import_file" && body.problem ? body.problem : null;
}
