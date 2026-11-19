import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { ReactElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { SsoLoginServiceAbstraction } from "@bitwarden/common/auth/abstractions/sso-login.service.abstraction";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { SyncService } from "@bitwarden/common/platform/sync";
import { mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  DialogService as AngularDialogService,
  ToastService as AngularToastService,
} from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import {
  FolderFilter,
  VAULT_BASE_ROUTE,
  VaultFilter as VaultFilterModel,
  VaultFilterServiceAbstraction,
  VaultFilterType,
} from "@bitwarden/vault";

import { OrganizationUserResetPasswordService } from "../../../admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { LinkSsoService } from "../../../auth/core/services";

import { OrganizationOptions } from "./organization-options";
import { VaultFilter } from "./vault-filter";

const USER_ID = "user-1" as UserId;

function tree<T extends VaultFilterType>(head: Partial<T>, children: Partial<T>[] = []) {
  const root = new TreeNode<T>(head as T, null);
  children.forEach((c) => root.children.push(new TreeNode<T>(c as T, root, c.name)));
  return root;
}

function setup(overrides: { archived?: boolean; premium?: boolean; orgTree?: unknown } = {}) {
  const collapsed$ = new BehaviorSubject(new Set<string>());
  const vaultFilterService = mock<VaultFilterServiceAbstraction>();
  vaultFilterService.collapsedFilterNodes$ = collapsed$;
  vaultFilterService.setCollapsedFilterNodes.mockImplementation(async (nodes) =>
    collapsed$.next(nodes),
  );
  vaultFilterService.buildTypeTree.mockImplementation((head, list) => of(tree(head, list)));
  vaultFilterService.cipherTypeFilters$ = of([
    { id: "login", name: "typeLogin", type: CipherType.Login, icon: "bwi-globe" },
    { id: "card", name: "typeCard", type: CipherType.Card, icon: "bwi-credit-card" },
  ]);
  vaultFilterService.folderTree$ = of(
    tree<FolderFilter>({ id: "AllFolders", name: "folders" }, [
      { id: "f1", name: "Work", icon: "bwi-folder" },
    ]),
  );
  vaultFilterService.collectionTree$ = of(tree({ id: "AllCollections", name: "collections" }));
  vaultFilterService.organizationTree$ = (overrides.orgTree ??
    of(tree({ id: "AllVaults", name: "allVaults" }))) as never;

  const policyService = mock<PolicyService>();
  policyService.policyAppliesToUser$.mockReturnValue(of(false));
  policyService.policies$.mockReturnValue(of([]));
  const cipherService = mock<CipherService>();
  cipherService.cipherListViewsWithPartials$.mockReturnValue(of([]));
  const archive = mock<CipherArchiveService>();
  archive.archivedCiphers$.mockReturnValue(of(overrides.archived ? [{}] : []) as never);
  archive.userHasPremium$.mockReturnValue(of(overrides.premium ?? false));
  const prompt = mock<PremiumUpgradePromptService>();
  const config = mock<ConfigService>();
  config.getFeatureFlag$.mockReturnValue(of(false) as never);
  const billing = mock<BillingAccountProfileStateService>();
  billing.hasPremiumFromAnySource$.mockReturnValue(of(overrides.premium ?? false));
  const organizationService = mock<OrganizationService>();
  organizationService.organizations$.mockReturnValue(of([]));
  const decryption = mock<UserDecryptionOptionsServiceAbstraction>();
  decryption.userDecryptionOptionsById$.mockReturnValue(of({ hasMasterPassword: true } as never));
  const dialogs = mock<DialogService>();
  const organizationApi = mock<OrganizationApiServiceAbstraction>();
  const toast = mock<ToastService>();

  const map = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (k: string, ...args: unknown[]) => {
          const a = args.filter((v) => v !== undefined);
          return a.length ? `${k}:${a.join(",")}` : k;
        },
      },
    ],
    [AccountService, mockAccountServiceWith(USER_ID)],
    [VaultFilterServiceAbstraction, vaultFilterService],
    [PolicyService, policyService],
    [RestrictedItemTypesService, { restricted$: of([]) }],
    [CipherService, cipherService],
    [CipherArchiveService, archive],
    [PremiumUpgradePromptService, prompt],
    [ConfigService, config],
    [BillingAccountProfileStateService, billing],
    [OrganizationService, organizationService],
    [UserDecryptionOptionsServiceAbstraction, decryption],
    [DialogService, dialogs],
    [ToastService, toast],
    [OrganizationApiServiceAbstraction, organizationApi],
    [VAULT_BASE_ROUTE, "vault"],
  ]);
  for (const token of [
    AngularDialogService,
    AngularToastService,
    ApiService,
    SyncService,
    LogService,
    ValidationService,
    OrganizationUserApiService,
    OrganizationUserResetPasswordService,
    UserVerificationService,
    KeyService,
    LinkSsoService,
    SsoLoginServiceAbstraction,
  ]) {
    map.set(token, mock());
  }
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!map.has(token)) {
        throw new Error(`Missing service: ${(token as { name?: string }).name}`);
      }
      return map.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) => (map.get(token) as T) ?? null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  const isActive$ = jest.fn(() => of(false));
  const renderIt = (el: ReactElement) =>
    render(
      <ServicesProvider locator={locator}>
        <NavigationProvider
          navigation={{ navigate, params$: of({}), queryParams$: of({}), isActive$ }}
        >
          {el}
        </NavigationProvider>
      </ServicesProvider>,
    );
  return {
    renderIt,
    navigate,
    isActive$,
    prompt,
    dialogs,
    toast,
    organizationApi,
    vaultFilterService,
    collapsed$,
  };
}

function byLabel(label: string): HTMLElement {
  const el = document.querySelector(`[aria-label="${label}"]`);
  if (!el) {
    throw new Error(`No element labelled ${label}`);
  }
  return el as HTMLElement;
}

describe("VaultFilter", () => {
  it("renders the sections and selects All items once loaded", async () => {
    const ctx = setup();
    const filter = new VaultFilterModel();
    ctx.renderIt(
      <VaultFilter
        activeFilter={filter}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );

    await screen.findByTestId("filters-body");
    expect(screen.getByText("typeLogin", { exact: false })).toBeTruthy();
    expect(screen.getByText("Work", { exact: false })).toBeTruthy();
    expect(document.querySelector("input")?.getAttribute("placeholder")).toBe("searchVault");
    await waitFor(() => expect(filter.selectedCipherTypeNode?.node.id).toBe("AllItems"));
  });

  it("applies a type filter and resets the others", async () => {
    const ctx = setup();
    const filter = new VaultFilterModel();
    ctx.renderIt(
      <VaultFilter
        activeFilter={filter}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );
    await screen.findByTestId("filters-body");
    filter.selectedFolderNode = new TreeNode<FolderFilter>({ id: "f1" } as FolderFilter, null);

    fireEvent.click(byLabel("filter: typeCard"));

    await waitFor(() => expect(filter.selectedCipherTypeNode?.node.id).toBe("card"));
    expect(filter.selectedFolderNode).toBeFalsy();
  });

  it("selects and edits folders", async () => {
    const ctx = setup();
    const filter = new VaultFilterModel();
    const onEditFolder = jest.fn();
    ctx.renderIt(
      <VaultFilter
        activeFilter={filter}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={onEditFolder}
      />,
    );
    await screen.findByTestId("filters-body");

    fireEvent.click(byLabel("filter: Work"));
    await waitFor(() => expect(filter.folderId).toBe("f1"));

    fireEvent.click(byLabel("editWithName:folder,Work"));
    expect(onEditFolder).toHaveBeenCalledWith(expect.objectContaining({ id: "f1" }));
  });

  it("collapses a section through the filter service", async () => {
    const ctx = setup();
    ctx.renderIt(
      <VaultFilter
        activeFilter={new VaultFilterModel()}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );
    await screen.findByTestId("filters-body");

    fireEvent.click(byLabel("toggleCollapse: folders"));

    await waitFor(() => expect(screen.queryByText("Work", { exact: false })).toBeNull());
    expect(ctx.vaultFilterService.setCollapsedFilterNodes).toHaveBeenCalledWith(
      new Set(["AllFolders"]),
      USER_ID,
    );
  });

  it("prompts for premium instead of opening the archive for a non-premium user", async () => {
    const ctx = setup();
    const filter = new VaultFilterModel();
    ctx.renderIt(
      <VaultFilter
        activeFilter={filter}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );
    await screen.findByTestId("filters-body");
    await waitFor(() => expect(filter.selectedCipherTypeNode).toBeTruthy());

    fireEvent.click(byLabel("filter: archiveNoun"));

    await waitFor(() => expect(ctx.prompt.promptForPremium).toHaveBeenCalled());
    expect(filter.selectedCipherTypeNode?.node.id).toBe("AllItems");
  });

  it("opens the archive when the user has archived items", async () => {
    const ctx = setup({ archived: true });
    const filter = new VaultFilterModel();
    ctx.renderIt(
      <VaultFilter
        activeFilter={filter}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );
    await screen.findByTestId("filters-body");

    fireEvent.click(byLabel("filter: archiveNoun"));

    await waitFor(() => expect(filter.selectedCipherTypeNode?.node.id).toBe("archive"));
    expect(ctx.prompt.promptForPremium).not.toHaveBeenCalled();
  });

  it("emits search text changes", async () => {
    const ctx = setup();
    const onSearch = jest.fn();
    ctx.renderIt(
      <VaultFilter
        activeFilter={new VaultFilterModel()}
        searchText=""
        onSearchTextChange={onSearch}
        onEditFolder={jest.fn()}
      />,
    );
    await screen.findByTestId("filters-body");

    fireEvent.input(document.querySelector("input")!, { target: { value: "abc" } });

    await waitFor(() => expect(onSearch).toHaveBeenLastCalledWith("abc"));
  });

  it("shows the New organization link that navigates", async () => {
    const ctx = setup();
    ctx.renderIt(
      <VaultFilter
        activeFilter={new VaultFilterModel()}
        searchText=""
        onSearchTextChange={jest.fn()}
        onEditFolder={jest.fn()}
      />,
    );
    const link = await screen.findByText("newOrganization", { exact: false });
    fireEvent.click(link);
    expect(ctx.navigate).toHaveBeenCalledWith("/create-organization");
  });
});

describe("OrganizationOptions", () => {
  function org(): Organization {
    return Object.assign(new Organization(), { id: "org-1", name: "Acme", enabled: true });
  }

  it("renders the legacy trigger for a filter node", () => {
    const ctx = setup();
    ctx.renderIt(<OrganizationOptions organization={org()} />);
    expect(byLabel("organizationOptionsMenu").id).toBe("organization-options_button_menu-org-1");
  });

  it("renders nothing once the user is no longer a member", () => {
    const ctx = setup();
    const { container } = ctx.renderIt(<OrganizationOptions organizationId={"org-1" as never} />);
    expect(container.querySelector("button")).toBeNull();
  });

  it("leaves once confirmed and moves to All items when viewing that vault", async () => {
    const ctx = setup();
    ctx.isActive$.mockReturnValue(of(true));
    ctx.dialogs.openSimpleDialog.mockResolvedValue(true);
    ctx.renderIt(<OrganizationOptions organization={org()} />);

    fireEvent.click(byLabel("organizationOptionsMenu"));
    const leave = await screen.findByText("leave");
    await act(async () => {
      fireEvent.click(leave);
    });

    await waitFor(() => expect(ctx.organizationApi.leave).toHaveBeenCalledWith("org-1"));
    expect(ctx.toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "leftOrganization" }),
    );
    await waitFor(() => expect(ctx.navigate).toHaveBeenCalled());
  });

  it("does not leave when the confirmation is declined", async () => {
    const ctx = setup();
    ctx.dialogs.openSimpleDialog.mockResolvedValue(false);
    ctx.renderIt(<OrganizationOptions organization={org()} />);

    fireEvent.click(byLabel("organizationOptionsMenu"));
    await act(async () => {
      fireEvent.click(await screen.findByText("leave"));
    });

    expect(ctx.organizationApi.leave).not.toHaveBeenCalled();
  });
});
