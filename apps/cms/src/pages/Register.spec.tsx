import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@booking/api-client";
import { LEGAL_VERSION } from "@booking/shared-types";
import { I18nProvider } from "../i18n/I18nContext.js";
import { cmsApiClient } from "../lib/api.js";
import { RegisterPage } from "./Register.js";

jest.mock("../lib/api.js", () => ({
  cmsApiClient: {
    registrationAddress: jest.fn(),
    startRegistration: jest.fn(),
    resendRegistrationCode: jest.fn(),
    confirmRegistration: jest.fn(),
  },
}));
// Both read Vite's import.meta.env
jest.mock("../lib/publicSiteUrl.js", () => ({ siteAddressSuffix: () => ".book-it.ge" }));
jest.mock("../lib/legalLinks.js", () => ({ legalUrl: (doc: string) => `https://example.ge/${doc}/` }));
const mockLogin = jest.fn();
jest.mock("../auth/AuthContext.js", () => ({ useAuth: () => ({ login: mockLogin }) }));

// Every browser has it; jsdom doesn't. Enough of one for the password's length.
Object.assign(globalThis, { TextEncoder: class { encode = (text: string) => ({ length: text.length }); } });

const api = jest.mocked(cmsApiClient);
const SENT = { registrationId: "r1", expiresAt: "2026-12-30T11:00:00.000Z", devCode: null };
const session = { userId: "u1", tenantId: "t1", role: "owner" as const, professionalId: null, expiresAt: "2027-01-06T10:00:00.000Z" };

const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const address = () => screen.getByLabelText<HTMLInputElement>(/booking site's address/).value;
const pause = () => act(async () => void (await jest.advanceTimersByTimeAsync(500)));

const fillIn = async () => {
  render(
    <I18nProvider>
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    </I18nProvider>,
  );
  type("Business name", "Aura Studio");
  await pause();
  type("Email", "nino@example.ge");
  type("Password", "correct horse battery");
  fireEvent.click(screen.getByRole("checkbox"));
};
const send = () => fireEvent.click(screen.getByRole("button", { name: "Continue" }));

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.setItem("booking_cms_lang", "en");
  api.registrationAddress.mockImplementation(async (query) =>
    "name" in query ? { address: "aura-studio", state: "available" } : { address: query.address, state: query.address === "aura" ? "taken" : "available" },
  );
  api.startRegistration.mockReset().mockResolvedValue(SENT);
});
afterEach(() => jest.useRealTimers());

// R730
describe("RegisterPage", () => {
  it("registers with the suggested address, then signs in with the emailed code", async () => {
    api.confirmRegistration.mockResolvedValue(session);
    await fillIn();
    expect(address()).toBe("aura-studio");
    send();

    await waitFor(() => screen.getByLabelText("Code"));
    expect(api.startRegistration).toHaveBeenCalledWith({
      businessName: "Aura Studio",
      subdomain: "aura-studio",
      email: "nino@example.ge",
      password: "correct horse battery",
      phone: "",
      acceptedTermsVersion: LEGAL_VERSION,
      locale: "en",
    });

    type("Code", "123 456");
    fireEvent.click(screen.getByRole("button", { name: "Create my business" }));
    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(session));
    expect(api.confirmRegistration).toHaveBeenCalledWith({ registrationId: "r1", code: "123456" });
  });

  it("keeps an address the owner wrote when the name changes, and says when it's taken", async () => {
    await fillIn();
    type(/booking site's address/, "Aura");
    await pause();
    expect(screen.getByText("This address is taken. Try another.")).toBeTruthy();

    type("Business name", "Something else");
    await pause();
    expect(address()).toBe("aura");
  });

  // The address can't be changed later, so it must be the one for the name as it was sent
  it("never registers the address of an earlier name, even when the form is sent at once", async () => {
    await fillIn();
    api.registrationAddress.mockResolvedValue({ address: "aura-nails", state: "available" });
    type("Business name", "Aura Nails");
    send();

    await waitFor(() => screen.getByLabelText("Code"));
    expect(api.startRegistration).toHaveBeenCalledWith(expect.objectContaining({ businessName: "Aura Nails", subdomain: "aura-nails" }));
    // …and it's shown before the business is created
    expect(screen.getByText("Your booking site: aura-nails.book-it.ge")).toBeTruthy();
  });

  it("asks for an address when none can be made from a name sent at once", async () => {
    await fillIn();
    api.registrationAddress.mockResolvedValue({ address: "", state: "invalid" });
    type("Business name", "!!!");
    send();

    await waitFor(() => screen.getByText(/Use Latin letters, digits and hyphens/));
    expect(api.startRegistration).not.toHaveBeenCalled();
  });

  it("stops saying an address is taken once another one is written", async () => {
    api.startRegistration.mockRejectedValueOnce(new ApiError(409, { code: "registration_field", field: "subdomain", reason: "taken" }));
    await fillIn();
    send();
    await waitFor(() => screen.getByText("This address is taken. Try another."));

    type(/booking site's address/, "aura-vake");
    await pause();
    expect(screen.queryByText("This address is taken. Try another.")).toBeNull();
  });

  it("sends nothing until the terms are accepted", async () => {
    await fillIn();
    fireEvent.click(screen.getByRole("checkbox"));
    send();
    expect(screen.getByText("Accept the terms to continue.")).toBeTruthy();
    expect(api.startRegistration).not.toHaveBeenCalled();
  });

  it("goes back to the form, still filled in, when the address was taken meanwhile", async () => {
    api.confirmRegistration.mockRejectedValue(new ApiError(409, { code: "registration_field", field: "subdomain", reason: "taken" }));
    await fillIn();
    send();
    await waitFor(() => screen.getByLabelText("Code"));
    type("Code", "123456");
    fireEvent.click(screen.getByRole("button", { name: "Create my business" }));

    await waitFor(() => screen.getByText("This address is taken. Try another."));
    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe("nino@example.ge");
  });

  it("says a wrong code is wrong, and lets a new one be sent after a minute", async () => {
    api.confirmRegistration.mockRejectedValue(new ApiError(400, { code: "registration_code", reason: "wrong" }));
    api.resendRegistrationCode.mockResolvedValue({ ...SENT, expiresAt: "2026-12-30T11:01:00.000Z" });
    await fillIn();
    send();
    await waitFor(() => screen.getByLabelText("Code"));
    type("Code", "000000");
    fireEvent.click(screen.getByRole("button", { name: "Create my business" }));
    await waitFor(() => screen.getByText(/That code isn't right/));

    expect(screen.getByRole<HTMLButtonElement>("button", { name: /New code in/ }).disabled).toBe(true);
    for (let second = 0; second < 61; second++) await act(async () => void (await jest.advanceTimersByTimeAsync(1_000)));
    fireEvent.click(screen.getByRole("button", { name: "Send a new code" }));
    await waitFor(() => expect(api.resendRegistrationCode).toHaveBeenCalledWith({ registrationId: "r1", locale: "en" }));
  });
});
