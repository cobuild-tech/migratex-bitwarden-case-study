import { fireEvent, screen, waitFor } from "@testing-library/react";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { OrgKey } from "@bitwarden/common/types/key";
import { EncryptService } from "@bitwarden/legacy-crypto";
import { ServiceLocator, ServiceToken } from "@bitwarden/react-core";

import { t } from "../../../billing/billing-test-utils";
import { loaded, renderDrawer } from "../policy-edit-drawer.test-utils";

import { organizationDataOwnershipPolicyEditor as editor } from "./organization-data-ownership";

const encryptString = jest.fn().mockResolvedValue({ encryptedString: "2.enc|name" });

function isDisabled(element: HTMLElement) {
  return (element as HTMLInputElement).disabled || element.getAttribute("aria-disabled") === "true";
}

function response(enabled: boolean, data: object | null = null) {
  return new PolicyStatusResponse({ Enabled: enabled, Data: data });
}

function render({
  enabled = false,
  data = null as object | null,
  organization = { id: "org-1", useMyItems: true } as object,
  getPolicy = undefined as jest.Mock | undefined,
} = {}) {
  return renderDrawer({
    editor,
    organization,
    getPolicy,
    response: { enabled, canToggleState: true, data },
    extra: [[EncryptService, { encryptString }]],
  });
}

const transfer = () => screen.queryByLabelText("promptUsersToMoveItemsV2");

describe("organization data ownership: loading", () => {
  it.each([
    ["the saved data is null", null],
    ["the saved attribute is null", { enableIndividualItemsTransfer: null }],
  ])("defaults the transfer prompt to false when %s", (_, data) => {
    expect(editor.defaultValues(response(true, data)).data).toEqual({
      enableIndividualItemsTransfer: false,
    });
  });

  it("enables the transfer prompt for a saved enabled policy when the organization uses My Items", async () => {
    render({ enabled: true, data: { enableIndividualItemsTransfer: true } });
    await loaded();
    const checkbox = transfer() as HTMLInputElement;
    expect(isDisabled(checkbox)).toBe(false);
    expect(checkbox.checked).toBe(true);
  });

  it.each([
    ["does not use My Items", { id: "org-1", useMyItems: false }],
    ["has no My Items setting", { id: "org-1" }],
  ])(
    "leaves out the transfer prompt for a saved enabled policy when the organization %s",
    async (_, organization) => {
      render({ enabled: true, organization });
      await loaded();
      expect(transfer()).toBeNull();
    },
  );

  it("uses the drawer's organization when the policy has never been saved (404)", async () => {
    render({ getPolicy: jest.fn().mockRejectedValue({ statusCode: 404 }) });
    await loaded();
    const checkbox = transfer()!;
    expect(isDisabled(checkbox)).toBe(true);
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(isDisabled(checkbox)).toBe(false));
  });

  it("clears and disables the transfer prompt when the policy is turned off", async () => {
    render({ enabled: true, data: { enableIndividualItemsTransfer: true } });
    await loaded();
    const checkbox = transfer() as HTMLInputElement;
    fireEvent.click(screen.getByLabelText("enablePolicy"));
    await waitFor(() => expect(isDisabled(checkbox)).toBe(true));
    expect(checkbox.checked).toBe(false);
  });
});

describe("organization data ownership: request data", () => {
  const services: ServiceLocator = {
    get: <T,>(token: ServiceToken<T>) => {
      if (token !== EncryptService) {
        throw new Error("Unexpected service");
      }
      return { encryptString } as unknown as T;
    },
    getOptional: (): null => null,
  };

  async function buildRequest(useMyItems: boolean) {
    const values = editor.defaultValues(response(true, { enableIndividualItemsTransfer: true }));
    const request = await editor.buildRequest?.(values, {
      t,
      organization: { useMyItems } as Organization,
      services,
      orgKey: {} as OrgKey,
    });
    return request?.policy.data;
  }

  it("sends false without My Items, even if the saved value is true", async () => {
    expect(await buildRequest(false)).toEqual({ enableIndividualItemsTransfer: false });
  });

  it("sends true with My Items when the value is true", async () => {
    expect(await buildRequest(true)).toEqual({ enableIndividualItemsTransfer: true });
  });
});
