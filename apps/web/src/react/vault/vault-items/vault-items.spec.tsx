import { SelectionModel } from "@angular/cdk/collections";
import { act, fireEvent } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { ComponentType, createRef, useState } from "react";
import { BehaviorSubject, of } from "rxjs";

import {
  CollectionAccessSelectionView,
  CollectionAdminView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { CipherAuthorizationService } from "@bitwarden/common/vault/services/cipher-authorization.service";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { ShareItemService, ShareLinkService } from "@bitwarden/tools-share";
import { compareVaultItems, VaultCopyButtonsService, VaultItem } from "@bitwarden/vault";

import { GroupView } from "../../../app/admin-console/organizations/core";
import { VAULT_ROW_LEASE_BADGE } from "../../../app/vault/components/vault-items/vault-row-lease-badge.token";
import { renderWithServices } from "../../billing/billing-test-utils";

import { VaultItems, VaultItemsHandle, VaultItemsProps } from "./vault-items";

let hostedBadge: { component: unknown; inputs: Record<string, unknown> } | undefined;
jest.mock("../../angular-component-host", () => ({
  AngularComponentHost: (props: { component: unknown; inputs: Record<string, unknown> }) => {
    hostedBadge = props;
    return <span data-testid="lease-badge" />;
  },
}));
jest.mock("@bitwarden/vault-react", () => ({
  ...jest.requireActual("@bitwarden/vault-react"),
  VaultIcon: () => <span data-testid="icon" />,
  VaultItemCopyActions: () => <span data-testid="copy-actions" />,
  PremiumBadge: () => null,
}));

class TestLeaseBadge {}

const pamOrg = { id: "org-1", usePam: true, permissions: {} } as unknown as Organization;
const normalOrg = { id: "org-2", usePam: false, permissions: {} } as unknown as Organization;

function login(id: string, over: Partial<CipherView> = {}): CipherView {
  const cipher = new CipherView();
  cipher.id = id;
  cipher.name = `Cipher ${id}`;
  cipher.type = CipherType.Login;
  cipher.login = new LoginView();
  cipher.deletedDate = null as unknown as Date;
  cipher.archivedDate = null as unknown as Date;
  cipher.collectionIds = [];
  cipher.edit = true;
  cipher.viewPassword = true;
  Object.assign(cipher, over);
  return cipher;
}

type Setup = {
  props?: Partial<VaultItemsProps<CipherViewLike>>;
  pam?: boolean;
  badge?: boolean;
  host?: ComponentType<VaultItemsProps<CipherViewLike>>;
};

function setup({ props = {}, pam = false, badge = false, host: Table = VaultItems }: Setup = {}) {
  hostedBadge = undefined;
  const selection =
    props.selection ??
    new SelectionModel<VaultItem<CipherViewLike>>(true, [], true, compareVaultItems);
  const onEvent = jest.fn();
  const auth = {
    canCloneCipher$: jest.fn(() => of(true)),
    canDeleteCipher$: jest.fn(() => of(true)),
    canRestoreCipher$: jest.fn(() => of(true)),
  };
  const shareItem = { share: jest.fn() };
  const ref = createRef<VaultItemsHandle>();
  const services: [unknown, unknown][] = [
    [CipherAuthorizationService, auth],
    [
      RestrictedItemTypesService,
      { restricted$: of([]), isCipherRestricted: jest.fn().mockReturnValue(false) },
    ],
    [
      ConfigService,
      { getFeatureFlag$: jest.fn((flag: FeatureFlag) => of(flag === FeatureFlag.Pam && pam)) },
    ],
    [VaultCopyButtonsService, { showQuickCopyActions$: new BehaviorSubject(false) }],
    [AccountService, mock<AccountService>()],
    [CipherService, mock<CipherService>()],
    [PlatformUtilsService, mock<PlatformUtilsService>()],
    [PremiumUpgradePromptService, mock<PremiumUpgradePromptService>()],
    [ShareLinkService, { cipherCanBeShared$: () => of(false) }],
    [ShareItemService, shareItem],
    ...(badge ? ([[VAULT_ROW_LEASE_BADGE, TestLeaseBadge]] as [unknown, unknown][]) : []),
  ];
  const view = renderWithServices(
    <Table
      ciphers={[]}
      collections={[]}
      {...props}
      selection={selection}
      onEvent={onEvent}
      ref={ref}
    />,
    services,
  );
  return { ...view, selection, onEvent, auth, ref, shareItem };
}

const headers = (container: HTMLElement) =>
  Array.from(container.querySelectorAll("thead th")).map((th) => th.textContent?.trim());
const checkboxes = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>("tbody input[type=checkbox]"));

describe("VaultItems (React)", () => {
  describe("Controlled access column", () => {
    it("is hidden when the PAM feature flag is off, even with the badge seam and a PAM org", () => {
      const { container } = setup({
        badge: true,
        pam: false,
        props: { allOrganizations: [pamOrg] },
      });
      expect(headers(container)).not.toContain("controlledAccess");
    });

    it("is hidden when no host provides the badge seam", () => {
      const { container } = setup({ pam: true, props: { allOrganizations: [pamOrg] } });
      expect(headers(container)).not.toContain("controlledAccess");
    });

    it("is hidden when the badge seam is present but no org has PAM enabled", () => {
      const { container } = setup({
        pam: true,
        badge: true,
        props: { allOrganizations: [normalOrg] },
      });
      expect(headers(container)).not.toContain("controlledAccess");
    });

    it("is shown with the row's cipher passed to the host badge", () => {
      const cipher = login("1");
      const { container } = setup({
        pam: true,
        badge: true,
        props: { allOrganizations: [normalOrg, pamOrg], ciphers: [cipher] },
      });
      expect(headers(container)).toContain("controlledAccess");
      expect(hostedBadge?.component).toBe(TestLeaseBadge);
      expect(hostedBadge?.inputs.cipher).toBe(cipher);
    });
  });

  describe("selection", () => {
    it("disables the checkbox of a partial (PAM-gated) row and leaves a normal one enabled", () => {
      const { container } = setup({
        props: { ciphers: [login("1"), login("2", { partial: true } as never)] },
      });
      const [normal, partial] = checkboxes(container);
      expect(normal.disabled).toBe(false);
      expect(partial.disabled).toBe(true);
    });

    it("select all selects only the editable items, and toggles back off", () => {
      const { container, selection } = setup({
        props: { ciphers: [login("1"), login("2", { partial: true } as never)] },
      });
      const all = container.querySelector<HTMLInputElement>("thead input[type=checkbox]")!;
      act(() => fireEvent.click(all));
      expect(selection.selected.map((i) => i.cipher!.id)).toEqual(["1"]);
      expect(all.checked).toBe(true);
      act(() => fireEvent.click(all));
      expect(selection.selected).toEqual([]);
    });

    it("keeps checkmarks after the ciphers are re-set with new object references", () => {
      let setCiphers: (c: CipherViewLike[]) => void = () => undefined;
      function Host(props: VaultItemsProps<CipherViewLike>) {
        const [ciphers, set] = useState<CipherViewLike[]>([login("1")]);
        setCiphers = set;
        return <VaultItems {...props} ciphers={ciphers} />;
      }
      const selection = new SelectionModel<VaultItem<CipherViewLike>>(
        true,
        [],
        true,
        compareVaultItems,
      );
      const { container } = setup({ host: Host, props: { selection } });
      act(() => fireEvent.click(checkboxes(container)[0]));
      expect(selection.selected).toHaveLength(1);
      act(() => setCiphers([login("1")]));
      expect(checkboxes(container)[0].checked).toBe(true);
    });

    it("clearSelection clears the selection", () => {
      const { container, selection, ref } = setup({ props: { ciphers: [login("1"), login("2")] } });
      checkboxes(container).forEach((box) => act(() => fireEvent.click(box)));
      expect(selection.selected).toHaveLength(2);
      act(() => ref.current!.clearSelection());
      expect(selection.selected).toHaveLength(0);
    });

    it("disables select all when the table is empty", () => {
      const { container } = setup();
      expect(container.querySelector<HTMLInputElement>("thead input")!.disabled).toBe(true);
    });
  });

  describe("rows", () => {
    it("hides ciphers while filtering for collections with add access", () => {
      const { container } = setup({
        props: { ciphers: [login("1")], addAccessToggle: true, addAccessStatus: 1 },
      });
      expect(container.textContent).not.toContain("Cipher 1");
    });

    it("opens the item through the URL on name click", () => {
      const { getByText, navigate } = setup({ props: { ciphers: [login("1")] } });
      fireEvent.click(getByText("Cipher 1"));
      expect(navigate).toHaveBeenCalledWith([], {
        relative: true,
        queryParams: { itemId: "1", action: "view" },
        queryParamsHandling: "merge",
        replaceUrl: true,
      });
    });

    it("emits row menu events with the Angular payloads", async () => {
      const cipher = login("1");
      const { getByLabelText, findByText, onEvent } = setup({ props: { ciphers: [cipher] } });
      fireEvent.click(getByLabelText("moreOptions"));
      fireEvent.click(await findByText("clone"));
      expect(onEvent).toHaveBeenCalledWith({ type: "clone", item: cipher });

      fireEvent.click(getByLabelText("moreOptions"));
      fireEvent.click(await findByText("delete"));
      expect(onEvent).toHaveBeenCalledWith({ type: "delete", items: [{ cipher }] });
    });

    it("shows restore and permanent delete for a deleted item", async () => {
      const cipher = login("1", { deletedDate: new Date() });
      const { getByLabelText, findByText, queryByText, onEvent } = setup({
        props: { ciphers: [cipher] },
      });
      fireEvent.click(getByLabelText("moreOptions"));
      expect(await findByText("permanentlyDelete")).toBeTruthy();
      expect(queryByText("edit")).toBeNull();
      fireEvent.click(await findByText("restore"));
      expect(onEvent).toHaveBeenCalledWith({ type: "restore", items: [cipher] });
    });

    it("renders group badges for a collection row and emits collection events", async () => {
      const collection = new CollectionAdminView({
        id: "col-1" as CollectionId,
        organizationId: "org-1" as OrganizationId,
        name: "Shared Collection",
      });
      collection.groups = [{ id: "g1" }, { id: "g2" }] as CollectionAccessSelectionView[];
      collection.canEdit = () => true;
      collection.canDelete = () => true;
      collection.canViewCollectionInfo = () => true;
      const groups = [
        new GroupView({ id: "g1", organizationId: "org-1", name: "Engineering" }),
        new GroupView({ id: "g2", organizationId: "org-1", name: "Accounting" }),
      ];
      const { container, getByLabelText, findByText, onEvent } = setup({
        props: { collections: [collection], showGroups: true, allGroups: groups },
      });
      expect(container.textContent).toContain("Accounting");
      expect(container.textContent).toContain("Engineering");

      fireEvent.click(getByLabelText("options"));
      fireEvent.click(await findByText("editAccess"));
      expect(onEvent).toHaveBeenCalledWith({
        type: "viewCollectionAccess",
        item: collection,
        readonly: false,
      });
    });
  });
});
