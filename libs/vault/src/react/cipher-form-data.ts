import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { CollectionId, OrganizationId } from "@bitwarden/common/types/guid";
import {
  CipherRepromptType,
  CipherType,
  FieldType,
  LinkedIdType,
  SecureNoteType,
} from "@bitwarden/common/vault/enums";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FieldView } from "@bitwarden/common/vault/models/view/field.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import type { SelectItemView } from "@bitwarden/react-components";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";

/**
 * Framework-free rules copied out of the Angular cipher form (`CipherFormComponent`,
 * `ItemDetailsSectionComponent`, `AdditionalOptionsSectionComponent`, `CustomFieldsComponent`,
 * `AddEditCustomFieldDialogComponent`, `DateFieldGroupComponent`, `NewItemNudgeComponent`).
 */

// ---------------------------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------------------------

/** The `CipherFormCacheService` API the form uses. Web provides the no-op view cache. */
export interface CipherFormCache {
  readonly initializedWithValue: boolean;
  getCachedCipherView(): CipherView | null;
  cacheCipherView(cipher: CipherView): void;
  clearCache(): void;
}

/** A cache that never holds a value (the web's `NoopViewCacheService` behaviour). */
export function noopCipherFormCache(): CipherFormCache {
  return {
    initializedWithValue: false,
    getCachedCipherView: () => null,
    cacheCipherView: () => {},
    clearCache: () => {},
  };
}

// ---------------------------------------------------------------------------------------------
// Form shell
// ---------------------------------------------------------------------------------------------

/** `CipherFormComponent.init()`: the cipher the form edits, before the cache is applied. */
export function initialUpdatedCipher(
  config: CipherFormConfig,
  decrypted: CipherView | null,
): CipherView {
  if (config.mode !== "add") {
    if (decrypted == null) {
      throw new Error("Original cipher is required for edit or clone mode");
    }
    if (config.mode === "clone") {
      decrypted.id = null as unknown as string;
      // Ensure the cloned cipher generates a new cipher key
      decrypted.key = undefined;
      // Cloning attachments is not supported
      decrypted.attachments = [];
      if (decrypted.login) {
        decrypted.login.fido2Credentials = null as unknown as [];
      }
    }
    return decrypted;
  }
  const cipher = new CipherView();
  cipher.type = config.cipherType;
  if (config.cipherType === CipherType.SecureNote) {
    cipher.secureNote.type = SecureNoteType.Generic;
  }
  return cipher;
}

/** `setInitialCipherFromCache()`: returns the cipher to use and whether to clear the cache. */
export function applyCachedCipher(
  config: CipherFormConfig,
  updated: CipherView,
  cached: CipherView | null,
): { cipher: CipherView; clearCache: boolean } {
  const hasOverlayData =
    config.initialValues != null &&
    (config.initialValues.username !== undefined || config.initialValues.password !== undefined);
  if (hasOverlayData) {
    return { cipher: updated, clearCache: true };
  }
  if (cached == null) {
    return { cipher: updated, clearCache: false };
  }
  const editingExisting = !!updated.id && updated.id === cached.id;
  const creatingNew = !updated.id && !cached.id && updated.type === cached.type;
  return { cipher: editingExisting || creatingNew ? cached : updated, clearCache: false };
}

/** The toast key after a successful save. */
export function savedToastKey(config: CipherFormConfig, restoredFromArchive: boolean): string {
  if (config.mode === "edit" || config.mode === "partial-edit") {
    return restoredFromArchive ? "itemRestored" : "editedItem";
  }
  return "addedItem";
}

/** The submit guard: no personal ownership and no confirmed organizations. */
export function cannotSaveWithoutOrgs(config: CipherFormConfig): boolean {
  return !config.organizationDataOwnershipDisabled && (config.organizations ?? []).length === 0;
}

// ---------------------------------------------------------------------------------------------
// Item details
// ---------------------------------------------------------------------------------------------

export type ItemDetailsValue = {
  name: string;
  organizationId: OrganizationId | null;
  folderId: string | null;
  collectionIds: SelectItemView[];
  favorite: boolean;
};

/** `ItemDetailsSectionComponent.allowOwnershipChange` */
export function allowOwnershipChange(
  config: CipherFormConfig,
  originalCipher: CipherView | null,
  organizations: Organization[],
): boolean {
  if (config.mode === "edit" && originalCipher?.organizationId != null) {
    return false;
  }
  if (config.organizationDataOwnershipDisabled) {
    return organizations.length > 0;
  }
  return organizations.length > 1;
}

/** `ItemDetailsSectionComponent.showOwnership` */
export function showOwnership(
  config: CipherFormConfig,
  originalCipher: CipherView | null,
  organizations: Organization[],
): boolean {
  const isEditingWithOrgs = organizations.length > 0 && config.mode === "edit";
  const isAdminConsoleEdit = !!config.isAdminConsole && config.mode !== "clone";
  return (
    allowOwnershipChange(config, originalCipher, organizations) ||
    (isEditingWithOrgs && !isAdminConsoleEdit)
  );
}

/** `ItemDetailsSectionComponent.defaultOwner` */
export function defaultOwner(
  config: CipherFormConfig,
  organizations: Organization[],
): OrganizationId | null {
  if (config.organizationDataOwnershipDisabled || organizations.length === 0) {
    return null;
  }
  return organizations[0].id as OrganizationId;
}

/** `ItemDetailsSectionComponent.showPersonalOwnershipOption` */
export function showPersonalOwnershipOption(
  config: CipherFormConfig,
  organizationIdDisabled: boolean,
  organizationId: OrganizationId | null,
): boolean {
  const allowPersonal = config.organizationDataOwnershipDisabled;
  return (
    allowPersonal ||
    organizationIdDisabled ||
    (!allowPersonal && !!config.originalCipher && organizationId == null)
  );
}

/** `updateCollectionOptions()`: the multi-select options for the selected organization. */
export function collectionOptions(
  config: CipherFormConfig,
  originalCipher: CipherView | null,
  orgId: OrganizationId | null,
): Array<SelectItemView & { name: string }> {
  if (orgId == null) {
    return [];
  }
  const collections = config.collections;
  const originalIds = originalCipher?.collectionIds ?? [];
  const cipherIsOnlyInOrgCollections =
    originalIds.length > 0 &&
    originalIds.every(
      (cId) => collections.find((c) => c.id === cId)?.type === CollectionTypes.SharedCollection,
    );
  return collections
    .filter((c) => {
      if (c.organizationId !== orgId) {
        return false;
      }
      if (config.mode === "partial-edit") {
        return true;
      }
      if (config.admin) {
        return true;
      }
      if (cipherIsOnlyInOrgCollections && c.type === CollectionTypes.DefaultUserCollection) {
        return false;
      }
      return c.assigned && !c.readOnly;
    })
    .sort((a, b) => {
      const aDefault = a.type === CollectionTypes.DefaultUserCollection ? -1 : 0;
      const bDefault = b.type === CollectionTypes.DefaultUserCollection ? -1 : 0;
      return aDefault - bDefault;
    })
    .map((c) => ({ id: c.id, name: c.name, listName: c.name, labelName: c.name }));
}

/** The default user collection when the data ownership policy applies, else `undefined`. */
export function defaultCollectionId(
  config: CipherFormConfig,
  orgId: OrganizationId | null,
  policyApplies: boolean,
): CollectionId | undefined {
  if (!orgId || config.organizationDataOwnershipDisabled || !policyApplies) {
    return undefined;
  }
  return config.collections.find(
    (c) => c.organizationId === orgId && c.type === CollectionTypes.DefaultUserCollection,
  )?.id as CollectionId | undefined;
}

/** The starting selection: single option, prefilled ids, or the default collection. */
export function initialCollectionSelection(
  options: SelectItemView[],
  startingSelection: CollectionId[],
  defaultId: CollectionId | undefined,
): SelectItemView[] {
  if (options.length === 1) {
    return options;
  }
  if (startingSelection.filter(Boolean).length > 0) {
    return options.filter((c) => startingSelection.includes(c.id as CollectionId));
  }
  if (defaultId) {
    return options.filter((c) => c.id === defaultId);
  }
  return [];
}

/** `setCollectionControlState()`: true when the collections control must be disabled. */
export function collectionsLocked(
  initialCipher: CipherView | null,
  organization: Organization | undefined,
): boolean {
  if (!initialCipher?.id || !organization) {
    return false;
  }
  return (
    (!organization.canEditAllCiphers && !initialCipher.canAssignToCollections) ||
    (organization.allowAdminAccessToAllCollectionItems &&
      (!initialCipher.viewPassword || !initialCipher.edit)) ||
    (organization.type === OrganizationUserType.Custom && !initialCipher.viewPassword)
  );
}

/** Read-only collections kept on save in edit mode (non-admin). */
export function readOnlyCollections(
  config: CipherFormConfig,
  originalCipher: CipherView | null,
  orgId: OrganizationId | null,
): CollectionView[] {
  if (config.mode !== "edit" || (config.isAdminConsole && config.admin)) {
    return [];
  }
  const ids = originalCipher?.collectionIds ?? [];
  return config.collections.filter(
    (c) => c.organizationId === orgId && c.readOnly && ids.includes(c.id as CollectionId),
  );
}

/** The item details patch: same `Object.assign` as Angular. */
export function patchItemDetails(
  cipher: CipherView,
  value: ItemDetailsValue,
  readOnly: CollectionView[],
): CipherView {
  Object.assign(cipher, {
    name: value.name,
    organizationId: value.organizationId,
    folderId: value.folderId,
    collectionIds: [...value.collectionIds.map((c) => c.id), ...readOnly.map((c) => c.id)],
    favorite: value.favorite,
  });
  return cipher;
}

// ---------------------------------------------------------------------------------------------
// Additional options
// ---------------------------------------------------------------------------------------------

export function patchAdditionalOptions(
  cipher: CipherView,
  value: { notes: string | null; reprompt: boolean },
): CipherView {
  cipher.notes = value.notes as string;
  cipher.reprompt = value.reprompt ? CipherRepromptType.Password : CipherRepromptType.None;
  return cipher;
}

// ---------------------------------------------------------------------------------------------
// Custom fields
// ---------------------------------------------------------------------------------------------

export type CustomField = {
  type: FieldType;
  name: string;
  value: string | boolean | null;
  linkedId: LinkedIdType | null;
  /** Created in this session; its value stays editable without `viewPassword`. */
  newField: boolean;
  /** Hidden fields without `viewPassword` are disabled (Angular disables the value control). */
  valueDisabled?: boolean;
};

export type LinkedFieldOption = { name: string; value: LinkedIdType };

/** Linked field options for the cipher type, sorted by `sortPosition`. */
export function customFieldLinkedOptions(
  cipherType: CipherType,
  t: (key: string) => string,
): LinkedFieldOption[] {
  let options: Map<number, { sortPosition: number; i18nKey: string }> | null = null;
  switch (cipherType) {
    case CipherType.Login:
      options = LoginView.prototype.linkedFieldOptions;
      break;
    case CipherType.Card:
      options = CardView.prototype.linkedFieldOptions;
      break;
    case CipherType.Identity:
      options = IdentityView.prototype.linkedFieldOptions;
      break;
  }
  const entries = Array.from(options?.entries() ?? []);
  entries.sort((a, b) => a[1].sortPosition - b[1].sortPosition);
  return entries.map(([id, option]) => ({ name: t(option.i18nKey), value: id as LinkedIdType }));
}

/** `ngOnInit`: the fields as form values. */
export function customFieldsFromCipher(
  cipher: CipherView | null,
  originalCipher: CipherView | null,
): CustomField[] {
  return (cipher?.fields ?? []).map((field) => ({
    type: field.type,
    name: field.name,
    value: field.type === FieldType.Boolean ? field.value === "true" : field.value,
    linkedId: field.linkedId ?? null,
    newField: false,
    valueDisabled: field.type === FieldType.Hidden && !originalCipher?.viewPassword,
  }));
}

/** `updateCipher()`: form values → `FieldView[]`. */
export function fieldViews(fields: CustomField[]): FieldView[] {
  return fields.map((field) => {
    let value: string;
    if (typeof field.value === "number") {
      value = `${field.value}`;
    } else if (typeof field.value === "boolean") {
      value = field.value ? "true" : "false";
    } else {
      value = field.value as string;
    }
    const view = new FieldView();
    view.type = field.type;
    view.name = field.name;
    view.value = value;
    view.linkedId = field.linkedId ?? (undefined as unknown as LinkedIdType);
    return view;
  });
}

/** `addField()`: the new field's defaults. */
export function newCustomField(
  type: FieldType,
  label: string,
  linked: LinkedFieldOption[],
): CustomField {
  return {
    type,
    name: label,
    value: type === FieldType.Boolean ? false : null,
    linkedId: type === FieldType.Linked && linked.length > 0 ? linked[0].value : null,
    newField: true,
  };
}

/** `moveItemInArray` */
export function moveField<T>(items: T[], from: number, to: number): T[] {
  const next = [...items];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
}

/** `canEdit(type)` */
export function canEditField(
  type: FieldType,
  partialEdit: boolean,
  originalCipher: CipherView | null,
): boolean {
  return (
    !partialEdit &&
    (type !== FieldType.Hidden || originalCipher === null || originalCipher.viewPassword)
  );
}

/** `canViewPasswords(index)` */
export function canViewFieldPassword(field: CustomField, originalCipher: CipherView | null) {
  return originalCipher === null || originalCipher.viewPassword || field.newField;
}

/** The add/edit dialog's field type options. */
export function customFieldTypeOptions(
  cipherType: CipherType,
  disallowHiddenField: boolean,
  t: (key: string) => string,
): { name: string; value: FieldType }[] {
  const omitLinked: number[] = [
    CipherType.SecureNote,
    CipherType.SshKey,
    CipherType.BankAccount,
    CipherType.DriversLicense,
    CipherType.Passport,
  ];
  return [
    { name: t("cfTypeText"), value: FieldType.Text },
    { name: t("cfTypeHidden"), value: FieldType.Hidden },
    { name: t("cfTypeCheckbox"), value: FieldType.Boolean },
    { name: t("cfTypeLinked"), value: FieldType.Linked },
  ].filter((option) => {
    if (disallowHiddenField && option.value === FieldType.Hidden) {
      return false;
    }
    if (omitLinked.includes(cipherType)) {
      return option.value !== FieldType.Linked;
    }
    return true;
  });
}

export function customFieldTypeHint(type: FieldType, t: (key: string) => string): string {
  switch (type) {
    case FieldType.Text:
      return t("textHelpText");
    case FieldType.Hidden:
      return t("hiddenHelpText");
    case FieldType.Boolean:
      return t("checkBoxHelpText");
    case FieldType.Linked:
      return t("linkedHelpText");
    default:
      return "";
  }
}

// ---------------------------------------------------------------------------------------------
// Date field group
// ---------------------------------------------------------------------------------------------

export type DateParts = { month: string; day: string; year: string };

export function parseDateParts(value: string | null | undefined): DateParts {
  if (!value) {
    return { month: "", day: "", year: "" };
  }
  const [year = "", month = "", day = ""] = value.split("-");
  return {
    month: month ? String(parseInt(month, 10)) : "",
    day: day ? String(parseInt(day, 10)) : "",
    year,
  };
}

/** `YYYY-MM-DD`, or `undefined` while empty or incomplete. */
export function combineDate(parts: DateParts): string | undefined {
  const { month, day, year } = parts;
  if (!month || !day || !year) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export type DatePartErrors = Partial<Record<keyof DateParts, string>>;

/**
 * Per-part error messages: all-or-nothing (only once the group was left) and the year/day range
 * checks (only when all three are filled), as `validateAllOrNothing` + `validateDayRange`.
 */
export function datePartErrors(
  parts: DateParts,
  touched: boolean,
  t: (key: string) => string,
): DatePartErrors {
  const errors: DatePartErrors = {};
  const monthFilled = !!parts.month;
  const dayFilled = !!parts.day.trim();
  const yearFilled = !!parts.year.trim();
  if (touched && (monthFilled || dayFilled || yearFilled)) {
    if (!monthFilled) {
      errors.month = t("enterMonth");
    }
    if (!dayFilled) {
      errors.day = t("enterDay");
    }
    if (!yearFilled) {
      errors.year = t("enterYear");
    }
  }
  if (parts.month && parts.day && parts.year) {
    const yearNum = parseInt(parts.year, 10);
    if (isNaN(yearNum) || parts.year.length !== 4) {
      errors.year = t("invalidYear");
      return errors;
    }
    const daysInMonth = new Date(yearNum, parseInt(parts.month, 10), 0).getDate();
    const dayNum = parseInt(parts.day, 10);
    if (!(dayNum >= 1 && dayNum <= daysInMonth)) {
      errors.day = t("invalidDay");
    }
  }
  return errors;
}

/**
 * `validate()`: `null`, or `{ invalidDate, fieldCount }` with the number of empty parts (at least
 * one) for the form's invalid-field count.
 */
export function validateDate(parts: DateParts): { invalidDate: true; fieldCount: number } | null {
  const values = [parts.month.trim(), parts.day.trim(), parts.year.trim()];
  if (!values.some((v) => !!v)) {
    return null;
  }
  const rangeErrors = datePartErrors(parts, false, (k) => k);
  if (!values.every((v) => !!v) || Object.keys(rangeErrors).length > 0) {
    return { invalidDate: true, fieldCount: values.filter((v) => !v).length || 1 };
  }
  return null;
}

export function monthOptions(t: (key: string) => string): { name: string; value: string }[] {
  const months = [
    "january",
    "february",
    "march",
    "april",
    "may",
    "june",
    "july",
    "august",
    "september",
    "october",
    "november",
    "december",
  ];
  return [
    { name: "-- " + t("select") + " --", value: "" },
    ...months.map((m, i) => ({ name: t(m), value: String(i + 1) })),
  ];
}

// ---------------------------------------------------------------------------------------------
// New item nudge
// ---------------------------------------------------------------------------------------------

export type NudgeCopy = {
  title: string;
  body: string;
  bodyBold: string;
  bodySuffix: string;
  linkText: string;
  linkUrl: string;
};

/** `mapToNudgeType()` without the nudge type (callers map it), returning the copy keys. */
export function nudgeCopy(cipherType: CipherType | null, t: (key: string) => string) {
  const empty = { bodyBold: "", bodySuffix: "", linkText: "", linkUrl: "" };
  switch (cipherType) {
    case CipherType.Login:
      return {
        ...empty,
        title: t("newLoginNudgeTitle"),
        body: t("newLoginNudgeBodyOne"),
        bodyBold: t("newLoginNudgeBodyBold"),
        bodySuffix: t("newLoginNudgeBodyTwo"),
      };
    case CipherType.Card:
      return { ...empty, title: t("newCardNudgeTitle"), body: t("newCardNudgeBody") };
    case CipherType.Identity:
      return { ...empty, title: t("newIdentityNudgeTitle"), body: t("newIdentityNudgeBody") };
    case CipherType.SecureNote:
      return { ...empty, title: t("newNoteNudgeTitle"), body: t("newNoteNudgeBody") };
    case CipherType.SshKey:
      return {
        ...empty,
        title: t("newSshNudgeTitle"),
        body: t("newSshNudgeBodyOne"),
        linkText: t("newSshNudgeBodyTwo"),
        linkUrl: "https://bitwarden.com/help/ssh-agent",
      };
    default:
      return null;
  }
}
