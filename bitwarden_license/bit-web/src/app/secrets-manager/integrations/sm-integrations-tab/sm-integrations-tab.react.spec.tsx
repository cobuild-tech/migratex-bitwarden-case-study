import { screen, within } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { OrganizationIntegrationService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { IntegrationType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ThemeType } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { secretsManagerIntegrations } from "../integrations-data";
import { SecretsIntegrationsState } from "../secrets-integrations.state";

import { SmIntegrationsTabPage } from "./sm-integrations-tab.react";

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

function setup(integrationType: IntegrationType) {
  const state = new SecretsIntegrationsState();
  state.setIntegrations(secretsManagerIntegrations);
  return renderWithServices(
    <SmIntegrationsTabPage
      integrationType={integrationType}
      descriptionKey={
        integrationType === IntegrationType.Integration ? "integrationsDesc" : "sdksDesc"
      }
      tooltipKey={
        integrationType === IntegrationType.Integration ? "smIntegrationTooltip" : "smSdkTooltip"
      }
      ariaKey={
        integrationType === IntegrationType.Integration
          ? "smIntegrationCardAriaLabel"
          : "smSdkAriaLabel"
      }
    />,
    [
      [IntegrationStateService, state],
      [OrganizationIntegrationService, {}],
      [ThemeStateService, { selectedTheme$: new BehaviorSubject(ThemeType.Light) }],
      [DialogService, { open: jest.fn() }],
      [ToastService, { showToast: jest.fn() }],
      [I18nService, { t: (key: string, value?: string) => `${key}${value ? `:${value}` : ""}` }],
    ],
    {},
    { organizationId: "org-1" },
  );
}

describe("SmIntegrationsTabPage", () => {
  describe("Integrations tab", () => {
    it("renders only Integration-type entries", () => {
      setup(IntegrationType.Integration);

      expect(screen.getByText("GitHub Actions")).toBeTruthy();
      expect(screen.queryByText("Rust")).toBeNull();
    });

    it("uses the configured tooltip and aria label keys", () => {
      setup(IntegrationType.Integration);

      const card = screen.getByRole("listitem", {
        name: "smIntegrationCardAriaLabel:GitHub Actions",
      });
      expect(card.getAttribute("title")).toBe("smIntegrationTooltip:GitHub Actions");
      expect(within(card).getByText("GitHub Actions")).toBeTruthy();
    });
  });

  describe("SDKs tab", () => {
    it("renders only SDK-type entries", () => {
      setup(IntegrationType.SDK);

      expect(screen.getByText("Rust")).toBeTruthy();
      expect(screen.queryByText("GitHub Actions")).toBeNull();
    });

    it("uses the configured tooltip and aria label keys", () => {
      setup(IntegrationType.SDK);

      const card = screen.getByRole("listitem", { name: "smSdkAriaLabel:Rust" });
      expect(card.getAttribute("title")).toBe("smSdkTooltip:Rust");
      expect(within(card).getByText("Rust")).toBeTruthy();
    });
  });
});
