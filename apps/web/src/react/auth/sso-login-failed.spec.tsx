import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { of } from "rxjs";

import { EmailCodeSentIcon, ExpiredIcon } from "@bitwarden/assets/svg";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { AnonLayoutWrapperDataService } from "@bitwarden/components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { SsoLoginFailedErrorKind } from "../../app/auth/sso/sso-login-failed-error-kind.type";

import { SsoLoginFailedPage } from "./sso-login-failed";

const navigate = jest.fn().mockResolvedValue(true);
const layout = { setAnonLayoutWrapperData: jest.fn() };
const i18n = {
  t: jest.fn((key: string, ...placeholders: unknown[]) =>
    [key, ...placeholders.filter((p) => p !== undefined)].join(":"),
  ),
};

function renderPage(query: Record<string, string>) {
  const services = new Map<unknown, unknown>([
    [I18nService, i18n],
    [AnonLayoutWrapperDataService, layout],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  return render(
    <StrictMode>
      <ServicesProvider locator={locator}>
        <NavigationProvider navigation={{ navigate, params$: of({}), queryParams$: of(query) }}>
          <SsoLoginFailedPage />
        </NavigationProvider>
      </ServicesProvider>
    </StrictMode>,
  );
}

describe("unit 19 sso-login-failed route", () => {
  beforeEach(() => jest.clearAllMocks());

  it("renders the staged-user invite variant with the organization placeholder", async () => {
    renderPage({
      kind: SsoLoginFailedErrorKind.StagedOrgUserDirectInviteSent,
      organizationName: "Acme",
    });

    expect(await screen.findByText("ssoStagedOrgUserDirectInviteEmailSent:Acme")).toBeTruthy();
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledTimes(1);
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageTitle: { key: "inviteSentToEmail" },
      pageIcon: EmailCodeSentIcon,
    });
    expect(navigate).not.toHaveBeenCalled();
  });

  it("uses an empty organization name when the placeholder is missing", async () => {
    renderPage({ kind: SsoLoginFailedErrorKind.StagedOrgUserDirectInviteSent });

    await waitFor(() =>
      expect(i18n.t).toHaveBeenCalledWith(
        "ssoStagedOrgUserDirectInviteEmailSent",
        "",
        undefined,
        undefined,
      ),
    );
  });

  it("renders the no-seats variant and its return link", async () => {
    renderPage({ kind: SsoLoginFailedErrorKind.NoSeatsAvailable });

    const body = await screen.findByText("ssoNoSeatsAvailableMessage");
    expect(body.tagName).toBe("P");
    expect(body.className).toContain("tw-text-center");
    expect(layout.setAnonLayoutWrapperData).toHaveBeenCalledWith({
      pageTitle: { key: "cannotAcceptInvitation" },
      pageIcon: ExpiredIcon,
    });

    const link = screen.getByTestId("sso-login-failed-return-button");
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("#/login");
    expect(link.textContent).toContain("returnToLogin");
    fireEvent.click(link);
    expect(navigate).toHaveBeenCalledWith("/login");
  });

  it.each([{}, { kind: "unknown-kind" }])("redirects unknown kinds %p to login", async (query) => {
    renderPage(query);

    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/login"]));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(layout.setAnonLayoutWrapperData).not.toHaveBeenCalled();
  });
});
