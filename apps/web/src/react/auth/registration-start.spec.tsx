import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement, StrictMode } from "react";
import { BehaviorSubject, of } from "rxjs";

import { LoginEmailServiceAbstraction } from "@bitwarden/auth/common";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { RegisterSendVerificationEmailRequest } from "@bitwarden/common/auth/models/request/registration/register-send-verification-email.request";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { ClientType } from "@bitwarden/common/enums";
import { AvailableRegionsService } from "@bitwarden/common/platform/abstractions/available-regions.service";
import {
  EnvironmentService,
  Region,
} from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ToastService } from "@bitwarden/react-components";
import {
  ANON_LAYOUT_DEFAULTS,
  AnonLayoutWrapperDataService,
  DialogService,
} from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { RegistrationStartPage, RegistrationStartSecondary } from "./registration-start";

const US = { key: Region.US, domain: "bitwarden.com", urls: {} };
const EU = { key: Region.EU, domain: "bitwarden.eu", urls: {} };

const navigate = jest.fn().mockResolvedValue(true);
const layout = { setAnonLayoutWrapperData: jest.fn(), resetToCachedRouteData: jest.fn() };
const accountApi = { registerSendVerificationEmail: jest.fn() };
const validation = { showError: jest.fn() };
const toast = { showToast: jest.fn() };
const invites = {
  getOpenOrgInvite: jest.fn(),
  validateOpenOrgInviteEmailDomain: jest.fn(),
  clearOpenOrgInvite: jest.fn().mockResolvedValue(undefined),
  sealOpenOrgInvite: jest.fn(),
};
let env$: BehaviorSubject<{ getRegion: () => Region }>;
const environment = {
  get environment$() {
    return env$;
  },
  availableRegions: () => [US, EU],
  setEnvironment: jest.fn(async (region: Region) => {
    env$.next({ getRegion: () => region });
  }),
};

const invite = {
  organizationId: "org-1",
  organizationName: "Acme",
  inviteLinkCode: "code",
  inviteKey: "key",
};

function renderPage(
  page: ReactElement,
  {
    queryParams = {},
    loginEmail = null,
    selfHost = false,
    region = Region.US,
  }: {
    queryParams?: Record<string, string>;
    loginEmail?: string | null;
    selfHost?: boolean;
    region?: Region;
  } = {},
) {
  env$ = new BehaviorSubject({ getRegion: () => region });
  const services = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...values: string[]) =>
          [key, ...values.filter((value) => value != null && value !== "")].join(":"),
      },
    ],
    [AccountApiService, accountApi],
    [AnonLayoutWrapperDataService, layout],
    [AvailableRegionsService, { availableRegions$: of([US, EU]) }],
    [DialogService, {}],
    [EnvironmentService, environment],
    [LoginEmailServiceAbstraction, { loginEmail$: of(loginEmail) }],
    [OrganizationInviteService, invites],
    [PlatformUtilsService, { isSelfHost: () => selfHost, getClientType: () => ClientType.Web }],
    [ToastService, toast],
    [ValidationService, validation],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    createElement(
      StrictMode,
      null,
      createElement(
        ServicesProvider,
        { locator },
        createElement(
          NavigationProvider,
          { navigation: { navigate, params$: of({}), queryParams$: of(queryParams) } },
          page,
        ),
      ),
    ),
  );
}

const emailInput = () =>
  document.getElementById("register-start_form_input_email") as HTMLInputElement;
const marketingBox = () =>
  document.getElementById(
    "register-start-form-input-receive-marketing-emails",
  ) as HTMLInputElement | null;
const combobox = () => document.querySelector<HTMLInputElement>("[role=combobox]");
const option = (label: string) =>
  Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find((element) =>
    element.textContent?.includes(label),
  )!;
const submitForm = () => fireEvent.submit(screen.getByText("continue").closest("form")!);
const lastRequest = () =>
  accountApi.registerSendVerificationEmail.mock.calls.at(
    -1,
  )![0] as RegisterSendVerificationEmailRequest;

describe("unit 18 package d registration start", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invites.getOpenOrgInvite.mockResolvedValue(null);
    accountApi.registerSendVerificationEmail.mockResolvedValue(null);
  });

  it("defaults marketing emails to on for US and off for EU, and resets on region change", async () => {
    renderPage(<RegistrationStartPage />);
    await waitFor(() => expect(marketingBox()!.checked).toBe(true));
    expect(screen.getByTestId("bit-select-value").textContent).toContain("bitwarden.com");

    fireEvent.click(marketingBox()!);
    expect(marketingBox()!.checked).toBe(false);

    fireEvent.keyDown(combobox(), { key: "ArrowDown" });
    fireEvent.click(option("bitwarden.eu"));
    await waitFor(() => expect(environment.setEnvironment).toHaveBeenCalledWith(Region.EU));
    expect(marketingBox()!.checked).toBe(false);

    fireEvent.keyDown(combobox(), { key: "ArrowDown" });
    fireEvent.click(option("bitwarden.com"));
    await waitFor(() => expect(marketingBox()!.checked).toBe(true));
  });

  it("re-applies the region's marketing default when the environment re-emits the same region", async () => {
    renderPage(<RegistrationStartPage />);
    await waitFor(() => expect(marketingBox()!.checked).toBe(true));
    fireEvent.click(marketingBox()!);
    expect(marketingBox()!.checked).toBe(false);

    act(() => env$.next({ getRegion: () => Region.US }));
    await waitFor(() => expect(marketingBox()!.checked).toBe(true));
    expect(environment.setEnvironment).not.toHaveBeenCalled();
  });

  it("starts EU with marketing off", async () => {
    renderPage(<RegistrationStartPage />, { region: Region.EU });
    await waitFor(() =>
      expect(screen.getByTestId("bit-select-value").textContent).toContain("bitwarden.eu"),
    );
    expect(marketingBox()!.checked).toBe(false);
  });

  it("hides the region selector and marketing checkbox on self-hosted web", () => {
    renderPage(<RegistrationStartPage />, { selfHost: true });
    expect(combobox()).toBeNull();
    expect(marketingBox()).toBeNull();
  });

  it("applies an email query param only when it has '@', with emailReadonly only for 'true'", () => {
    renderPage(<RegistrationStartPage />, {
      queryParams: { email: "invited@example.com", emailReadonly: "true" },
    });
    expect(emailInput().value).toBe("invited@example.com");
    expect(emailInput().hasAttribute("readonly")).toBe(true);
  });

  it("ignores an email query param without '@'", () => {
    renderPage(<RegistrationStartPage />, {
      queryParams: { email: "not-an-email", emailReadonly: "true" },
    });
    expect(emailInput().value).toBe("");
    expect(emailInput().hasAttribute("readonly")).toBe(false);
  });

  it("prefills the remembered login email", () => {
    renderPage(<RegistrationStartPage />, { loginEmail: "remembered@example.com" });
    expect(emailInput().value).toBe("remembered@example.com");
  });

  it("shows the error summary only after an invalid submit and does not call the API", async () => {
    renderPage(<RegistrationStartPage />);
    expect(document.querySelector("bit-error-summary")).toBeNull();
    fireEvent.change(emailInput(), { target: { value: "bad" } });
    submitForm();
    await waitFor(() => expect(document.querySelector("bit-error-summary")).not.toBeNull());
    expect(accountApi.registerSendVerificationEmail).not.toHaveBeenCalled();
  });

  it("goes straight to finish-signup when the server returns a token", async () => {
    accountApi.registerSendVerificationEmail.mockResolvedValue("signup-token");
    renderPage(<RegistrationStartPage />);
    await waitFor(() => expect(marketingBox()!.checked).toBe(true));
    fireEvent.change(emailInput(), { target: { value: "new@example.com" } });
    submitForm();

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["/finish-signup"], {
        queryParams: { token: "signup-token", email: "new@example.com" },
      }),
    );
    const request = lastRequest();
    expect(request.email).toBe("new@example.com");
    expect(request.name).toBeNull();
    expect(request.receiveMarketingEmails).toBe(true);
  });

  it("switches to the check-email state with default layout data, and back", async () => {
    renderPage(<RegistrationStartPage />);
    fireEvent.change(emailInput(), { target: { value: "new@example.com" } });
    fireEvent.change(document.getElementById("register-start_form_input_name")!, {
      target: { value: "New User" },
    });
    submitForm();

    await waitFor(() => expect(document.getElementById("follow_the_link_body")).not.toBeNull());
    expect(document.getElementById("follow_the_link_body")!.textContent).toContain(
      "new@example.com",
    );
    expect(lastRequest().name).toBe("New User");
    expect(layout.setAnonLayoutWrapperData).toHaveBeenLastCalledWith(
      expect.objectContaining({
        pageTitle: { key: "checkYourEmail" },
        hidePageIcon: ANON_LAYOUT_DEFAULTS.hidePageIcon,
        heroTextAlignment: ANON_LAYOUT_DEFAULTS.heroTextAlignment,
      }),
    );

    fireEvent.click(screen.getByText("goBack"));
    expect(layout.resetToCachedRouteData).toHaveBeenCalledTimes(1);
    expect(emailInput().value).toBe("new@example.com");
  });

  describe("with an open organization invite", () => {
    beforeEach(() => {
      invites.getOpenOrgInvite.mockResolvedValue(invite);
      invites.sealOpenOrgInvite.mockResolvedValue("sealed-blob");
    });

    it("overrides the title once", async () => {
      renderPage(<RegistrationStartPage />);
      await waitFor(() =>
        expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
          pageTitle: { key: "joinOrganizationName", placeholders: ["Acme"] },
        }),
      );
      expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledTimes(1);
    });

    it("sends the sealed invite with the request when the domain is allowed", async () => {
      invites.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "allowed" });
      renderPage(<RegistrationStartPage />);
      fireEvent.change(emailInput(), { target: { value: "a@acme.com" } });
      submitForm();

      await waitFor(() => expect(accountApi.registerSendVerificationEmail).toHaveBeenCalled());
      expect(invites.sealOpenOrgInvite).toHaveBeenCalledWith("a@acme.com", {
        organizationId: "org-1",
        inviteLinkCode: "code",
        inviteKey: "key",
      });
      expect(lastRequest().openOrgInvite).toEqual(
        expect.objectContaining({
          organizationId: "org-1",
          code: "code",
          sealedOpenOrgInviteData: "sealed-blob",
        }),
      );
    });

    it("shows the domain error on the email field until the email changes", async () => {
      invites.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "not-allowed" });
      renderPage(<RegistrationStartPage />);
      fireEvent.change(emailInput(), { target: { value: "a@other.com" } });
      submitForm();

      await waitFor(() =>
        expect(screen.getByText(/openOrgInviteEmailDomainNotAllowed/)).toBeTruthy(),
      );
      expect(accountApi.registerSendVerificationEmail).not.toHaveBeenCalled();

      // A resubmit with the same email is still invalid and skips the server.
      invites.validateOpenOrgInviteEmailDomain.mockClear();
      submitForm();
      await waitFor(() => expect(document.querySelector("bit-error-summary")).not.toBeNull());
      expect(invites.validateOpenOrgInviteEmailDomain).not.toHaveBeenCalled();

      fireEvent.change(emailInput(), { target: { value: "a@acme.com" } });
      expect(screen.queryByText(/openOrgInviteEmailDomainNotAllowed/)).toBeNull();
    });

    it("clears the invite and routes to the invalid-link page on link-invalid", async () => {
      invites.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "link-invalid" });
      renderPage(<RegistrationStartPage />);
      fireEvent.change(emailInput(), { target: { value: "a@acme.com" } });
      submitForm();

      await waitFor(() =>
        expect(navigate).toHaveBeenCalledWith(["/organization-invite-link-invalid"], {
          queryParams: { orgName: "Acme", returnTo: "registration" },
        }),
      );
      expect(invites.clearOpenOrgInvite).toHaveBeenCalled();
      expect(accountApi.registerSendVerificationEmail).not.toHaveBeenCalled();
    });

    it("fails open on an unexpected pre-check error", async () => {
      invites.validateOpenOrgInviteEmailDomain.mockResolvedValue({
        kind: "unexpected",
        errorMessage: "boom",
      });
      renderPage(<RegistrationStartPage />);
      fireEvent.change(emailInput(), { target: { value: "a@acme.com" } });
      submitForm();

      await waitFor(() => expect(accountApi.registerSendVerificationEmail).toHaveBeenCalled());
      expect(validation.showError).toHaveBeenCalledWith("boom");
    });

    it("omits the invite when sealing fails", async () => {
      invites.validateOpenOrgInviteEmailDomain.mockResolvedValue({ kind: "allowed" });
      invites.sealOpenOrgInvite.mockResolvedValue(null);
      renderPage(<RegistrationStartPage />);
      fireEvent.change(emailInput(), { target: { value: "a@acme.com" } });
      submitForm();

      await waitFor(() => expect(accountApi.registerSendVerificationEmail).toHaveBeenCalled());
      expect(lastRequest().openOrgInvite).toBeUndefined();
    });
  });

  it("renders the secondary login link and navigates to the configured route", async () => {
    renderPage(<RegistrationStartSecondary loginRoute="/login" />);
    expect(screen.getByText(/alreadyHaveAccount/)).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText("logIn"));
    });
    expect(navigate).toHaveBeenCalledWith("/login");
    expect(screen.getByText("logIn").closest("a")!.getAttribute("href")).toBe("#/login");
  });
});
