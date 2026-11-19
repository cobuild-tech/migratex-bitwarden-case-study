import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { BehaviorSubject, of } from "rxjs";

import { Integration } from "@bitwarden/bit-common/dirt/organization-integrations/models/integration";
import { OrganizationIntegrationType } from "@bitwarden/bit-common/dirt/organization-integrations/models/organization-integration-type";
import { OrganizationIntegrationService } from "@bitwarden/bit-common/dirt/organization-integrations/services/organization-integration-service";
import { IntegrationStateService } from "@bitwarden/bit-common/dirt/organization-integrations/shared/integration-state.service";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { IntegrationType } from "@bitwarden/common/enums";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ThemeType } from "@bitwarden/common/platform/enums";
import { ThemeStateService } from "@bitwarden/common/platform/theming/theme-state.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices, t } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import {
  ConnectDatadogDialog,
  ConnectHecDialog,
  ConnectViaHecTokenDialog,
} from "./integration-dialog/connect-dialog/connect-dialogs.react";
import {
  DeviceManagementPage,
  IntegrationCard,
  IntegrationGrid,
  SingleSignOnPage,
  UserProvisioningPage,
} from "./integrations.react";
import { OrganizationIntegrationsState } from "./organization-integrations.state";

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

const ORG_ID = "org-1";

function integration(overrides: Partial<Integration> = {}): Integration {
  return {
    name: "Integration 1",
    image: "light.png",
    linkURL: "https://example.com/1",
    type: IntegrationType.Integration,
    ...overrides,
  };
}

function connectedSettings(id = "int-1", configId = "cfg-1") {
  return {
    id,
    configuration: "{}",
    integrationConfiguration: [{ id: configId }],
  } as unknown as Integration["organizationIntegration"];
}

function setup({
  items = [] as Integration[],
  organization = { id: ORG_ID } as Partial<Organization>,
  theme = ThemeType.Light as string,
  dialogResult = undefined as unknown,
} = {}) {
  const state = new OrganizationIntegrationsState();
  state.setOrganization(organization as Organization);
  state.setIntegrations(items);
  const open = jest.fn(() => ({ closed: of(dialogResult) }));
  const toast = { showToast: jest.fn() };
  const service = {
    save: jest.fn(),
    update: jest.fn(),
    delete: jest.fn(),
  };
  const i18n = { t };
  const themes = { selectedTheme$: new BehaviorSubject(theme) };
  const render = (ui: React.ReactElement): ReturnType<typeof renderWithServices> => {
    const result = mount(ui);
    return {
      ...result,
      rerender: (next: React.ReactElement) => {
        result.unmount();
        const remounted = render(next);
        result.container = remounted.container;
      },
    } as ReturnType<typeof renderWithServices>;
  };
  const mount = (ui: React.ReactElement) =>
    renderWithServices(
      ui,
      [
        [IntegrationStateService, state],
        [OrganizationIntegrationService, service],
        [DialogService, { open }],
        [ToastService, toast],
        [I18nService, i18n],
        [ThemeStateService, themes],
      ],
      {},
      { organizationId: ORG_ID },
    );
  return { state, open, toast, service, themes, render };
}

describe("IntegrationGrid", () => {
  const items = [
    integration(),
    integration({ name: "SDK 2", image: "sdk.png", type: IntegrationType.SDK }),
  ];

  it("lists every integration with tooltip and aria label", () => {
    const { render } = setup({ items });
    render(<IntegrationGrid integrations={items} />);

    const listItems = screen.getAllByRole("listitem");
    expect(listItems).toHaveLength(2);
    expect(listItems[0].getAttribute("title")).toBe("integrationCardTooltip:Integration 1");
    expect(listItems[0].getAttribute("aria-label")).toBe("integrationCardAriaLabel:Integration 1");
    expect(within(listItems[1]).getByText("SDK 2")).toBeTruthy();
    expect(listItems[1].querySelector("img")?.getAttribute("src")).toBe("sdk.png");
    expect(listItems[1].querySelector("a")?.getAttribute("href")).toBe("https://example.com/1");
  });
});

describe("IntegrationCard", () => {
  it("shows the dark image only when a dark image exists and the theme is dark", () => {
    const { render, themes } = setup({ theme: ThemeType.Dark });
    const { container, rerender } = render(
      <IntegrationCard integration={integration({ imageDarkMode: "dark.png" })} />,
    );
    expect(container.querySelector("img")?.getAttribute("src")).toBe("dark.png");

    void rerender;
    themes.selectedTheme$.next(ThemeType.Light);
    return waitFor(() =>
      expect(container.querySelector("img")?.getAttribute("src")).toBe("light.png"),
    );
  });

  it("keeps the light image without a dark variant", () => {
    const { render } = setup({ theme: ThemeType.Dark });
    const { container } = render(<IntegrationCard integration={integration()} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe("light.png");
  });

  it("shows the new badge only for a future valid date", () => {
    const { render } = setup();
    const { rerender } = render(
      <IntegrationCard integration={integration({ newBadgeExpiration: "2999-01-01" })} />,
    );
    expect(screen.queryByText("new")).toBeTruthy();
    rerender(<IntegrationCard integration={integration({ newBadgeExpiration: "2000-01-01" })} />);
    expect(screen.queryByText("new")).toBeNull();
    rerender(<IntegrationCard integration={integration({ newBadgeExpiration: "invalid" })} />);
    expect(screen.queryByText("new")).toBeNull();
  });

  it("shows off/connected badge and connect/update label only when setup is possible", () => {
    const { render } = setup();
    const { rerender } = render(<IntegrationCard integration={integration()} />);
    expect(screen.queryByText("off")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(<IntegrationCard integration={integration({ canSetupConnection: true })} />);
    expect(screen.getByText("off")).toBeTruthy();
    expect(screen.getByText("connectIntegrationButtonDesc:Integration 1")).toBeTruthy();

    rerender(
      <IntegrationCard
        integration={integration({
          canSetupConnection: true,
          organizationIntegration: connectedSettings(),
        })}
      />,
    );
    expect(screen.getByText("connected")).toBeTruthy();
    expect(screen.getByText("updateIntegrationButtonDesc:Integration 1")).toBeTruthy();
  });

  it("does nothing when the integration type is null", () => {
    const item = integration({ canSetupConnection: true, integrationType: null });
    const { render, open } = setup({ items: [item] });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    expect(open).not.toHaveBeenCalled();
  });

  it("rejects a second configured integration of the same type", async () => {
    const item = integration({
      name: "Splunk",
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Hec,
    });
    const other = integration({
      name: "Huntress",
      integrationType: OrganizationIntegrationType.Hec,
      organizationIntegration: connectedSettings(),
    });
    const { render, open, toast } = setup({ items: [item, other] });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "",
        message: "onlyOneIntegrationOfTypeAllowed:Hec:Huntress",
      }),
    );
    expect(open).not.toHaveBeenCalled();
  });

  it("rejects setup when the state organization differs from the route", async () => {
    const item = integration({
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const { render, open, toast } = setup({ items: [item], organization: { id: "other" } });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(toast.showToast).toHaveBeenCalled());
    expect(open).not.toHaveBeenCalled();
  });

  it("opens the matching dialog per integration", async () => {
    const cases: [Partial<Integration>, unknown][] = [
      [{ integrationType: OrganizationIntegrationType.Datadog }, ConnectDatadogDialog],
      [
        { name: "Splunk", integrationType: OrganizationIntegrationType.Hec },
        ConnectViaHecTokenDialog,
      ],
      [{ name: "CrowdStrike", integrationType: OrganizationIntegrationType.Hec }, ConnectHecDialog],
    ];
    for (const [overrides, dialog] of cases) {
      const item = integration({ canSetupConnection: true, ...overrides });
      const { render, open } = setup({ items: [item] });
      const { unmount } = render(<IntegrationCard integration={item} />);
      fireEvent.click(screen.getByRole("button"));
      await waitFor(() => expect(open).toHaveBeenCalledWith(dialog, { data: { settings: item } }));
      unmount();
    }
  });

  it("saves a new Datadog integration and updates state", async () => {
    const item = integration({
      name: "Datadog",
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const { render, service, state, toast } = setup({
      items: [item],
      dialogResult: { url: "https://dd", apiKey: "key", success: "edit" },
    });
    const saved = connectedSettings();
    service.save.mockResolvedValue({
      success: true,
      mustBeOwner: false,
      organizationIntegrationResult: saved,
    });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));

    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "integrationConnectedSuccessfully:Datadog",
      }),
    );
    expect(service.save).toHaveBeenCalledWith(
      ORG_ID,
      OrganizationIntegrationType.Datadog,
      expect.anything(),
      expect.anything(),
    );
    expect(state.integrations()[0].organizationIntegration).toBe(saved);
  });

  it("updates an existing HEC integration using the stored ids", async () => {
    const item = integration({
      name: "CrowdStrike",
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Hec,
      organizationIntegration: connectedSettings("int-9", "cfg-9"),
    });
    const { render, service } = setup({
      items: [item],
      dialogResult: { url: "https://hec", bearerToken: "b", index: "i", success: "edit" },
    });
    service.update.mockResolvedValue({ success: true, mustBeOwner: false });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(service.update).toHaveBeenCalledWith(
        ORG_ID,
        "int-9",
        OrganizationIntegrationType.Hec,
        "cfg-9",
        expect.anything(),
        expect.anything(),
      ),
    );
  });

  it.each([
    [{ mustBeOwner: true, success: false }, "mustBeOrgOwnerToPerformAction"],
    [
      { mustBeOwner: false, success: false, anotherIntegrationWithSameTypeExists: true },
      "anotherIntegrationWithSameTypeExists:Datadog",
    ],
    [{ mustBeOwner: false, success: false }, "failedToSaveIntegration"],
  ])("shows the save error toast for %j", async (response, message) => {
    const item = integration({
      name: "Datadog",
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const { render, service, toast } = setup({
      items: [item],
      dialogResult: { url: "u", apiKey: "k", success: "edit" },
    });
    service.save.mockResolvedValue(response);
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({ variant: "error", title: "", message }),
    );
  });

  it("shows failedToSaveIntegration when save throws", async () => {
    const item = integration({
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const { render, service, toast } = setup({
      items: [item],
      dialogResult: { url: "u", apiKey: "k", success: "edit" },
    });
    service.save.mockRejectedValue(new Error("boom"));
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "",
        message: "failedToSaveIntegration",
      }),
    );
  });

  it("deletes and clears state; reports a missing id as a delete failure", async () => {
    const item = integration({
      name: "Datadog",
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
      organizationIntegration: connectedSettings(),
    });
    const { render, service, state, toast } = setup({
      items: [item],
      dialogResult: { success: "delete" },
    });
    service.delete.mockResolvedValue({ success: true, mustBeOwner: false });
    const { unmount } = render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "success",
      }),
    );
    expect(service.delete).toHaveBeenCalledWith(ORG_ID, "int-1", "cfg-1");
    expect(state.integrations()[0].organizationIntegration).toBeUndefined();
    unmount();

    const missing = integration({
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const second = setup({ items: [missing], dialogResult: { success: "delete" } });
    second.render(<IntegrationCard integration={missing} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() =>
      expect(second.toast.showToast).toHaveBeenCalledWith({
        variant: "error",
        title: "",
        message: "failedToDeleteIntegration",
      }),
    );
  });

  it("ignores a cancelled dialog", async () => {
    const item = integration({
      canSetupConnection: true,
      integrationType: OrganizationIntegrationType.Datadog,
    });
    const { render, service, toast, open } = setup({ items: [item] });
    render(<IntegrationCard integration={item} />);
    fireEvent.click(screen.getByRole("button"));
    await waitFor(() => expect(open).toHaveBeenCalled());
    expect(service.save).not.toHaveBeenCalled();
    expect(toast.showToast).not.toHaveBeenCalled();
  });
});

describe("integration tab pages", () => {
  const items = [
    integration({ name: "sso", type: IntegrationType.SSO }),
    integration({ name: "scim", type: IntegrationType.SCIM }),
    integration({ name: "bwdc", type: IntegrationType.BWDC }),
    integration({ name: "device", type: IntegrationType.DEVICE }),
  ];

  it("filters the single sign-on page and links relative to the route", () => {
    const { render } = setup({ items });
    const { navigate } = render(<SingleSignOnPage />);
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "singleSignOn" }));
    expect(navigate).toHaveBeenCalledWith("../settings/sso", { relative: true });
  });

  it("shows user-provisioning sections per organization capability", () => {
    const { render } = setup({
      items,
      organization: { id: ORG_ID, useScim: false, useDirectory: true },
    });
    render(<UserProvisioningPage />);
    expect(screen.queryByText("scimIntegration")).toBeNull();
    expect(screen.getByText("bwdcDesc")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("filters device management integrations", () => {
    const { render } = setup({ items });
    render(<DeviceManagementPage />);
    expect(screen.getByText("deviceManagementDesc")).toBeTruthy();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });
});
