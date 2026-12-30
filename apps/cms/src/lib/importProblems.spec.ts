import { ApiError } from "@booking/api-client";
import type { ImportProblem } from "@booking/shared-types";
import en from "../i18n/messages/en.json";
import type { Messages } from "../i18n/I18nContext.js";
import { fileProblemFromError, importProblemText } from "./importProblems.js";

const messages = en as unknown as Messages;
/** As the real one: a dotted path, `{name}` filled in, the key itself when there's no text. */
const t = (key: string, vars: Record<string, string | number> = {}) => {
  const text = key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], en);
  return typeof text === "string" ? text.replace(/\{(\w+)\}/g, (all, name: string) => String(vars[name] ?? all)) : key;
};
const say = (problem: ImportProblem) => importProblemText(problem, messages, t);

// R720
describe("importProblemText", () => {
  it("says what's wrong with the values the API gives", () => {
    expect(say({ code: "service_not_performed", values: { professional: "Nino", service: "Manicure" } })).toBe(
      "Nino doesn't perform “Manicure”.",
    );
  });

  it("names the missing columns, not their keys", () => {
    expect(say({ code: "file_columns_missing", values: { columns: "date,service1" } })).toContain("Date, Service 1.");
  });

  it("falls back for a code this page doesn't know yet", () => {
    expect(say({ code: "from_the_future" } as unknown as ImportProblem)).toBe(en.common.somethingWrong);
  });
});

describe("fileProblemFromError", () => {
  it("reads the API's file problem", () => {
    const problem = { code: "file_old_xls" };
    expect(fileProblemFromError(new ApiError(400, { code: "import_file", message: "…", problem }))).toEqual(problem);
  });

  it("is null for any other failure", () => {
    expect(fileProblemFromError(new ApiError(400, { message: "Bad request" }))).toBeNull();
    expect(fileProblemFromError(new ApiError(500, undefined))).toBeNull();
    expect(fileProblemFromError(new TypeError("network"))).toBeNull();
  });
});
