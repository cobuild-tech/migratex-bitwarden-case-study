import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, ReactElement } from "react";
import { of } from "rxjs";

import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { VerificationType } from "@bitwarden/common/auth/enums/verification-type";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { PurgeVaultComponent } from "../../../app/vault/settings/purge-vault.component";
import { ApiKeyDialog } from "../../key-management/security-keys";
import {
  buildOrganizationContentSummary,
  DeleteOrganizationDialog,
  DeleteOrganizationDialogResult,
  OrganizationAccountPage,
} from "./organization-account-page";

jest.mock("../../auth/user-verification-form-input", () => ({
  UserVerificationFormInput: ({ onChange }: { onChange: (value: unknown) => void }) => (
    <button
      type="button"
      onClick={() => onChange({ type: VerificationType.MasterPassword, secret: "password" })}
    >
      verify
    </button>
  ),
}));
jest.mock("../../angular-component-host", () => ({ AngularComponentHost: () => null }));
jest.mock("../../../app/vault/settings/purge-vault.component", () => ({
  PurgeVaultComponent: { open: jest.fn(() => ({ closed: of(undefined) })) },
}));

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((value) => value != null && value !== "")].join(":");

function setup(
  ui: ReactElement,
  {
    selfHosted = false,
    vfo1 = false,
    hasKeys = true,
    dialogResult,
    dialogData,
    cipherItems = [],
  }: {
    selfHosted?: boolean;
    vfo1?: boolean;
    hasKeys?: boolean;
    dialogResult?: string;
    dialogData?: unknown;
    cipherItems?: unknown[];
  } = {},
) {
  const organization = {
    id: "org-1",
    name: "Acme",
    canEditSubscription: true,
    useApi: true,
  };
  const response = {
    id: "org-1",
    name: "Acme",
    billingEmail: "billing@example.com",
    hasPublicAndPrivateKeys: hasKeys,
    limitCollectionCreation: false,
    limitCollectionDeletion: true,
    limitItemDeletion: false,
    allowAdminAccessToAllCollectionItems: true,
  };
  const api = {
    get: jest.fn().mockResolvedValue(response),
    getKeys: jest.fn().mockResolvedValue({ publicKey: "AQI=" }),
    save: jest.fn().mockResolvedValue(undefined),
    updateCollectionManagement: jest.fn().mockResolvedValue(undefined),
    getOrCreateApiKey: jest.fn().mockResolvedValue({ apiKey: "key" }),
    rotateApiKey: jest.fn().mockResolvedValue({ apiKey: "rotated" }),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const dialogs = { open: jest.fn(() => ({ closed: of(dialogResult) })) };
  const angularDialogs = {};
  const toast = { showToast: jest.fn() };
  const keys = { orgKeys$: jest.fn(() => of({ "org-1": "share-key" })) };
  const legacyKeys = {
    getFingerprint: jest.fn().mockResolvedValue(["alpha", "beta"]),
    makeKeyPair: jest.fn().mockResolvedValue(["public", { encryptedString: "private" }]),
  };
  const verification = {
    buildRequest: jest.fn().mockResolvedValue({ masterPasswordHash: "hash" }),
  };
  const services = new Map<unknown, unknown>([
    [I18nService, { t, locale$: of("en-US"), translationLocale: "en-US" }],
    [AccountService, { activeAccount$: of({ id: "user-1" }) }],
    [OrganizationService, { organizations$: () => of([organization]) }],
    [OrganizationApiServiceAbstraction, api],
    [PlatformUtilsService, { isSelfHost: () => selfHosted }],
    [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
    [DialogService, dialogs],
    [AngularDialogService, angularDialogs],
    [ToastService, toast],
    [KeyService, keys],
    [LegacyCompatKeyService, legacyKeys],
    [CipherService, { getAllFromApiForOrganization: jest.fn().mockResolvedValue(cipherItems) }],
    [UserVerificationService, verification],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  const rendered = createElement(
    ServicesProvider,
    { locator },
    createElement(
      NavigationProvider,
      {
        navigation: {
          navigate,
          params$: of({ organizationId: "org-1" }),
          queryParams$: of({}),
        },
      },
      dialogData === undefined
        ? ui
        : createElement(
            DialogScope,
            { dialogRef: { close: jest.fn() } as never, data: dialogData },
            ui,
          ),
    ),
  );
  render(rendered);
  return { api, dialogs, toast, keys, legacyKeys, verification, navigate, organization, services };
}

describe("buildOrganizationContentSummary", () => {
  it("counts active items by type with singular and plural keys", () => {
    const summary = buildOrganizationContentSummary([
      { type: CipherType.Login, deletedDate: null },
      { type: CipherType.Login, deletedDate: undefined },
      { type: CipherType.SecureNote, deletedDate: null },
      { type: CipherType.Card, deletedDate: new Date() },
    ] as never);
    expect(summary.totalItemCount).toBe(3);
    expect(summary.itemCountByType).toEqual(
      expect.arrayContaining([
        { count: 2, localizationKey: "typeLoginPlural" },
        { count: 1, localizationKey: "typeSecureNote" },
      ]),
    );
  });
});

describe("OrganizationAccountPage", () => {
  it("loads the organization, fingerprint, API controls, collection settings, and danger zone", async () => {
    setup(createElement(OrganizationAccountPage));
    expect(await screen.findByDisplayValue("Acme")).toBeTruthy();
    expect(screen.getByDisplayValue("billing@example.com")).toBeTruthy();
    expect(await screen.findByText("alpha-beta")).toBeTruthy();
    expect(screen.getByText("viewApiKey")).toBeTruthy();
    expect(screen.getByText("collectionManagement")).toBeTruthy();
    expect(screen.getByText("deleteOrganization")).toBeTruthy();
  });

  it("saves organization details and backfills keys without changing crypto behavior", async () => {
    const { api, legacyKeys, toast } = setup(createElement(OrganizationAccountPage), {
      hasKeys: false,
    });
    fireEvent.change(await screen.findByDisplayValue("Acme"), { target: { value: "New name" } });
    fireEvent.click(screen.getAllByText("save")[0]);
    await waitFor(() => expect(legacyKeys.makeKeyPair).toHaveBeenCalledWith("share-key"));
    expect(api.save).toHaveBeenCalledWith(
      "org-1",
      expect.objectContaining({
        name: "New name",
        billingEmail: "billing@example.com",
        keys: expect.objectContaining({ publicKey: "public", encryptedPrivateKey: "private" }),
      }),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "organizationUpdated",
    });
  });

  it("keeps name and billing email disabled when self-hosted", async () => {
    setup(createElement(OrganizationAccountPage), { selfHosted: true });
    expect(((await screen.findByDisplayValue("Acme")) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByDisplayValue("billing@example.com") as HTMLInputElement).disabled).toBe(
      true,
    );
  });

  it("updates collection management and uses VFO1 terminology", async () => {
    const { api, toast } = setup(createElement(OrganizationAccountPage), { vfo1: true });
    expect(await screen.findByText("sharedFolderManagement")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("restrictSharedFolderCreationDescription"));
    fireEvent.click(document.getElementById("collectionManagementSubmitButton")!);
    await waitFor(() => expect(api.updateCollectionManagement).toHaveBeenCalled());
    expect(api.updateCollectionManagement.mock.calls[0][1]).toEqual(
      expect.objectContaining({ limitCollectionCreation: true }),
    );
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "updatedSharedFolderManagement",
    });
  });

  it("opens view and rotation API-key dialogs with organization endpoints", async () => {
    const { dialogs } = setup(createElement(OrganizationAccountPage));
    fireEvent.click(await screen.findByText("viewApiKey"));
    fireEvent.click(screen.getByText("rotateApiKey"));
    expect(dialogs.open).toHaveBeenNthCalledWith(
      1,
      ApiKeyDialog,
      expect.objectContaining({
        data: expect.objectContaining({ entityId: "org-1", isRotation: false }),
      }),
    );
    expect(dialogs.open).toHaveBeenNthCalledWith(
      2,
      ApiKeyDialog,
      expect.objectContaining({
        data: expect.objectContaining({ entityId: "org-1", isRotation: true }),
      }),
    );
  });

  it("navigates home after deletion and passes the organization to purge vault", async () => {
    const { dialogs, navigate } = setup(createElement(OrganizationAccountPage), {
      dialogResult: DeleteOrganizationDialogResult.Deleted,
    });
    fireEvent.click(await screen.findByText("deleteOrganization"));
    await waitFor(() => expect(navigate).toHaveBeenCalledWith("/"));
    expect(dialogs.open).toHaveBeenCalledWith(DeleteOrganizationDialog, {
      data: { organizationId: "org-1", requestType: "RegularDelete" },
    });

    fireEvent.click(screen.getByText("purgeVault"));
    await waitFor(() =>
      expect(PurgeVaultComponent.open).toHaveBeenCalledWith(expect.anything(), {
        data: { organizationId: "org-1" },
      }),
    );
  });
});

describe("DeleteOrganizationDialog", () => {
  it("summarizes content, verifies the user, deletes, toasts, and closes", async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const ui = createElement(
      DialogScope,
      {
        dialogRef: { close } as never,
        data: { organizationId: "org-1", requestType: "RegularDelete" },
      },
      createElement(DeleteOrganizationDialog),
    );
    const result = setup(ui, {
      cipherItems: [{ type: CipherType.Login, deletedDate: null }],
    });
    await screen.findByText("deletingOrganizationIsPermanentWarning:Acme");
    expect(screen.getByText("typeLogin", { exact: false })).toBeTruthy();
    fireEvent.click(await screen.findByText("verify"));
    const deleteButton = screen
      .getAllByText("deleteOrganization")
      .map((element) => element.closest("button"))
      .find((element) => element != null);
    fireEvent.click(deleteButton!);
    await waitFor(() =>
      expect(result.api.delete).toHaveBeenCalledWith("org-1", { masterPasswordHash: "hash" }),
    );
    expect(result.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: "organizationDeleted",
      message: "organizationDeletedDesc",
    });
    expect(close).toHaveBeenCalledWith(DeleteOrganizationDialogResult.Deleted);
  });

  it("shows the invalid sponsorship copy instead of the regular content warning", async () => {
    setup(createElement(DeleteOrganizationDialog), {
      dialogData: { organizationId: "org-1", requestType: "InvalidFamiliesForEnterprise" },
    });
    expect(await screen.findByText("orgCreatedSponsorshipInvalid")).toBeTruthy();
  });
});
