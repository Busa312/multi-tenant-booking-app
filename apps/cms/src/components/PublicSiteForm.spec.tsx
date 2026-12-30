import { fireEvent, render, screen } from "@testing-library/react";
import type { Tenant } from "@booking/shared-types";
import { I18nProvider } from "../i18n/I18nContext.js";
import { cachedApi } from "../lib/cache.js";
import { PublicSiteForm } from "./PublicSiteForm.js";

jest.mock("../lib/cache.js", () => ({
  cachedApi: {
    getTranslationConfig: jest.fn(),
    translate: jest.fn(),
    updateTenantLocales: jest.fn(),
    updateTenantCopy: jest.fn(),
  },
}));
const mockBackToSetup = jest.fn();
jest.mock("../lib/useBackToSetup.js", () => ({ useBackToSetup: () => mockBackToSetup }));

const api = jest.mocked(cachedApi);
const SAVED = "Saved — your site updates shortly.";

const show = () => {
  const tenant = { configJson: { enabledLocales: ["en", "ka"], copy: { title: "Aura", titleI18n: { ka: "აურა" } } } };
  render(
    <I18nProvider>
      <PublicSiteForm tenant={tenant as unknown as Tenant} />
    </I18nProvider>,
  );
};
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

beforeEach(() => {
  localStorage.setItem("booking_cms_lang", "en");
  api.getTranslationConfig.mockResolvedValue({ available: false });
  mockBackToSetup.mockReturnValue(false);
});

describe("PublicSiteForm", () => {
  it("says 'Saved' until the text is changed again", async () => {
    show();
    save();
    await screen.findByText(SAVED);

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Aura Studio" } });
    expect(screen.queryByText(SAVED)).toBeNull();
  });

  // R420
  it("opened from the setup guide, goes back to it instead", async () => {
    mockBackToSetup.mockReturnValue(true);
    show();
    save();
    await screen.findByRole("button", { name: "Save changes" });
    expect(api.updateTenantCopy).toHaveBeenCalledWith(expect.objectContaining({ title: "Aura", titleI18n: { ka: "აურა" } }));
    expect(mockBackToSetup).toHaveBeenCalled();
    expect(screen.queryByText(SAVED)).toBeNull();
  });
});
