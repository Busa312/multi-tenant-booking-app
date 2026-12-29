import type { ReactNode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { AutoTranslated, LocalizedText, TranslateRequest } from "@booking/shared-types";
import { I18nProvider } from "../i18n/I18nContext.js";
import { cachedApi } from "./cache.js";
import { useLocalizedForm } from "./useLocalizedForm.js";

jest.mock("./cache.js", () => ({ cachedApi: { getTranslationConfig: jest.fn(), translate: jest.fn() } }));

// R700: what a form does while translations are asked for, fail, or arrive late

const config = cachedApi.getTranslationConfig as jest.Mock;
const translate = cachedApi.translate as jest.Mock;

const LOCALES = ["en", "ka"];
const SAVED: AutoTranslated = { name: { from: "en", auto: ["ka"] } };

function open(options: { value?: string; i18n?: LocalizedText; saved?: AutoTranslated; kind?: "text" | "name"; maxLength?: number } = {}) {
  const { value = "Manicure", i18n = { ka: "მანიკური" }, saved = SAVED, kind, maxLength } = options;
  return renderHook(
    () => useLocalizedForm({ locales: LOCALES, fields: { name: { value, i18n, kind, maxLength } }, autoTranslated: saved }),
    { wrapper: ({ children }: { children: ReactNode }) => <I18nProvider>{children}</I18nProvider> },
  );
}
type Form = ReturnType<typeof open>["result"];
const type = (form: Form, text: string) => act(() => form.current.field("name").onChange(text));
async function settle(form: Form) {
  let settled: Awaited<ReturnType<typeof form.current.settle>> | undefined;
  await act(async () => {
    settled = await form.current.settle();
  });
  return settled;
}

beforeEach(() => {
  localStorage.setItem("booking_cms_lang", "en");
  config.mockResolvedValue({ available: true });
  translate.mockImplementation(({ text, to }: TranslateRequest) =>
    Promise.resolve({ translations: Object.fromEntries(to.map((locale) => [locale, `${locale}:${text}`])) }),
  );
});

describe("saving", () => {
  it("translates what was just typed first, and says what it was translated from", async () => {
    const { result } = open();
    type(result, "Pedicure");
    await expect(settle(result)).resolves.toEqual({
      text: { value: { name: "Pedicure" }, i18n: { name: { ka: "ka:Pedicure" } }, autoTranslated: SAVED },
    });
  });

  it("is refused once when translating fails, then goes through", async () => {
    translate.mockRejectedValue(new Error("offline"));
    const { result } = open();
    type(result, "Pedicure");
    await expect(settle(result)).resolves.toEqual({ refused: "translation.errSave" });
    expect(result.current.translation).toMatchObject({ enabled: true, failed: ["ka"], canRetry: true });
    await expect(settle(result)).resolves.toMatchObject({ text: { value: { name: "Pedicure" }, i18n: { name: {} } } });
  });

  it("is refused too when it can't be learnt whether there is a translator, not saved without a word", async () => {
    config.mockRejectedValue(new Error("offline"));
    translate.mockRejectedValue(new Error("offline"));
    const { result } = open();
    type(result, "Pedicure");
    await expect(settle(result)).resolves.toEqual({ refused: "translation.errSave" });
    expect(result.current.translation).toMatchObject({ enabled: true, failed: ["ka"] });
  });

  it("without a translator goes through, and removes nothing", async () => {
    config.mockResolvedValue({ available: false });
    const { result } = open();
    type(result, "Pedicure");
    await expect(settle(result)).resolves.toMatchObject({ text: { i18n: { name: { ka: "მანიკური" } } } });
    expect(translate).not.toHaveBeenCalled();
  });

  it("translates text typed while it waits, instead of saving it with the older translation", async () => {
    let answerFirst: (answer: { translations: LocalizedText }) => void = () => undefined;
    translate.mockImplementationOnce(() => new Promise((resolve) => (answerFirst = resolve)));
    const { result } = open();
    type(result, "New");
    let saving: ReturnType<typeof result.current.settle> | undefined;
    act(() => {
      saving = result.current.settle();
    });
    await waitFor(() => expect(translate).toHaveBeenCalledTimes(1));
    type(result, "Newer");
    await act(async () => {
      answerFirst({ translations: { ka: "ka:New" } });
      await saving;
    });
    await expect(saving).resolves.toMatchObject({ text: { value: { name: "Newer" }, i18n: { name: { ka: "ka:Newer" } } } });
  });
});

describe("a translation too long for its field", () => {
  it("is shown to be shortened: nothing is asked again, and saving is refused once", async () => {
    translate.mockResolvedValue({ translations: { ka: "ა".repeat(12) } });
    const { result } = open({ maxLength: 10 });
    type(result, "Pedicure");
    await expect(settle(result)).resolves.toEqual({ refused: "translation.errTooLong" });
    expect(result.current.translation).toMatchObject({ failed: [], tooLong: ["ka"] });
    act(() => result.current.setLocale("ka"));
    expect(result.current.field("name").text).toBe("ა".repeat(12));

    type(result, "მოკლე");
    expect(result.current.translation.tooLong).toEqual([]);
    await expect(settle(result)).resolves.toMatchObject({ text: { i18n: { name: { ka: "მოკლე" } } } });
    expect(translate).toHaveBeenCalledTimes(1);
  });
});

it("doesn't offer to retry a name that can't be spelled", async () => {
  translate.mockResolvedValue({ translations: {} });
  const { result } = open({ value: "", i18n: {}, saved: {}, kind: "name" });
  type(result, "Nîkøß");
  await settle(result);
  expect(result.current.translation).toMatchObject({ failed: ["ka"], canRetry: false });
});

it("'Translate automatically' works after the language first written in is gone", async () => {
  const { result } = open({ value: "Hair", i18n: {}, saved: { name: { from: null, auto: ["en"] } } });
  expect(result.current.translation.missing).toEqual(["ka"]);
  await act(async () => result.current.translation.translateMissing());
  await waitFor(() => expect(result.current.field("name").isPending).toBe(false));
  expect(translate).toHaveBeenCalledWith({ text: "Hair", kind: "text", from: "en", to: ["ka"] });
  expect(result.current.translation.missing).toEqual([]);
});
