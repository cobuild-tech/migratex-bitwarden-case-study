import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import {
  CollectionType,
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import {
  CipherRepromptType,
  CipherType,
  FieldType,
  LoginLinkedId,
} from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

import {
  allowOwnershipChange,
  applyCachedCipher,
  canEditField,
  canViewFieldPassword,
  cannotSaveWithoutOrgs,
  collectionOptions,
  collectionsLocked,
  combineDate,
  customFieldLinkedOptions,
  customFieldsFromCipher,
  customFieldTypeHint,
  customFieldTypeOptions,
  datePartErrors,
  defaultCollectionId,
  defaultOwner,
  fieldViews,
  initialCollectionSelection,
  initialUpdatedCipher,
  moveField,
  newCustomField,
  nudgeCopy,
  parseDateParts,
  patchAdditionalOptions,
  patchItemDetails,
  readOnlyCollections,
  savedToastKey,
  showOwnership,
  showPersonalOwnershipOption,
  validateDate,
} from "./cipher-form-data";

const t = (key: string) => key;

function collection(
  id: string,
  name: string,
  organizationId: string,
  readOnly = false,
  type: CollectionType = CollectionTypes.DefaultUserCollection,
): CollectionView {
  const cv = new CollectionView({
    name,
    organizationId: organizationId as OrganizationId,
    id: id as CollectionId,
  });
  cv.readOnly = readOnly;
  cv.type = type;
  cv.assigned = true;
  return cv;
}

function org(id: string, name = id, extra: Partial<Organization> = {}): Organization {
  return Object.assign(new Organization(), { id, name, ...extra });
}

function config(partial: Partial<CipherFormConfig> = {}): CipherFormConfig {
  return {
    mode: "add",
    cipherType: CipherType.Login,
    admin: false,
    organizationDataOwnershipDisabled: true,
    collections: [],
    folders: [],
    organizations: [],
    ...partial,
  } as CipherFormConfig;
}

function cipher(partial: Partial<CipherView> = {}): CipherView {
  return Object.assign(new CipherView(), partial);
}

describe("cipher-form-data", () => {
  describe("initialUpdatedCipher (CipherFormComponent.init)", () => {
    it("creates a cipher of the configured type in add mode", () => {
      const result = initialUpdatedCipher(config({ cipherType: CipherType.SecureNote }), null);
      expect(result.type).toBe(CipherType.SecureNote);
      expect(result.secureNote.type).toBe(0);
    });

    it("throws without an original cipher in edit mode", () => {
      expect(() => initialUpdatedCipher(config({ mode: "edit" } as never), null)).toThrow(
        "Original cipher is required for edit or clone mode",
      );
    });

    describe("clone", () => {
      const cloned = () => {
        const decrypted = cipher({
          id: "c1",
          key: {} as never,
          attachments: [{} as never],
          archivedDate: new Date("2024-01-01"),
          type: CipherType.Login,
        });
        decrypted.login = Object.assign(new LoginView(), { fido2Credentials: [{} as never] });
        return initialUpdatedCipher(config({ mode: "clone" } as never), decrypted);
      };
      it("clears id", () => expect(cloned().id).toBeNull());
      it("clears key so a new cipher key is generated", () => expect(cloned().key).toBeUndefined());
      it("clears fido2Credentials", () => expect(cloned().login.fido2Credentials).toBeNull());
      it("clears attachments", () => expect(cloned().attachments).toEqual([]));
      it("does not clear archivedDate", () =>
        expect(cloned().archivedDate).toEqual(new Date("2024-01-01")));
    });
  });

  describe("applyCachedCipher", () => {
    it("clears the cache when overlay data is present", () => {
      const updated = cipher();
      expect(
        applyCachedCipher(config({ initialValues: { username: "u" } }), updated, cipher()),
      ).toEqual({ cipher: updated, clearCache: true });
    });

    it("uses the cached cipher when editing the same cipher", () => {
      const cached = cipher({ id: "a" });
      expect(applyCachedCipher(config(), cipher({ id: "a" }), cached).cipher).toBe(cached);
    });

    it("uses the cached cipher when creating a new cipher of the same type", () => {
      const cached = cipher({ type: CipherType.Card });
      expect(applyCachedCipher(config(), cipher({ type: CipherType.Card }), cached).cipher).toBe(
        cached,
      );
    });

    it("ignores a cached cipher of a different type or id", () => {
      const updated = cipher({ type: CipherType.Login });
      expect(applyCachedCipher(config(), updated, cipher({ type: CipherType.Card })).cipher).toBe(
        updated,
      );
      const editing = cipher({ id: "a" });
      expect(applyCachedCipher(config(), editing, cipher({ id: "b" })).cipher).toBe(editing);
    });
  });

  describe("submit rules", () => {
    it("blocks saving when the policy applies but there are no eligible orgs", () => {
      expect(
        cannotSaveWithoutOrgs(config({ organizationDataOwnershipDisabled: false } as never)),
      ).toBe(true);
      expect(cannotSaveWithoutOrgs(config())).toBe(false);
    });

    it("picks the success toast by mode and restore", () => {
      expect(savedToastKey(config(), false)).toBe("addedItem");
      expect(savedToastKey(config({ mode: "edit" } as never), false)).toBe("editedItem");
      expect(savedToastKey(config({ mode: "partial-edit" } as never), true)).toBe("itemRestored");
      expect(savedToastKey(config({ mode: "clone" } as never), true)).toBe("addedItem");
    });
  });

  describe("item details", () => {
    it("does not allow ownership change in edit mode for an org-owned cipher", () => {
      expect(
        allowOwnershipChange(config({ mode: "edit" } as never), cipher({ organizationId: "o1" }), [
          org("o1"),
        ]),
      ).toBe(false);
    });

    it("allows ownership change with personal ownership and at least one org", () => {
      expect(allowOwnershipChange(config(), null, [org("o1")])).toBe(true);
      expect(allowOwnershipChange(config(), null, [])).toBe(false);
    });

    it("needs more than one org when personal ownership is not allowed", () => {
      const c = config({ organizationDataOwnershipDisabled: false } as never);
      expect(allowOwnershipChange(c, null, [org("o1")])).toBe(false);
      expect(allowOwnershipChange(c, null, [org("o1"), org("o2")])).toBe(true);
    });

    it("defaultOwner: null with personal ownership, else the first org", () => {
      expect(defaultOwner(config(), [org("o1")])).toBeNull();
      expect(
        defaultOwner(config({ organizationDataOwnershipDisabled: false } as never), [
          org("o1"),
          org("o2"),
        ]),
      ).toBe("o1");
    });

    it("showOwnership: allowed, or editing with orgs outside the admin console", () => {
      expect(showOwnership(config(), null, [org("o1")])).toBe(true);
      const edit = config({ mode: "edit" } as never);
      expect(showOwnership(edit, cipher({ organizationId: "o1" }), [org("o1")])).toBe(true);
      const acEdit = config({ mode: "edit", isAdminConsole: true } as never);
      expect(showOwnership(acEdit, cipher({ organizationId: "o1" }), [org("o1")])).toBe(false);
      expect(showOwnership(config(), null, [])).toBe(false);
    });

    it("showPersonalOwnershipOption", () => {
      expect(showPersonalOwnershipOption(config(), false, "o1" as OrganizationId)).toBe(true);
      const noPersonal = config({ organizationDataOwnershipDisabled: false } as never);
      expect(showPersonalOwnershipOption(noPersonal, true, "o1" as OrganizationId)).toBe(true);
      expect(showPersonalOwnershipOption(noPersonal, false, "o1" as OrganizationId)).toBe(false);
      const editPersonal = config({
        organizationDataOwnershipDisabled: false,
        mode: "edit",
        originalCipher: {},
      } as never);
      expect(showPersonalOwnershipOption(editPersonal, false, null)).toBe(true);
    });

    describe("collectionOptions", () => {
      const cols = [
        collection("c1", "Col 1", "o1", false, CollectionTypes.SharedCollection),
        collection("c2", "Col 2", "o1", true, CollectionTypes.SharedCollection),
        collection("d1", "Default", "o1", false, CollectionTypes.DefaultUserCollection),
        collection("x", "Other", "o2"),
      ];

      it("is empty without an organization", () => {
        expect(collectionOptions(config({ collections: cols }), null, null)).toEqual([]);
      });

      it("keeps assigned, writable collections of the org, default first", () => {
        const options = collectionOptions(
          config({ collections: cols }),
          null,
          "o1" as OrganizationId,
        );
        expect(options.map((c) => c.id)).toEqual(["d1", "c1"]);
        expect(options.map((c) => c.name)).toEqual(["Default", "Col 1"]);
      });

      it("shows every org collection to admins", () => {
        expect(
          collectionOptions(
            config({ collections: cols, admin: true }),
            null,
            "o1" as OrganizationId,
          ).map((c) => c.id),
        ).toEqual(["d1", "c1", "c2"]);
      });

      it("shows every org collection in partial edit", () => {
        expect(
          collectionOptions(
            config({ collections: cols, mode: "partial-edit" } as never),
            null,
            "o1" as OrganizationId,
          ),
        ).toHaveLength(3);
      });

      it("excludes default collections when the cipher is only in shared collections", () => {
        expect(
          collectionOptions(
            config({ collections: cols }),
            cipher({ collectionIds: ["c1"] }),
            "o1" as OrganizationId,
          ).map((c) => c.id),
        ).toEqual(["c1"]);
      });
    });

    it("initialCollectionSelection: single option, prefill, then default", () => {
      const options = [
        { id: "a", listName: "a", labelName: "a" },
        { id: "b", listName: "b", labelName: "b" },
      ];
      expect(initialCollectionSelection([options[0]], [], undefined)).toEqual([options[0]]);
      expect(initialCollectionSelection(options, ["b" as CollectionId], undefined)).toEqual([
        options[1],
      ]);
      expect(initialCollectionSelection(options, [], "a" as CollectionId)).toEqual([options[0]]);
      expect(initialCollectionSelection(options, [], undefined)).toEqual([]);
    });

    describe("defaultCollectionId (getDefaultCollectionId)", () => {
      const cols = [collection("d1", "Default", "o1")];
      const noPersonal = config({
        organizationDataOwnershipDisabled: false,
        collections: cols,
      } as never);
      it("returns the matching default when the policy applies", () => {
        expect(defaultCollectionId(noPersonal, "o1" as OrganizationId, true)).toBe("d1");
      });
      it("returns undefined when none is found or the policy does not apply", () => {
        expect(defaultCollectionId(noPersonal, "o2" as OrganizationId, true)).toBeUndefined();
        expect(defaultCollectionId(noPersonal, "o1" as OrganizationId, false)).toBeUndefined();
      });
    });

    describe("collectionsLocked (setCollectionControlState)", () => {
      const existing = (extra: Partial<CipherView> = {}) =>
        Object.assign(cipher({ id: "c" }), {
          edit: true,
          viewPassword: true,
          permissions: undefined,
          ...extra,
        });
      it("never locks a new cipher", () => {
        expect(collectionsLocked(cipher(), org("o1"))).toBe(false);
      });
      it("locks for a Custom user without viewPassword", () => {
        const o = org("o1", "o1", { type: OrganizationUserType.Custom } as never);
        jest.spyOn(o, "canEditAllCiphers", "get").mockReturnValue(true);
        expect(collectionsLocked(existing({ viewPassword: false }), o)).toBe(true);
      });
      it("locks when admin access is on and the user cannot edit the item", () => {
        const o = org("o1", "o1", { allowAdminAccessToAllCollectionItems: true } as never);
        jest.spyOn(o, "canEditAllCiphers", "get").mockReturnValue(true);
        expect(collectionsLocked(existing({ edit: false }), o)).toBe(true);
        expect(collectionsLocked(existing(), o)).toBe(false);
      });
    });

    it("readOnlyCollections: only in edit mode and not for admin console admins", () => {
      const cols = [collection("r", "Read", "o1", true), collection("w", "Write", "o1")];
      const original = cipher({ collectionIds: ["r", "w"] });
      const edit = config({ mode: "edit", collections: cols } as never);
      expect(readOnlyCollections(edit, original, "o1" as OrganizationId).map((c) => c.id)).toEqual([
        "r",
      ]);
      const admin = config({
        mode: "edit",
        collections: cols,
        admin: true,
        isAdminConsole: true,
      } as never);
      expect(readOnlyCollections(admin, original, "o1" as OrganizationId)).toEqual([]);
    });

    it("patchItemDetails keeps read-only collections", () => {
      const result = patchItemDetails(
        cipher(),
        {
          name: "n",
          organizationId: "o1" as OrganizationId,
          folderId: "f",
          collectionIds: [{ id: "c1", listName: "", labelName: "" }],
          favorite: true,
        },
        [collection("r", "Read", "o1", true)],
      );
      expect(result).toMatchObject({
        name: "n",
        organizationId: "o1",
        folderId: "f",
        collectionIds: ["c1", "r"],
        favorite: true,
      });
    });
  });

  it("patchAdditionalOptions maps reprompt", () => {
    expect(patchAdditionalOptions(cipher(), { notes: "x", reprompt: true })).toMatchObject({
      notes: "x",
      reprompt: CipherRepromptType.Password,
    });
    expect(patchAdditionalOptions(cipher(), { notes: null, reprompt: false }).reprompt).toBe(
      CipherRepromptType.None,
    );
  });

  describe("custom fields", () => {
    it("linked options per cipher type (none for notes)", () => {
      expect(customFieldLinkedOptions(CipherType.Login, t).map((o) => o.name)).toEqual([
        "username",
        "password",
      ]);
      expect(customFieldLinkedOptions(CipherType.Card, t).length).toBeGreaterThan(0);
      expect(customFieldLinkedOptions(CipherType.Identity, t).length).toBeGreaterThan(0);
      expect(customFieldLinkedOptions(CipherType.SecureNote, t)).toEqual([]);
    });

    it("populates from the cipher, converting booleans and disabling hidden values", () => {
      const fields = [
        Object.assign(new FieldView(), { type: FieldType.Text, name: "t", value: "v" }),
        Object.assign(new FieldView(), { type: FieldType.Boolean, name: "b", value: "true" }),
        Object.assign(new FieldView(), { type: FieldType.Hidden, name: "h", value: "s" }),
      ];
      const original = cipher({ viewPassword: false } as never);
      expect(customFieldsFromCipher(cipher({ fields }), original)).toEqual([
        expect.objectContaining({ value: "v", valueDisabled: false }),
        expect.objectContaining({ value: true }),
        expect.objectContaining({ value: "s", valueDisabled: true }),
      ]);
    });

    it("fieldViews stringifies values", () => {
      const [b, n] = fieldViews([
        { type: FieldType.Boolean, name: "b", value: false, linkedId: null, newField: true },
        { type: FieldType.Text, name: "n", value: 5 as never, linkedId: null, newField: true },
      ]);
      expect(b.value).toBe("false");
      expect(n.value).toBe("5");
      expect(b.linkedId).toBeUndefined();
    });

    it("new fields: unselected booleans and the first linked option", () => {
      const linked = customFieldLinkedOptions(CipherType.Login, t);
      expect(newCustomField(FieldType.Boolean, "b", linked).value).toBe(false);
      expect(newCustomField(FieldType.Linked, "l", linked).linkedId).toBe(LoginLinkedId.Username);
      expect(newCustomField(FieldType.Text, "x", linked)).toMatchObject({
        value: null,
        newField: true,
      });
    });

    it("moveField", () => {
      expect(moveField(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
    });

    it("canEdit / canViewPasswords", () => {
      const noView = cipher({ viewPassword: false } as never);
      expect(canEditField(FieldType.Hidden, false, noView)).toBe(false);
      expect(canEditField(FieldType.Text, false, noView)).toBe(true);
      expect(canEditField(FieldType.Text, true, null)).toBe(false);
      const field = { type: FieldType.Hidden, name: "h", value: "", linkedId: null };
      expect(canViewFieldPassword({ ...field, newField: false }, noView)).toBe(false);
      expect(canViewFieldPassword({ ...field, newField: true }, noView)).toBe(true);
      expect(canViewFieldPassword({ ...field, newField: false }, null)).toBe(true);
    });

    it("dialog type options filter hidden and linked", () => {
      expect(customFieldTypeOptions(CipherType.Login, false, t).map((o) => o.value)).toEqual([
        FieldType.Text,
        FieldType.Hidden,
        FieldType.Boolean,
        FieldType.Linked,
      ]);
      expect(customFieldTypeOptions(CipherType.Login, true, t).map((o) => o.value)).not.toContain(
        FieldType.Hidden,
      );
      expect(
        customFieldTypeOptions(CipherType.SecureNote, false, t).map((o) => o.value),
      ).not.toContain(FieldType.Linked);
      expect(customFieldTypeHint(FieldType.Linked, t)).toBe("linkedHelpText");
    });
  });

  describe("date field group", () => {
    it.each([
      ["2024-03-05", { month: "3", day: "5", year: "2024" }],
      ["2024-3-5", { month: "3", day: "5", year: "2024" }],
      ["", { month: "", day: "", year: "" }],
      [null, { month: "", day: "", year: "" }],
      [undefined, { month: "", day: "", year: "" }],
    ])("parses %p", (input, expected) => {
      expect(parseDateParts(input)).toEqual(expected);
    });

    it("combines to YYYY-MM-DD, undefined when empty or partial", () => {
      expect(combineDate({ month: "3", day: "5", year: "2024" })).toBe("2024-03-05");
      expect(combineDate({ month: "", day: "", year: "" })).toBeUndefined();
      expect(combineDate({ month: "3", day: "", year: "2024" })).toBeUndefined();
    });

    it("all-or-nothing errors only after the group was left", () => {
      const onlyMonth = { month: "3", day: "", year: "" };
      expect(datePartErrors(onlyMonth, false, t)).toEqual({});
      expect(datePartErrors(onlyMonth, true, t)).toEqual({ day: "enterDay", year: "enterYear" });
      expect(datePartErrors({ month: "", day: "4", year: "" }, true, t)).toEqual({
        month: "enterMonth",
        year: "enterYear",
      });
      expect(datePartErrors({ month: "", day: "", year: "2020" }, true, t)).toEqual({
        month: "enterMonth",
        day: "enterDay",
      });
      expect(datePartErrors({ month: "", day: "", year: "" }, true, t)).toEqual({});
      expect(datePartErrors({ month: "1", day: "1", year: "2020" }, true, t)).toEqual({});
    });

    it.each([
      ["2", "31", "2024", "invalidDay"],
      ["2", "29", "2024", undefined],
      ["2", "29", "2023", "invalidDay"],
      ["4", "30", "2024", undefined],
      ["4", "31", "2024", "invalidDay"],
      ["1", "31", "2024", undefined],
      ["1", "0", "2024", "invalidDay"],
      ["1", "99", "2024", "invalidDay"],
    ])("day range %s/%s/%s", (month, day, year, error) => {
      expect(datePartErrors({ month, day, year }, false, t).day).toBe(error);
    });

    it("year must be 4 digits", () => {
      expect(datePartErrors({ month: "1", day: "1", year: "202" }, false, t).year).toBe(
        "invalidYear",
      );
      expect(datePartErrors({ month: "1", day: "1", year: "2024" }, false, t).year).toBeUndefined();
    });

    it("validate returns fieldCount for missing parts", () => {
      expect(validateDate({ month: "3", day: "", year: "" })).toEqual({
        invalidDate: true,
        fieldCount: 2,
      });
      expect(validateDate({ month: "3", day: "4", year: "" })).toEqual({
        invalidDate: true,
        fieldCount: 1,
      });
      expect(validateDate({ month: "", day: "", year: "" })).toBeNull();
      expect(validateDate({ month: "3", day: "4", year: "2020" })).toBeNull();
      expect(validateDate({ month: "2", day: "31", year: "2020" })).toEqual({
        invalidDate: true,
        fieldCount: 1,
      });
    });
  });

  it("nudge copy per type", () => {
    expect(nudgeCopy(CipherType.Login, t)).toMatchObject({
      title: "newLoginNudgeTitle",
      bodyBold: "newLoginNudgeBodyBold",
      bodySuffix: "newLoginNudgeBodyTwo",
    });
    expect(nudgeCopy(CipherType.Card, t)?.title).toBe("newCardNudgeTitle");
    expect(nudgeCopy(CipherType.SshKey, t)).toMatchObject({
      linkText: "newSshNudgeBodyTwo",
      linkUrl: "https://bitwarden.com/help/ssh-agent",
    });
    expect(nudgeCopy(CipherType.BankAccount, t)).toBeNull();
  });
});
