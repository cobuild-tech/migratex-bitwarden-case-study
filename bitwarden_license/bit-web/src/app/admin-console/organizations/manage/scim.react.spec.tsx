import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationConnectionType } from "@bitwarden/common/admin-console/enums";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ScimBannerService } from "./scim-banner.service";
import { ScimPage } from "./scim.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <header>{title}</header>,
}));

const enabledConnection = {
  id: "connection-id",
  config: { enabled: true, inviteUsersAfterProvisioning: true },
};

function setup({
  connection = enabledConnection,
  dialogResults = [],
  seen = false,
}: {
  connection?: unknown;
  dialogResults?: Array<{ apiKey: string } | undefined>;
  seen?: boolean;
} = {}) {
  const api = {
    getOrganizationConnection: jest.fn().mockResolvedValue(connection),
    createOrganizationConnection: jest.fn().mockResolvedValue(enabledConnection),
    updateOrganizationConnection: jest.fn().mockImplementation((request) =>
      Promise.resolve({
        id: "connection-id",
        config: {
          enabled: request.config.enabled,
          inviteUsersAfterProvisioning: request.config.inviteUsersAfterProvisioning,
        },
      }),
    ),
  };
  const platform = { copyToClipboard: jest.fn() };
  const toast = { showToast: jest.fn() };
  const markBannerSeen = jest.fn().mockResolvedValue(undefined);
  let dialogIndex = 0;
  const dialogs = {
    open: jest.fn(() => ({ closed: of(dialogResults[dialogIndex++]) })),
  };
  renderWithServices(
    createElement(ScimPage),
    [
      [ApiService, api],
      [PlatformUtilsService, platform],
      [EnvironmentService, { environment$: of({ getScimUrl: () => "https://scim.example.com" }) }],
      [DialogService, dialogs],
      [ToastService, toast],
      [ScimBannerService, { bannerSeen$: () => of(seen), markBannerSeen }],
    ],
    {},
    { organizationId: "org-id-123" },
  );
  return { api, platform, toast, dialogs, markBannerSeen };
}

async function loadedSwitches() {
  await screen.findByText("scimDescriptionV2");
  return Array.from(document.querySelectorAll<HTMLInputElement>('input[role="switch"]'));
}

describe("ScimPage", () => {
  it("loads an enabled connection with a masked key and existing invite setting", async () => {
    const { api, dialogs, markBannerSeen } = setup();
    const switches = await loadedSwitches();

    expect(api.getOrganizationConnection).toHaveBeenCalledWith(
      "org-id-123",
      OrganizationConnectionType.Scim,
      expect.any(Function),
    );
    expect((switches[0] as HTMLInputElement).checked).toBe(true);
    expect((switches[1] as HTMLInputElement).checked).toBe(true);
    expect(screen.getByDisplayValue("https://scim.example.com/org-id-123")).toBeTruthy();
    expect(screen.getByDisplayValue("••••••••••••••••").getAttribute("type")).toBe("password");
    expect(markBannerSeen).toHaveBeenCalledWith("org-id-123");
    expect(dialogs.open).not.toHaveBeenCalled();
  });

  it("updates the connection for both switches with the current values", async () => {
    const { api, toast } = setup();
    let switches = await loadedSwitches();

    fireEvent.click(switches[1]);
    await waitFor(() => expect(api.updateOrganizationConnection).toHaveBeenCalledTimes(1));
    expect(api.updateOrganizationConnection.mock.calls[0][0].config).toEqual(
      expect.objectContaining({ enabled: true, inviteUsersAfterProvisioning: false }),
    );

    switches = Array.from(document.querySelectorAll<HTMLInputElement>('input[role="switch"]'));
    fireEvent.click(switches[0]);
    await waitFor(() => expect(api.updateOrganizationConnection).toHaveBeenCalledTimes(2));
    expect(api.updateOrganizationConnection.mock.calls[1][0].config).toEqual(
      expect.objectContaining({ enabled: false, inviteUsersAfterProvisioning: false }),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "scimSettingsSaved",
    });
  });

  it("creates a new staged connection and records the provisioning banner", async () => {
    const newConnection = { id: null, config: null };
    const { api, markBannerSeen } = setup({ connection: newConnection });
    const [enabledSwitch] = await loadedSwitches();
    expect(screen.getByText("scimProvisioningBannerInfo")).toBeTruthy();

    fireEvent.click(enabledSwitch);

    await waitFor(() => expect(api.createOrganizationConnection).toHaveBeenCalledTimes(1));
    expect(api.createOrganizationConnection.mock.calls[0][0].config).toEqual(
      expect.objectContaining({ enabled: true, inviteUsersAfterProvisioning: false }),
    );
    expect(markBannerSeen).toHaveBeenCalledWith("org-id-123");
  });

  it("reveals, hides and then copies the cached API key without a second dialog", async () => {
    const { dialogs, platform, toast } = setup({ dialogResults: [{ apiKey: "revealed-key" }] });
    await loadedSwitches();

    fireEvent.click(screen.getByLabelText("toggleVisibility"));
    expect((await screen.findByDisplayValue("revealed-key")).getAttribute("type")).toBe("text");
    fireEvent.click(screen.getByLabelText("toggleVisibility"));
    expect(screen.getByDisplayValue("••••••••••••••••").getAttribute("type")).toBe("password");
    fireEvent.click(screen.getByLabelText("copyScimKey"));

    await waitFor(() => expect(platform.copyToClipboard).toHaveBeenCalledWith("revealed-key"));
    expect(dialogs.open).toHaveBeenCalledTimes(1);
    expect(toast.showToast).toHaveBeenCalledWith({
      message: "valueCopied:scimApiKey",
      variant: "success",
    });
  });

  it("rotates the key, copies the URL, and ignores dismissed key dialogs", async () => {
    const { dialogs, platform, toast } = setup({
      dialogResults: [undefined, { apiKey: "rotated-key" }],
    });
    await loadedSwitches();

    fireEvent.click(screen.getByLabelText("copyScimKey"));
    await waitFor(() => expect(dialogs.open).toHaveBeenCalledTimes(1));
    expect(platform.copyToClipboard).not.toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText("rotateScimKey"));
    expect(await screen.findByDisplayValue("rotated-key")).toBeTruthy();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "scimApiKeyRotated",
    });

    fireEvent.click(screen.getByLabelText("copyScimUrl"));
    await waitFor(() =>
      expect(platform.copyToClipboard).toHaveBeenCalledWith("https://scim.example.com/org-id-123"),
    );
  });
});
