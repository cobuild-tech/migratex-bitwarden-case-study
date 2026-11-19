import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, of, Subject } from "rxjs";

import { NudgesService, NudgeType } from "@bitwarden/angular/vault";
import { ClientType } from "@bitwarden/client-type";
import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { Account, AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { AutofillSettingsServiceAbstraction } from "@bitwarden/common/autofill/services/autofill-settings.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherRepromptType, CipherType, FieldType } from "@bitwarden/common/vault/enums";
import { Cipher } from "@bitwarden/common/vault/models/domain/cipher";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { DialogService, ToastService } from "@bitwarden/react-components";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { CipherFormGenerationService } from "../cipher-form/abstractions/cipher-form-generation.service";
import { CipherFormService } from "../cipher-form/abstractions/cipher-form.service";

import { CipherForm } from "./cipher-form";
import { CipherFormCache } from "./cipher-form-data";
import { useInvalidCount } from "./cipher-form-store";
import {
  AddEditCustomFieldDialog,
  AddEditCustomFieldDialogData,
  CipherFormGenerator,
  CipherFormGeneratorProvider,
  DateFieldGroup,
  NewItemNudge,
} from "./cipher-form-sections";
import { buttonNamed, buttonsNamed, renderWithServices } from "./spec-kit";

function collection(
  id: string,
  organizationId: string,
  readOnly = false,
  type = CollectionTypes.SharedCollection,
): CollectionView {
  const cv = new CollectionView({
    name: `Col ${id}`,
    organizationId: organizationId as OrganizationId,
    id: id as CollectionId,
  });
  cv.readOnly = readOnly;
  cv.type = type;
  cv.assigned = true;
  return cv;
}

function org(id: string, name = id): Organization {
  const o = Object.assign(new Organization(), { id, name });
  jest.spyOn(o, "canEditAllCiphers", "get").mockReturnValue(true);
  return o;
}

function baseConfig(partial: Partial<CipherFormConfig> = {}): CipherFormConfig {
  return {
    mode: "add",
    cipherType: CipherType.Login,
    admin: false,
    organizationDataOwnershipDisabled: true,
    collections: [],
    folders: [{ id: null, name: "No Folder" } as never],
    organizations: [],
    ...partial,
  } as CipherFormConfig;
}

function setup(
  options: {
    decrypted?: CipherView;
    canArchive?: boolean;
    vfo1?: boolean;
    clientType?: ClientType;
    hasMasterPassword?: boolean;
    policyOrgId?: string;
    policySources?: Array<Subject<Array<{ organizationId: string }>>>;
  } = {},
) {
  const formService = mock<CipherFormService>();
  formService.decryptCipher.mockImplementation(async () =>
    Object.assign(new CipherView(), options.decrypted ?? {}),
  );
  formService.saveCipher.mockImplementation(async (c) => c);
  const toast = { showToast: jest.fn() };
  const collect = jest.fn().mockResolvedValue(undefined);
  const dialogs = { open: jest.fn(() => ({ close: jest.fn(), closed: of(undefined) })) };
  const nudges = mock<NudgesService>();
  nudges.showNudgeSpotlight$.mockReturnValue(of(false));
  const account$ = new BehaviorSubject<Account | null>({
    id: "user-id",
    email: "user@example.com",
  } as Account);
  let policyCall = 0;
  const services: Array<[unknown, unknown]> = [
    [CipherFormService, formService],
    [ToastService, toast],
    [AccountService, { activeAccount$: account$ }],
    [CipherArchiveService, { userCanArchive$: () => of(options.canArchive ?? true) }],
    [
      PolicyService,
      {
        policiesByType$: () =>
          options.policySources?.[policyCall++] ??
          of(options.policyOrgId ? [{ organizationId: options.policyOrgId }] : []),
      },
    ],
    [
      PlatformUtilsService,
      {
        getClientType: () => options.clientType ?? ClientType.Web,
        getDevice: () => 0,
        copyToClipboard: jest.fn(),
        isDev: () => false,
      },
    ],
    [AvatarService, { getUserAvatarColor$: () => of("#ff0000") }],
    [
      ConfigService,
      {
        getFeatureFlag$: (flag: FeatureFlag) =>
          of(flag === FeatureFlag.VFO1Foundation ? !!options.vfo1 : false),
      },
    ],
    [DialogService, dialogs],
    [
      UserVerificationService,
      { hasMasterPassword: jest.fn().mockResolvedValue(options.hasMasterPassword ?? true) },
    ],
    [NudgesService, nudges],
    [EventCollectionService, { collect }],
    // Login section (package e).
    [CipherFormGenerationService, mock<CipherFormGenerationService>()],
    [AuditService, mock<AuditService>()],
    [DomainSettingsService, { resolvedDefaultUriMatchStrategy$: of(0) }],
    [
      AutofillSettingsServiceAbstraction,
      { autofillOnPageLoad$: of(false), autofillOnPageLoadDefault$: of(false) },
    ],
  ];
  return { services, formService, toast, collect, dialogs, nudges };
}

async function renderForm(
  config: CipherFormConfig,
  options: Parameters<typeof setup>[0] = {},
  props: Partial<Parameters<typeof CipherForm>[0]> = {},
) {
  const ctx = setup(options);
  const onCipherSaved = jest.fn();
  const view = renderWithServices(
    <CipherForm formId="cipher-form" config={config} onCipherSaved={onCipherSaved} {...props} />,
    ctx.services,
  );
  await waitFor(() => expect(screen.getByText("itemDetails")).toBeTruthy());
  await act(async () => {});
  return { ...ctx, ...view, onCipherSaved };
}

const nameInput = () => document.querySelector<HTMLInputElement>("form input")!;
const submit = async () => {
  await act(async () => {
    fireEvent.submit(document.getElementById("cipher-form")!);
  });
};

function fail(message: string): never {
  throw new Error(message);
}

describe("CipherForm (CipherFormComponent)", () => {
  function ZeroCountInvalidSection() {
    useInvalidCount("zeroCountInvalid", 0, true);
    return null;
  }

  it("creates a cipher of the configured type and saves it", async () => {
    const { formService, toast, onCipherSaved } = await renderForm(baseConfig());
    fireEvent.change(nameInput(), { target: { value: "My login" } });
    await submit();
    expect(formService.saveCipher).toHaveBeenCalledTimes(1);
    const [saved] = formService.saveCipher.mock.calls[0];
    expect(saved).toMatchObject({ name: "My login", type: CipherType.Login, favorite: false });
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      title: null,
      message: "addedItem",
    });
    expect(onCipherSaved).toHaveBeenCalledWith(saved);
  });

  it("counts invalid fields and does not save", async () => {
    const { formService, toast } = await renderForm(baseConfig());
    await submit();
    expect(formService.saveCipher).not.toHaveBeenCalled();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "singleFieldNeedsAttention" }),
    );
  });

  it("does not save an invalid form when it has zero countable invalid fields", async () => {
    const { formService, toast } = await renderForm(
      baseConfig(),
      {},
      {
        renderTypeSection: () => <ZeroCountInvalidSection />,
      },
    );
    fireEvent.change(nameInput(), { target: { value: "valid name" } });
    await submit();
    expect(formService.saveCipher).not.toHaveBeenCalled();
    expect(toast.showToast).not.toHaveBeenCalled();
  });

  it("shows an error toast and aborts when the policy applies but there are no eligible orgs", async () => {
    const { formService, toast } = await renderForm(
      baseConfig({ organizationDataOwnershipDisabled: false, organizations: [] } as never),
    );
    await submit();
    expect(toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      message: "cannotSaveItemNoConfirmedOrgs",
    });
    expect(formService.saveCipher).not.toHaveBeenCalled();
  });

  it("removes archivedDate when the user cannot archive and the cipher is archived", async () => {
    const { formService, toast } = await renderForm(
      baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never),
      {
        canArchive: false,
        decrypted: Object.assign(new CipherView(), {
          id: "c1",
          name: "Archived",
          archivedDate: new Date(),
        }),
      },
    );
    await submit();
    expect(formService.saveCipher.mock.calls[0][0].archivedDate).toBeNull();
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "itemRestored" }),
    );
  });

  it("does not save when beforeSubmit returns false", async () => {
    const beforeSubmit = jest.fn().mockResolvedValue(false);
    const { formService } = await renderForm(baseConfig(), {}, { beforeSubmit });
    fireEvent.change(nameInput(), { target: { value: "x" } });
    await submit();
    expect(beforeSubmit).toHaveBeenCalled();
    expect(formService.saveCipher).not.toHaveBeenCalled();
  });

  it("clears the cache after a save and uses a cached cipher on init", async () => {
    const cached = Object.assign(new CipherView(), { name: "Cached", type: CipherType.Login });
    const cache: CipherFormCache = {
      initializedWithValue: true,
      getCachedCipherView: () => cached,
      cacheCipherView: jest.fn(),
      clearCache: jest.fn(),
    };
    const { formService } = await renderForm(baseConfig(), {}, { cache });
    expect(nameInput().value).toBe("Cached");
    expect(cache.cacheCipherView).toHaveBeenCalled();
    await submit();
    expect(formService.saveCipher.mock.calls[0][0]).toBe(cached);
    expect(cache.clearCache).toHaveBeenCalled();
  });

  it("decrypts twice for separate instances and renders the attachment slot in edit mode", async () => {
    const { formService } = await renderForm(
      baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never),
      { decrypted: Object.assign(new CipherView(), { id: "c1", name: "Item" }) },
      { attachmentButton: <button type="button">attach</button> },
    );
    expect(formService.decryptCipher).toHaveBeenCalledTimes(2);
    expect(buttonNamed("attach")).toBeTruthy();
  });

  it("renders the type section from the host", async () => {
    await renderForm(baseConfig(), {}, { renderTypeSection: () => <p>login section</p> });
    expect(screen.getByText("login section")).toBeTruthy();
  });

  describe("item details", () => {
    it("initializes from the original cipher", async () => {
      await renderForm(baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never), {
        decrypted: Object.assign(new CipherView(), { id: "c1", name: "Orig", favorite: true }),
      });
      expect(nameInput().value).toBe("Orig");
      expect(buttonNamed("favorite").getAttribute("aria-checked")).toBe("true");
    });

    it("toggles favorite", async () => {
      const { formService } = await renderForm(baseConfig());
      fireEvent.change(nameInput(), { target: { value: "x" } });
      fireEvent.click(buttonNamed("favorite"));
      await submit();
      expect(formService.saveCipher.mock.calls[0][0].favorite).toBe(true);
    });

    it("appends '- Clone' to the name in clone mode", async () => {
      await renderForm(baseConfig({ mode: "clone", originalCipher: {} as Cipher } as never), {
        decrypted: Object.assign(new CipherView(), { id: "c1", name: "Orig" }),
      });
      expect(nameInput().value).toBe("Orig - clone");
    });

    it("hides the ownership field without organizations", async () => {
      await renderForm(baseConfig());
      expect(screen.queryByText("owner")).toBeNull();
    });

    it("shows ownership and auto-selects the only collection of the default org", async () => {
      const { formService } = await renderForm(
        baseConfig({
          organizationDataOwnershipDisabled: false,
          organizations: [org("o2", "Beta"), org("o1", "Alpha")],
          collections: [collection("c1", "o1")],
        } as never),
      );
      expect(screen.getByText("owner")).toBeTruthy();
      expect(screen.getByText("collections")).toBeTruthy();
      fireEvent.change(nameInput(), { target: { value: "x" } });
      await submit();
      // Organizations sort by name, so Alpha (o1) is the default owner.
      expect(formService.saveCipher.mock.calls[0][0]).toMatchObject({
        organizationId: "o1",
        collectionIds: ["c1"],
      });
    });

    it("selects the default user collection when the data ownership policy applies", async () => {
      const { formService } = await renderForm(
        baseConfig({
          organizationDataOwnershipDisabled: false,
          organizations: [org("o1")],
          collections: [
            collection("c1", "o1"),
            collection("d1", "o1", false, CollectionTypes.DefaultUserCollection),
          ],
        } as never),
        { policyOrgId: "o1" },
      );
      fireEvent.change(nameInput(), { target: { value: "x" } });
      await submit();
      expect(formService.saveCipher.mock.calls[0][0].collectionIds).toEqual(["d1"]);
    });

    it("ignores a stale policy lookup after the owner changes again", async () => {
      const o2Policies = new Subject<Array<{ organizationId: string }>>();
      const o3Policies = new Subject<Array<{ organizationId: string }>>();
      const { formService } = await renderForm(
        baseConfig({
          organizationDataOwnershipDisabled: false,
          organizations: [org("o1", "One"), org("o2", "Two"), org("o3", "Three")],
          collections: [
            collection("o1-only", "o1"),
            collection("o2-shared", "o2"),
            collection("o2-default", "o2", false, CollectionTypes.DefaultUserCollection),
            collection("o3-shared", "o3"),
            collection("o3-default", "o3", false, CollectionTypes.DefaultUserCollection),
          ],
        } as never),
        { policySources: [o2Policies, o3Policies] },
      );
      const owner = document.querySelector<HTMLInputElement>("bit-select [role=combobox]")!;
      fireEvent.keyDown(owner, { key: "ArrowDown" });
      fireEvent.click(
        await waitFor(
          () =>
            Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(
              (o) => o.textContent?.trim() === "Two",
            ) ?? fail("option Two not open"),
        ),
      );
      fireEvent.keyDown(owner, { key: "ArrowDown" });
      fireEvent.click(
        await waitFor(
          () =>
            Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(
              (o) => o.textContent?.trim() === "Three",
            ) ?? fail("option Three not open"),
        ),
      );
      await act(async () => {
        o3Policies.next([{ organizationId: "o3" }]);
        o3Policies.complete();
      });
      await act(async () => {
        o2Policies.next([{ organizationId: "o2" }]);
        o2Policies.complete();
      });
      fireEvent.change(nameInput(), { target: { value: "x" } });
      await submit();
      expect(formService.saveCipher.mock.calls[0][0]).toMatchObject({
        organizationId: "o3",
        collectionIds: ["o3-default"],
      });
    });

    it("requires a collection when an organization is selected", async () => {
      const { formService, toast } = await renderForm(
        baseConfig({
          organizations: [org("o1")],
          initialValues: { organizationId: "o1" as OrganizationId },
          collections: [collection("c1", "o1"), collection("c2", "o1")],
        }),
      );
      fireEvent.change(nameInput(), { target: { value: "x" } });
      await submit();
      expect(formService.saveCipher).not.toHaveBeenCalled();
      expect(toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "singleFieldNeedsAttention" }),
      );
    });

    it("keeps read-only collections and shows the hint in edit mode", async () => {
      const { formService } = await renderForm(
        baseConfig({
          mode: "edit",
          originalCipher: {} as Cipher,
          organizations: [org("o1")],
          collections: [collection("c1", "o1"), collection("r1", "o1", true)],
        } as never),
        {
          decrypted: Object.assign(new CipherView(), {
            id: "c1x",
            name: "Item",
            organizationId: "o1",
            collectionIds: ["c1", "r1"],
            edit: true,
            viewPassword: true,
          }),
        },
      );
      expect(screen.getByTestId("view-only-hint").textContent).toContain(
        "cannotRemoveViewOnlyCollections:Col r1",
      );
      await submit();
      expect(formService.saveCipher.mock.calls[0][0].collectionIds).toEqual(["c1", "r1"]);
    });

    it("disables the rest of the form when personal ownership is not allowed and the cipher is personal", async () => {
      await renderForm(
        baseConfig({
          mode: "edit",
          originalCipher: {} as Cipher,
          organizationDataOwnershipDisabled: false,
          organizations: [org("o1")],
        } as never),
        { decrypted: Object.assign(new CipherView(), { id: "c1", name: "Personal" }) },
      );
      expect(nameInput().disabled).toBe(true);
      expect(buttonNamed("favorite").getAttribute("aria-disabled")).toBe("true");
      expect(
        Array.from(document.querySelectorAll<HTMLInputElement>("bit-select input")).at(-1)
          ?.disabled,
      ).toBe(true);
      expect(screen.queryByText("addField")).toBeNull();
    });

    it("partial edit disables the name and leaves favorite enabled", async () => {
      await renderForm(
        baseConfig({ mode: "partial-edit", originalCipher: {} as Cipher } as never),
        {
          decrypted: Object.assign(new CipherView(), { id: "c1", name: "Item" }),
        },
      );
      expect(nameInput().disabled).toBe(true);
      expect(buttonNamed("favorite").getAttribute("aria-disabled")).toBeNull();
    });

    it("shows the archive badge only on desktop", async () => {
      const config = baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never);
      const archived = Object.assign(new CipherView(), {
        id: "c1",
        name: "A",
        archivedDate: new Date(),
      });
      const web = await renderForm(config, { decrypted: archived });
      expect(screen.queryByText("archived")).toBeNull();
      web.unmount();
      await renderForm(config, { decrypted: archived, clientType: ClientType.Desktop });
      expect(screen.getByText("archived")).toBeTruthy();
    });

    it("uses VFO1 terminology", async () => {
      await renderForm(
        baseConfig({ organizations: [org("o1")], collections: [collection("c1", "o1")] }),
        { vfo1: true },
      );
      expect(screen.getByText("vault")).toBeTruthy();
      expect(screen.getByText("myFolders")).toBeTruthy();
    });
  });

  describe("additional options", () => {
    it("initializes and patches notes and reprompt", async () => {
      const { formService } = await renderForm(
        baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never),
        {
          decrypted: Object.assign(new CipherView(), {
            id: "c1",
            name: "Item",
            notes: "old",
            reprompt: CipherRepromptType.Password,
          }),
        },
      );
      const notes = document.querySelector("textarea")!;
      expect(notes.value).toBe("old");
      fireEvent.change(notes, { target: { value: "new" } });
      const reprompt = document.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
      expect(reprompt.checked).toBe(true);
      fireEvent.click(reprompt);
      await submit();
      expect(formService.saveCipher.mock.calls[0][0]).toMatchObject({
        notes: "new",
        reprompt: CipherRepromptType.None,
      });
    });

    it("hides the reprompt checkbox without a master password", async () => {
      await renderForm(baseConfig(), { hasMasterPassword: false });
      expect(screen.queryByText("passwordPrompt")).toBeNull();
    });

    it("disables the section in partial-edit mode", async () => {
      await renderForm(
        baseConfig({ mode: "partial-edit", originalCipher: {} as Cipher } as never),
        {
          decrypted: Object.assign(new CipherView(), { id: "c1", name: "Item" }),
        },
      );
      expect(document.querySelector("textarea")!.disabled).toBe(true);
      expect(screen.queryByText("addField")).toBeNull();
    });

    it("opens the add field dialog", async () => {
      const { dialogs } = await renderForm(baseConfig());
      fireEvent.click(buttonNamed("addField"));
      expect(dialogs.open).toHaveBeenCalledWith(
        AddEditCustomFieldDialog,
        expect.objectContaining({
          data: expect.objectContaining({ cipherType: CipherType.Login }),
        }),
      );
    });
  });

  describe("custom fields", () => {
    const field = (type: FieldType, name: string, value: string) =>
      Object.assign(new FieldView(), { type, name, value });
    const withFields = (viewPassword: boolean, mode = "edit") =>
      renderForm(baseConfig({ mode, originalCipher: { viewPassword } as Cipher } as never), {
        decrypted: Object.assign(new CipherView(), {
          id: "c1",
          name: "Item",
          viewPassword,
          fields: [
            field(FieldType.Text, "Text", "t"),
            field(FieldType.Hidden, "Hidden", "h"),
            field(FieldType.Boolean, "Bool", "true"),
          ],
        }),
      });

    it("populates the fields", async () => {
      await withFields(true);
      expect(screen.getByTestId<HTMLInputElement>("custom-text-field").value).toBe("t");
      expect(screen.getByTestId<HTMLInputElement>("custom-hidden-field").value).toBe("h");
      expect(screen.getByTestId<HTMLInputElement>("custom-boolean-field").checked).toBe(true);
    });

    it("hides the view toggle and disables hidden values without viewPassword", async () => {
      await withFields(false);
      expect(screen.queryByTestId("visibility-for-custom-hidden-field")).toBeNull();
      expect(screen.getByTestId<HTMLInputElement>("custom-hidden-field").disabled).toBe(true);
      expect(screen.getAllByTestId("edit-custom-field-button")).toHaveLength(2);
      expect(screen.getAllByTestId("reorder-toggle-button")).toHaveLength(2);
    });

    it("shows every edit and reorder button with viewPassword", async () => {
      await withFields(true);
      expect(screen.getByTestId("visibility-for-custom-hidden-field")).toBeTruthy();
      expect(screen.getAllByTestId("edit-custom-field-button")).toHaveLength(3);
      expect(screen.getAllByTestId("reorder-toggle-button")).toHaveLength(3);
    });

    it("hides edit and reorder buttons in partial edit", async () => {
      await withFields(true, "partial-edit");
      expect(screen.queryByTestId("edit-custom-field-button")).toBeNull();
      expect(screen.queryByTestId("reorder-toggle-button")).toBeNull();
      expect(screen.queryByTestId("add-field-button")).toBeNull();
    });

    it("logs the hidden field reveal in edit mode", async () => {
      const { collect } = await withFields(true);
      fireEvent.click(screen.getByTestId("visibility-for-custom-hidden-field"));
      expect(collect).toHaveBeenCalledWith(
        EventType.Cipher_ClientToggledHiddenFieldVisible,
        undefined,
        false,
        undefined,
      );
    });

    it("updates a value and reorders with the arrow keys", async () => {
      const { formService } = await withFields(true);
      fireEvent.change(screen.getByTestId("custom-text-field"), { target: { value: "t2" } });
      await act(async () => {
        fireEvent.keyDown(screen.getAllByTestId("reorder-toggle-button")[0], {
          key: "ArrowDown",
        });
      });
      // The first item cannot move up; the last cannot move down.
      await act(async () => {
        fireEvent.keyDown(screen.getAllByTestId("reorder-toggle-button")[0], { key: "ArrowUp" });
        fireEvent.keyDown(screen.getAllByTestId("reorder-toggle-button")[2], {
          key: "ArrowDown",
        });
      });
      await submit();
      expect(formService.saveCipher.mock.calls[0][0].fields.map((f) => f.name)).toEqual([
        "Hidden",
        "Text",
        "Bool",
      ]);
      expect(formService.saveCipher.mock.calls[0][0].fields[1].value).toBe("t2");
    });

    it("keeps a hidden field's reveal state with that field when reordered", async () => {
      const hidden = (name: string) =>
        Object.assign(new FieldView(), { type: FieldType.Hidden, name, value: name });
      await renderForm(baseConfig({ mode: "edit", originalCipher: {} as Cipher } as never), {
        decrypted: Object.assign(new CipherView(), {
          id: "c1",
          name: "Item",
          viewPassword: true,
          fields: [hidden("First"), hidden("Second")],
        }),
      });
      fireEvent.click(screen.getAllByTestId("visibility-for-custom-hidden-field")[0]);
      expect(screen.getByTestId("First-entry").querySelector("input")?.type).toBe("text");
      fireEvent.keyDown(screen.getAllByTestId("reorder-toggle-button")[0], {
        key: "ArrowDown",
      });
      await waitFor(() =>
        expect(screen.getByTestId("First-entry").querySelector("input")?.type).toBe("text"),
      );
      expect(screen.getByTestId("Second-entry").querySelector("input")?.type).toBe("password");
    });

    it("adds, relabels and removes fields through the dialog callbacks", async () => {
      const { dialogs, formService } = await withFields(true);
      fireEvent.click(screen.getByTestId("add-field-button"));
      const data = (dialogs.open.mock.calls[0] as unknown[])[1] as {
        data: AddEditCustomFieldDialogData;
      };
      expect(data.data.disallowHiddenField).toBe(false);
      await act(async () => data.data.addField(FieldType.Boolean, "New bool"));
      await act(async () => data.data.updateLabel(0, "Renamed"));
      await act(async () => data.data.removeField(1));
      await submit();
      expect(formService.saveCipher.mock.calls[0][0].fields.map((f) => [f.name, f.value])).toEqual([
        ["Renamed", "t"],
        ["Bool", "true"],
        ["New bool", "false"],
      ]);
    });
  });
});

describe("AddEditCustomFieldDialog", () => {
  function renderDialog(extra: Partial<AddEditCustomFieldDialogData> = {}) {
    const data: AddEditCustomFieldDialogData = {
      addField: jest.fn(),
      updateLabel: jest.fn(),
      removeField: jest.fn(),
      cipherType: CipherType.Login,
      ...extra,
    };
    renderWithServices(<AddEditCustomFieldDialog />, [], { dialogData: data });
    return data;
  }

  it("calls addField with the type and label", async () => {
    const data = renderDialog();
    fireEvent.change(document.getElementById("fieldLabel")!, { target: { value: "Label" } });
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(data.addField).toHaveBeenCalledWith(FieldType.Text, "Label");
  });

  it("calls updateLabel with the new label", async () => {
    const data = renderDialog({ editLabelConfig: { index: 2, label: "Old" } });
    expect(screen.getByText("editField")).toBeTruthy();
    fireEvent.change(document.getElementById("fieldLabel")!, { target: { value: "New" } });
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(data.updateLabel).toHaveBeenCalledWith(2, "New");
  });

  it("calls removeField with the index", () => {
    const data = renderDialog({ editLabelConfig: { index: 1, label: "Old" } });
    fireEvent.click(buttonNamed("deleteCustomField:Old"));
    expect(data.removeField).toHaveBeenCalledWith(1);
  });

  it("does not submit an empty label", async () => {
    const data = renderDialog();
    await act(async () => {
      fireEvent.submit(document.querySelector("form")!);
    });
    expect(data.addField).not.toHaveBeenCalled();
  });
});

describe("DateFieldGroup", () => {
  it("parses the value, strips non-digits and emits the combined date", () => {
    const onChange = jest.fn();
    renderWithServices(
      <DateFieldGroup
        monthLabel="Month"
        dayLabel="Day"
        yearLabel="Year"
        value="2024-3-5"
        onChange={onChange}
      />,
    );
    const [day, year] = Array.from(document.querySelectorAll<HTMLInputElement>("input[inputmode]"));
    expect(day.value).toBe("5");
    expect(year.value).toBe("2024");
    fireEvent.change(day, { target: { value: "1a2" } });
    expect(day.value).toBe("12");
    expect(onChange).toHaveBeenLastCalledWith("2024-03-12");
    fireEvent.change(year, { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(undefined);
  });

  it("reports validity and shows all-or-nothing errors once focus leaves the group", () => {
    const onValidityChange = jest.fn();
    renderWithServices(
      <>
        <DateFieldGroup onValidityChange={onValidityChange} />
        <button type="button">outside</button>
      </>,
    );
    const [day, year] = Array.from(document.querySelectorAll<HTMLInputElement>("input[inputmode]"));
    fireEvent.change(day, { target: { value: "4" } });
    expect(onValidityChange).toHaveBeenLastCalledWith({ invalidDate: true, fieldCount: 2 });
    fireEvent.blur(day, { relatedTarget: year });
    expect(screen.queryByText("enterYear")).toBeNull();
    fireEvent.blur(day, { relatedTarget: buttonNamed("outside") });
    expect(screen.getByText("enterYear")).toBeTruthy();
    expect(screen.getByText("enterMonth")).toBeTruthy();
  });
});

describe("CipherFormGenerator", () => {
  it.each(["password", "username"] as const)(
    "renders the host generator for %s and forwards the generated value",
    (type) => {
      const onValueGenerated = jest.fn();
      const render = jest.fn((props) => (
        <button type="button" onClick={() => props.onGenerated("generated")}>
          {props.type}
        </button>
      ));
      renderWithServices(
        <CipherFormGeneratorProvider value={render}>
          <CipherFormGenerator
            type={type}
            uri="https://a.com"
            onValueGenerated={onValueGenerated}
          />
        </CipherFormGeneratorProvider>,
      );
      expect(render).toHaveBeenCalledWith(expect.objectContaining({ type, uri: "https://a.com" }));
      fireEvent.click(buttonNamed(type));
      expect(onValueGenerated).toHaveBeenCalledWith("generated");
    },
  );

  it("renders nothing without a host generator", () => {
    const { container } = renderWithServices(<CipherFormGenerator type="password" />);
    expect(container.innerHTML).toBe("");
  });
});

describe("NewItemNudge", () => {
  function renderNudge(type: CipherType, show = true) {
    const ctx = setup();
    ctx.nudges.showNudgeSpotlight$.mockReturnValue(of(show));
    ctx.nudges.dismissNudge.mockResolvedValue(undefined);
    renderWithServices(<NewItemNudge configType={type} />, ctx.services);
    return ctx;
  }

  it("shows the login copy", () => {
    renderNudge(CipherType.Login);
    expect(screen.getByText("newLoginNudgeTitle")).toBeTruthy();
    expect(screen.getByText("newLoginNudgeBodyBold")).toBeTruthy();
  });

  it("shows the SSH link", () => {
    renderNudge(CipherType.SshKey);
    expect(screen.getByText("newSshNudgeBodyTwo").getAttribute("href")).toBe(
      "https://bitwarden.com/help/ssh-agent",
    );
  });

  it("shows nothing once dismissed", () => {
    renderNudge(CipherType.Card, false);
    expect(screen.queryByText("newCardNudgeTitle")).toBeNull();
  });

  it("dismisses the nudge", async () => {
    const { nudges } = renderNudge(CipherType.Card);
    await act(async () => {
      fireEvent.click(buttonsNamed("close")[0] ?? document.querySelector("bit-callout button")!);
    });
    expect(nudges.dismissNudge).toHaveBeenCalledWith(NudgeType.NewCardItemStatus, "user-id");
    expect(screen.queryByText("newCardNudgeTitle")).toBeNull();
  });
});
