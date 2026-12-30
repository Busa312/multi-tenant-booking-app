import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ApiError } from "@booking/api-client";
import { I18nProvider } from "../i18n/I18nContext.js";
import { cmsApiClient } from "../lib/api.js";
import { LoginPage } from "./Login.js";

jest.mock("../lib/api.js", () => ({ cmsApiClient: { login: jest.fn() } }));
const mockLogin = jest.fn();
jest.mock("../auth/AuthContext.js", () => ({ useAuth: () => ({ login: mockLogin, sessionExpired: false }) }));

const api = jest.mocked(cmsApiClient);
const session = { userId: "u1", tenantId: "t2", role: "owner" as const, professionalId: null, expiresAt: "2027-01-06T10:00:00.000Z" };
const choice = {
  businesses: [
    { tenantId: "t1", name: "Vake Nails", subdomain: "vake" },
    { tenantId: "t2", name: "Saburtalo Hair", subdomain: "saburtalo" },
  ],
};

const signIn = () => {
  render(
    <I18nProvider>
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    </I18nProvider>,
  );
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "nino@example.ge" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "correct horse" } });
  fireEvent.click(screen.getByRole("button", { name: /Sign in/ }));
};

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.setItem("booking_cms_lang", "en");
});

// R710
describe("LoginPage", () => {
  it("signs in with an email and a password alone", async () => {
    api.login.mockResolvedValue(session);
    signIn();

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(session));
    expect(api.login).toHaveBeenCalledWith({ email: "nino@example.ge", password: "correct horse" });
  });

  it("asks which business when there are several, and signs in to the chosen one", async () => {
    api.login.mockResolvedValueOnce(choice).mockResolvedValueOnce(session);
    signIn();

    fireEvent.click(await screen.findByRole("button", { name: /Saburtalo Hair/ }));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith(session));
    expect(api.login).toHaveBeenLastCalledWith({ email: "nino@example.ge", password: "correct horse", tenantId: "t2" });
  });

  it("goes back from the choice to the form, with the email still there", async () => {
    api.login.mockResolvedValueOnce(choice);
    signIn();

    fireEvent.click(await screen.findByRole("button", { name: "Use a different email" }));

    expect(screen.getByLabelText<HTMLInputElement>("Email").value).toBe("nino@example.ge");
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it("says the email or password is wrong", async () => {
    api.login.mockRejectedValue(new ApiError(401, {}));
    signIn();

    expect(await screen.findByText("Invalid email or password")).toBeTruthy();
  });
});
