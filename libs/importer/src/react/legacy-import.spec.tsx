import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { BehaviorSubject, of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { CollectionTypes } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { LastPassDirectImportService } from "../components/lastpass/lastpass-direct-import.service";
import { ImportResult } from "../models";
import { ImportCollectionServiceAbstraction, ImportServiceAbstraction } from "../services";

import { LegacyImport } from "./legacy-import";

const USER = "user-1";
type Org = { id: string; name: string; canAccessImport: boolean; canCreateNewCollections: boolean };
type Col = { id: string; name: string; organizationId: string; manage: boolean; type?: number };

const org = (id: string, name: string, extra: Partial<Org> = {}): Org => ({
  id,
  name,
  canAccessImport: false,
  canCreateNewCollections: false,
  ...extra,
});
const col = (id: string, name: string, organizationId: string, extra: Partial<Col> = {}): Col => ({
  id,
  name,
  organizationId,
  manage: true,
  type: CollectionTypes.SharedCollection,
  ...extra,
});
// Real-looking ids: the component only treats GUIDs as organization ids (`isId`).
const ORG_A = "aaaaaaaa-0000-4000-8000-000000000001";
const ORG_B = "bbbbbbbb-0000-4000-8000-000000000002";

type Setup = {
  memberOrgs?: Org[];
  allOrgs?: Org[];
  collections?: Col[];
  folders?: { id: string; name: string }[];
  policy?: boolean;
  restricted?: unknown[];
  myItems?: Col;
  adminCollections?: Col[];
  /** Overrides `collections` with a stream the test can push to (a sync, for example). */
  collections$?: BehaviorSubject<Col[]>;
  vfo1?: boolean;
  props?: Partial<ComponentProps<typeof LegacyImport>>;
};

function setup(options: Setup = {}) {
  const memberOrgs = options.memberOrgs ?? [];
  const sync = { fullSync: jest.fn().mockResolvedValue(true) };
  const toast = { showToast: jest.fn() };
  const dialogs = { openSimpleDialog: jest.fn().mockResolvedValue(true), open: jest.fn() };
  const parser = { parse: jest.fn() };
  const importService = {
    importOptions: [{ id: "bitwardencsv", name: "Bitwarden (csv)", featuredImporter: true }],
    getImportOption: jest.fn((id: string) =>
      id === "bitwardencsv" ? { id, name: "Bitwarden (csv)" } : undefined,
    ),
    getImporter: jest.fn(() => parser),
    import: jest.fn(async () => new ImportResult()),
    importWithSdk: jest.fn(),
    importImportResult: jest.fn(),
    sdkErrorMessageKey: jest.fn((): string | null => null),
  };
  const collectionService = {
    decryptedCollections$: () => options.collections$ ?? of(options.collections ?? []),
    defaultUserCollection$: jest.fn(() => of(options.myItems)),
  };
  const table = new Map<unknown, unknown>([
    [I18nService, { t: (key: string) => key, collator: new Intl.Collator("en") }],
    [ImportServiceAbstraction, importService],
    [AccountService, { activeAccount$: new BehaviorSubject({ id: USER }) }],
    [
      OrganizationService,
      {
        memberOrganizations$: () => of(memberOrgs),
        organizations$: () => of(options.allOrgs ?? memberOrgs),
      },
    ],
    [FolderService, { folderViews$: () => of(options.folders ?? []) }],
    [CollectionService, collectionService],
    [PolicyService, { policyAppliesToUser$: () => of(options.policy ?? false) }],
    [SyncService, sync],
    [LogService, { error: jest.fn(), warning: jest.fn() }],
    [ToastService, toast],
    [DialogService, dialogs],
    [PlatformUtilsService, { getClientType: () => ClientType.Web, launchUri: jest.fn() }],
    [
      ConfigService,
      {
        getFeatureFlag$: (flag: string) => of(flag === "vfo1-foundation" && !!options.vfo1),
      },
    ],
    [RestrictedItemTypesService, { restricted$: of(options.restricted ?? []) }],
    [LastPassDirectImportService, {}],
  ]);
  const validation = { showError: jest.fn() };
  const optional = new Map<unknown, unknown>([[ValidationService, validation]]);
  if (options.adminCollections) {
    optional.set(ImportCollectionServiceAbstraction, {
      getAllAdminCollections: jest.fn().mockResolvedValue(options.adminCollections),
    });
  }
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!table.has(token)) throw new Error(`Missing service: ${String(token?.name ?? token)}`);
      return table.get(token) as T;
    },
    getOptional: <T,>(token: unknown) => (optional.get(token) as T) ?? null,
  };
  const onComplete = jest.fn();
  const onResult = jest.fn();
  const onError = jest.fn();
  const onDisabledChange = jest.fn();
  render(
    <ServicesProvider locator={locator}>
      <LegacyImport
        embedded
        onComplete={onComplete}
        onResult={onResult}
        onError={onError}
        onDisabledChange={onDisabledChange}
        requestPassword={async () => null}
        {...options.props}
      />
    </ServicesProvider>,
  );
  return {
    validation,
    sync,
    toast,
    dialogs,
    importService,
    collectionService,
    parser,
    onComplete,
    onResult,
    onError,
    onDisabledChange,
  };
}

/** The select whose form-field label reads `label` (its host's aria-label is the shown value). */
const combobox = (label: string) => {
  const field = Array.from(document.querySelectorAll("bit-form-field")).find((candidate) =>
    candidate.querySelector("label")?.textContent?.trim().startsWith(label),
  );
  if (field == null) throw new Error(`No form field labelled ${label}`);
  return field.querySelector<HTMLInputElement>("[role=combobox]")!;
};
const optionLabels = (label: string) => {
  fireEvent.mouseDown(combobox(label));
  const labels = screen.getAllByRole("option").map((option) => option.textContent!.trim());
  fireEvent.mouseDown(document.body);
  return labels;
};
const choose = (label: string, option: string) => {
  fireEvent.mouseDown(combobox(label));
  fireEvent.click(screen.getByRole("option", { name: new RegExp(`^\\s*${option}\\s*$`) }));
};
const displayed = (label: string) =>
  combobox(label).closest("bit-select")?.getAttribute("aria-label") ?? "";
const pasteContents = (value: string) =>
  fireEvent.change(document.getElementById("import_textarea_fileContents")!, {
    target: { value },
  });
const submit = async () => {
  await act(async () => {
    fireEvent.submit(document.getElementById("import_form_importForm")!);
  });
};

describe("LegacyImport (React characterization vs ImportComponent)", () => {
  describe("destination", () => {
    it("offers My vault plus organizations with manageable collections, sorted by the i18n collator", () => {
      setup({
        memberOrgs: [org(ORG_B, "beta"), org(ORG_A, "Alpha"), org("x", "No access")],
        collections: [col("c1", "One", ORG_A), col("c2", "Two", ORG_B)],
      });
      expect(optionLabels("vault")).toEqual(["myVault", "Alpha", "beta"]);
    });

    it("lists folders for My vault and the organization's manageable collections, sorted, after switching", async () => {
      setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        folders: [{ id: "f1", name: "Work" }],
        collections: [
          col("c2", "zeta", ORG_A),
          col("c1", "Alpha col", ORG_A),
          col("c3", "Read only", ORG_A, { manage: false }),
        ],
      });
      expect(optionLabels("folder")).toEqual(["selectPlaceholder", "Work"]);
      choose("vault", "Alpha");
      await waitFor(() =>
        expect(optionLabels("collection")).toEqual(["selectPlaceholder", "Alpha col", "zeta"]),
      );
    });

    it("uses the VFO1 destination labels and drops the hint when VFO1 is on", async () => {
      setup({
        vfo1: true,
        memberOrgs: [org(ORG_A, "Alpha")],
        folders: [{ id: "f1", name: "Work" }],
        collections: [col("c1", "One", ORG_A)],
      });
      expect(screen.getByText("myFolders")).toBeTruthy();
      expect(screen.queryByText("importTargetHintFolder")).toBeNull();
      choose("vault", "Alpha");
      await waitFor(() => expect(screen.getByText("sharedFolder")).toBeTruthy());
      expect(screen.queryByText("importTargetHintCollection")).toBeNull();
    });

    it("clears the target when the vault changes", async () => {
      setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        folders: [{ id: "f1", name: "Work" }],
        collections: [col("c1", "One", ORG_A)],
      });
      choose("folder", "Work");
      choose("vault", "Alpha");
      choose("vault", "myVault");
      expect(displayed("folder")).not.toContain("Work");
    });

    it("pre-fills defaultCollectionId once, only for the default organization's manageable collection", async () => {
      setup({
        memberOrgs: [org(ORG_A, "Alpha"), org(ORG_B, "Beta")],
        collections: [col("c1", "One", ORG_A), col("c2", "Two", ORG_B)],
        props: { defaultOrganizationId: ORG_A, defaultCollectionId: "c1" },
      });
      await waitFor(() => expect(displayed("collection")).toContain("One"));
      choose("vault", "Beta");
      choose("vault", "Alpha");
      expect(displayed("collection")).not.toContain("One");
    });

    it("does not pre-fill a defaultCollectionId the user cannot manage", async () => {
      setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        collections: [col("c1", "One", ORG_A), col("c9", "Locked", ORG_A, { manage: false })],
        props: { defaultOrganizationId: ORG_A, defaultCollectionId: "c9" },
      });
      await waitFor(() => expect(displayed("vault")).toContain("Alpha"));
      expect(displayed("collection")).not.toContain("Locked");
    });
  });

  describe("organization data ownership policy", () => {
    const policyOrg = {
      memberOrgs: [org(ORG_A, "Alpha")],
      collections: [
        col("c1", "Shared", ORG_A),
        col("mine", "My Items", ORG_A, { type: CollectionTypes.DefaultUserCollection }),
      ],
      myItems: col("mine", "My Items", ORG_A, { type: CollectionTypes.DefaultUserCollection }),
      policy: true,
    };

    it("hides My vault, forces the first organization and selects My Items via defaultUserCollection$", async () => {
      const { collectionService } = setup(policyOrg);
      await waitFor(() => expect(displayed("collection")).toContain("My Items"));
      expect(optionLabels("vault")).toEqual(["Alpha"]);
      expect(collectionService.defaultUserCollection$).toHaveBeenCalledWith(USER, ORG_A);
    });

    it("lets the user clear the My Items default to no collection", async () => {
      setup(policyOrg);
      await waitFor(() => expect(displayed("collection")).toContain("My Items"));
      choose("collection", "selectPlaceholder");
      expect(displayed("collection")).not.toContain("My Items");
    });

    it("blocks the whole form when no organization can take the import, without an extra callout", async () => {
      const { onDisabledChange } = setup({ policy: true, memberOrgs: [] });
      await waitFor(() => expect(onDisabledChange).toHaveBeenLastCalledWith(true));
      expect(screen.queryByText("personalOwnershipPolicyInEffectImports")).toBeNull();
      for (const box of screen.getAllByRole("combobox")) {
        expect((box as HTMLInputElement).disabled).toBe(true);
      }
      expect(
        (document.getElementById("import_textarea_fileContents") as HTMLTextAreaElement).disabled,
      ).toBe(true);
    });

    it("also blocks in the Admin Console when the policy applies and the organization is unavailable", async () => {
      const { onDisabledChange } = setup({
        policy: true,
        memberOrgs: [org(ORG_A, "Alpha")],
        adminCollections: [],
        props: { fixedOrganizationId: ORG_A as never },
      });
      await waitFor(() => expect(onDisabledChange).toHaveBeenLastCalledWith(true));
    });
  });

  it("shows the restrictCardTypeImport callout when item types are restricted", () => {
    setup({ restricted: [{ cipherType: 3 }] });
    expect(screen.getByText("restrictCardTypeImport")).toBeTruthy();
  });

  it("does not show the restrictCardTypeImport callout otherwise", () => {
    setup();
    expect(screen.queryByText("restrictCardTypeImport")).toBeNull();
  });

  describe("submission", () => {
    it("marks the form touched only when invalid (missing format)", async () => {
      const { importService } = setup();
      await submit();
      expect(importService.import).not.toHaveBeenCalled();
      expect(document.body.textContent).toContain("inputRequired");
    });

    it("imports pasted contents into My vault and opens the result before the un-awaited sync", async () => {
      const { importService, parser, onResult, onComplete, sync } = setup();
      let resolveSync!: (value: boolean) => void;
      sync.fullSync.mockReturnValue(new Promise<boolean>((resolve) => (resolveSync = resolve)));
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("name,login\nx,y");
      await submit();
      expect(importService.import).toHaveBeenCalledWith(
        parser,
        "name,login\nx,y",
        undefined,
        undefined,
        false,
      );
      expect(onResult).toHaveBeenCalledWith(expect.objectContaining({ kind: "imported" }));
      // `doImport` floats the sync: onSuccessfulImport fires before it settles.
      expect(onComplete).toHaveBeenCalled();
      resolveSync(true);
    });

    it("shows the selectFile toast when there is nothing to import", async () => {
      const { toast, importService } = setup();
      choose("fileFormat", "Bitwarden \\(csv\\)");
      await submit();
      expect(importService.import).not.toHaveBeenCalled();
      expect(toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ variant: "error", message: "selectFile" }),
      );
    });

    it("asks for the importWarning confirmation for an organization destination and stops if declined", async () => {
      const { dialogs, importService } = setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        allOrgs: [org(ORG_A, "Alpha (from organizations$)")],
        collections: [col("c1", "One", ORG_A)],
      });
      dialogs.openSimpleDialog.mockResolvedValue(false);
      choose("vault", "Alpha");
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(dialogs.openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          content: { key: "importWarning", placeholders: ["Alpha (from organizations$)"] },
        }),
      );
      expect(importService.import).not.toHaveBeenCalled();
    });

    it("passes canAccessImportExport only for an Admin Console import of an organization with import access", async () => {
      const fixed = org(ORG_A, "Alpha", { canAccessImport: true });
      const { importService } = setup({
        memberOrgs: [fixed],
        adminCollections: [],
        props: { fixedOrganizationId: ORG_A as never },
      });
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(importService.import).toHaveBeenCalledWith(
        expect.anything(),
        "data",
        ORG_A,
        undefined,
        true,
      );
    });

    it("passes canAccessImportExport false for a personal-flow organization import", async () => {
      const { importService } = setup({
        memberOrgs: [org(ORG_A, "Alpha", { canAccessImport: true })],
        collections: [col("c1", "One", ORG_A)],
      });
      choose("vault", "Alpha");
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(importService.import).toHaveBeenCalledWith(
        expect.anything(),
        "data",
        ORG_A,
        undefined,
        false,
      );
    });

    it("hands an import failure to onError unchanged", async () => {
      const { importService, onError, onResult } = setup();
      const failure = { message: "not an Error instance" };
      importService.import.mockRejectedValue(failure);
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(onError).toHaveBeenCalledWith(failure);
      expect(onResult).not.toHaveBeenCalled();
    });

    it("shows an unexpected exception outside the import through ValidationService, like bitSubmit, not the error dialog", async () => {
      const { importService, onError, validation } = setup();
      const failure = new Error("getImporter blew up");
      importService.getImporter.mockImplementation(() => {
        throw failure;
      });
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(validation.showError).toHaveBeenCalledWith(failure);
      expect(onError).not.toHaveBeenCalled();
    });

    it("clears the chosen target when organizations or collections emit again (a sync)", async () => {
      const collections$ = new BehaviorSubject([col("c1", "One", ORG_A)]);
      setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        folders: [{ id: "f1", name: "Work" }],
        collections$,
      });
      choose("folder", "Work");
      expect(displayed("folder")).toContain("Work");
      act(() => collections$.next([col("c1", "One", ORG_A), col("c2", "Two", ORG_A)]));
      expect(displayed("folder")).not.toContain("Work");
    });

    it("re-forces the policy organization and re-selects My Items after a sync", async () => {
      const mine = col("mine", "My Items", ORG_A, { type: CollectionTypes.DefaultUserCollection });
      const collections$ = new BehaviorSubject([
        col("c1", "Shared", ORG_A),
        col("b1", "Beta col", ORG_B),
        mine,
      ]);
      setup({
        memberOrgs: [org(ORG_A, "Alpha"), org(ORG_B, "Beta")],
        collections$,
        myItems: mine,
        policy: true,
      });
      await waitFor(() => expect(displayed("collection")).toContain("My Items"));
      choose("vault", "Beta");
      expect(displayed("vault")).toContain("Beta");
      act(() => collections$.next([...collections$.value]));
      await waitFor(() => expect(displayed("vault")).toContain("Alpha"));
      expect(displayed("collection")).toContain("My Items");
    });

    it("keeps an unmanageable My Items as the target, so no importWarning is asked", async () => {
      const mine = col("mine", "My Items", ORG_A, {
        type: CollectionTypes.DefaultUserCollection,
        manage: false,
      });
      const { dialogs, importService } = setup({
        memberOrgs: [org(ORG_A, "Alpha")],
        collections: [col("c1", "Shared", ORG_A), mine],
        myItems: mine,
        policy: true,
      });
      await waitFor(() => expect(displayed("vault")).toContain("Alpha"));
      choose("fileFormat", "Bitwarden \\(csv\\)");
      pasteContents("data");
      await submit();
      expect(dialogs.openSimpleDialog).not.toHaveBeenCalled();
      expect(importService.import).toHaveBeenCalled();
    });
  });
});
