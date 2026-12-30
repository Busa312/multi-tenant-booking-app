import { act, render } from "@testing-library/react";
import { I18nProvider, useI18n } from "./I18nContext.js";

let setLang: ReturnType<typeof useI18n>["setLang"];
function Probe() {
  setLang = useI18n().setLang;
  return null;
}

// R570: what screen readers and the browser's own translation go by
it("tells the browser the page's language from the start, and when it's switched", () => {
  localStorage.setItem("booking_cms_lang", "ka");
  document.documentElement.lang = "en";
  render(
    <I18nProvider>
      <Probe />
    </I18nProvider>,
  );
  expect(document.documentElement.lang).toBe("ka");

  act(() => setLang("ru"));
  expect(document.documentElement.lang).toBe("ru");
});
