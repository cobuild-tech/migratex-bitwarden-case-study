import {
  ChangeEvent,
  createContext,
  KeyboardEvent,
  ReactNode,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom, map, of, switchMap } from "rxjs";

import { NudgesService, NudgeType } from "@bitwarden/angular/vault";
import { ClientType } from "@bitwarden/client-type";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import { CipherRepromptType, CipherType, FieldType } from "@bitwarden/common/vault/enums";
import type { AlgorithmInfo } from "@bitwarden/generator-core";
import {
  Hint,
  announce,
  Button,
  Callout,
  Card,
  Checkbox,
  ChipAction,
  Dialog,
  DialogService,
  FormControl,
  FormField,
  getAvatarDefaultColor,
  IconButton,
  IconTileOptions,
  Input,
  Link,
  MultiSelect,
  PasswordInputToggle,
  Select,
  SelectItemView,
  SubmitForm,
  Typography,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
  SectionHeader,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { orgIconTile, personalIconTile } from "../models/vault-icon-tile";

import {
  allowOwnershipChange as computeAllowOwnershipChange,
  canEditField,
  canViewFieldPassword,
  collectionOptions as computeCollectionOptions,
  collectionsLocked,
  CustomField,
  customFieldsFromCipher,
  customFieldTypeHint,
  customFieldTypeOptions,
  datePartErrors,
  DateParts,
  defaultCollectionId,
  defaultOwner as computeDefaultOwner,
  fieldViews,
  initialCollectionSelection,
  ItemDetailsValue,
  customFieldLinkedOptions as computeLinkedFieldOptions,
  moveField,
  monthOptions,
  newCustomField,
  nudgeCopy,
  parseDateParts,
  patchAdditionalOptions,
  patchItemDetails,
  readOnlyCollections as computeReadOnlyCollections,
  showOwnership as computeShowOwnership,
  showPersonalOwnershipOption as computeShowPersonalOwnershipOption,
  validateDate,
  combineDate,
} from "./cipher-form-data";
import { useCipherFormContainer, useInvalidCount } from "./cipher-form-store";
import { useVfo1Enabled } from "./cipher-view-sections";
import { usePasswordReprompt } from "./dialogs";

// ---------------------------------------------------------------------------------------------
// Item details
// ---------------------------------------------------------------------------------------------

type ItemDetailsUi = {
  organizations: Organization[];
  collectionOptions: SelectItemView[];
  showCollections: boolean;
  collectionsLocked: boolean;
  organizationIdDisabled: boolean;
  favoriteDisabled: boolean;
  readOnlyCollections: CollectionView[];
  partialEdit: boolean;
};

/** React port of `vault-item-details-section`. */
export function ItemDetailsSection() {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const { config, originalCipherView, formDisabled, touchAllVersion } = container;
  const i18n = useService(I18nService);
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const platform = useService(PlatformUtilsService);
  const avatars = useService(AvatarService);
  const vfo1 = useVfo1Enabled();

  const [value, setValue] = useState<ItemDetailsValue | null>(null);
  const [ui, setUi] = useState<ItemDetailsUi | null>(null);
  const userIdRef = useRef<UserId | null>(null);
  const latestOrganizationRef = useRef<OrganizationId | null>(null);

  const allowPersonal = config.organizationDataOwnershipDisabled;

  const email$ = useMemo(
    () => accounts.activeAccount$.pipe(map((account) => account?.email ?? "")),
    [accounts],
  );
  const email = useObservable(email$, "");
  const personalTile$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) =>
          account
            ? avatars
                .getUserAvatarColor$(account.id)
                .pipe(
                  map((color) =>
                    personalIconTile((color ?? getAvatarDefaultColor(account.id)) as never),
                  ),
                )
            : of(personalIconTile("brand" as never)),
        ),
      ),
    [accounts, avatars],
  );
  const personalTile = useObservable(personalTile$, personalIconTile("brand" as never));

  /** `updateCollectionOptions()` */
  const loadCollections = async (
    orgId: OrganizationId | null,
    starting: CollectionId[],
  ): Promise<{ options: SelectItemView[]; selection: SelectItemView[]; show: boolean }> => {
    if (orgId == null) {
      return { options: [], selection: [], show: false };
    }
    const options = computeCollectionOptions(config, originalCipherView, orgId);
    let policyApplies = false;
    if (
      options.length !== 1 &&
      starting.filter(Boolean).length === 0 &&
      !allowPersonal &&
      userIdRef.current
    ) {
      const list = await firstValueFrom(
        policies.policiesByType$(PolicyType.OrganizationDataOwnership, userIdRef.current),
      );
      policyApplies = !!list.find((p) => p.organizationId);
    }
    return {
      options,
      selection: initialCollectionSelection(
        options,
        starting,
        defaultCollectionId(config, orgId, policyApplies),
      ),
      show: true,
    };
  };

  /** `setFormState()`: returns the org/favorite/collection lock flags for `orgId`. */
  const formState = (
    orgId: OrganizationId | null,
    organizations: Organization[],
    locked: boolean,
  ) => {
    if (config.originalCipher && !allowPersonal) {
      if (orgId == null) {
        container.disableFormFields();
        return { organizationIdDisabled: false, favoriteDisabled: true, collectionsLocked: locked };
      }
      container.enableFormFields();
      return {
        organizationIdDisabled: false,
        favoriteDisabled: false,
        collectionsLocked:
          locked ||
          collectionsLocked(
            container.getInitialCipherView(),
            organizations.find((o) => o.id === orgId),
          ),
      };
    }
    return {
      organizationIdDisabled: !computeAllowOwnershipChange(
        config,
        originalCipherView,
        organizations,
      ),
      favoriteDisabled: false,
      collectionsLocked: locked,
    };
  };

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const organizations = [...(config.organizations ?? [])].sort(
        Utils.getSortFunction(i18n, "name"),
      );
      userIdRef.current = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      const initialValues = config.initialValues;
      const prefill = container.getInitialCipherView();
      const owner = computeDefaultOwner(config, organizations);
      let next: Omit<ItemDetailsValue, "collectionIds">;
      let starting: CollectionId[];
      if (prefill) {
        next = {
          name: prefill.name ? prefill.name : (initialValues?.name ?? ""),
          organizationId: (prefill.organizationId as OrganizationId) ?? null,
          folderId: prefill.folderId ? prefill.folderId : (initialValues?.folderId ?? null),
          favorite: prefill.favorite,
        };
        if (config.mode === "clone") {
          if (!container.initializedWithCachedCipher()) {
            next.name = prefill.name + " - " + t("clone");
          }
          if (!allowPersonal && prefill.organizationId == null) {
            next.organizationId = owner;
          }
        }
        starting = prefill.collectionIds?.length
          ? (prefill.collectionIds as CollectionId[])
          : (initialValues?.collectionIds ?? []);
      } else {
        next = {
          name: initialValues?.name || "",
          organizationId: initialValues?.organizationId || owner,
          folderId: initialValues?.folderId || null,
          favorite: false,
        };
        starting = initialValues?.collectionIds ?? [];
      }
      const collections = await loadCollections(next.organizationId, starting);
      if (cancelled) {
        return;
      }
      const locked =
        !!prefill &&
        collections.show &&
        collectionsLocked(
          container.getInitialCipherView(),
          organizations.find((o) => o.id === next.organizationId),
        );
      const state = formState(next.organizationId, organizations, locked);
      latestOrganizationRef.current = next.organizationId;
      setUi({
        organizations,
        collectionOptions: collections.options,
        showCollections: collections.show,
        readOnlyCollections:
          prefill && config.mode === "edit"
            ? computeReadOnlyCollections(config, originalCipherView, next.organizationId)
            : [],
        partialEdit: config.mode === "partial-edit",
        ...state,
      });
      setValue({ ...next, collectionIds: collections.selection });
    })();
    return () => {
      cancelled = true;
    };
    // Runs once per form initialization, like `ngOnInit`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // `valueChanges` → `patchCipher` (raw value, including disabled controls).
  useEffect(() => {
    if (value && ui) {
      container.patchCipher((cipher) => patchItemDetails(cipher, value, ui.readOnlyCollections));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const nameDisabled = !!ui?.partialEdit || formDisabled;
  const collectionsDisabled =
    !ui?.showCollections || !!ui?.partialEdit || formDisabled || !!ui?.collectionsLocked;
  const name = useControlState({
    value: value?.name ?? "",
    validators: [Validators.required],
    disabled: nameDisabled,
    touchAllVersion,
  });
  const collectionsControl = useControlState({
    value: value?.collectionIds ?? [],
    validators: [Validators.required],
    disabled: collectionsDisabled,
    touchAllVersion,
  });
  useInvalidCount(
    "itemDetails",
    (name.state.status === "INVALID" ? 1 : 0) +
      (collectionsControl.state.status === "INVALID" ? 1 : 0),
  );

  if (value == null || ui == null) {
    return null;
  }

  const changeOrganization = async (orgId: OrganizationId | null) => {
    if (orgId === latestOrganizationRef.current) {
      return;
    }
    latestOrganizationRef.current = orgId;
    setValue((v) => (v ? { ...v, organizationId: orgId, collectionIds: [] } : v));
    const collections = await loadCollections(orgId, []);
    // Match Angular's concatMap semantics: an earlier policy lookup must not overwrite a newer
    // ownership selection when the requests resolve out of order.
    if (latestOrganizationRef.current !== orgId) {
      return;
    }
    const state = formState(orgId, ui.organizations, false);
    setUi((u) =>
      u
        ? {
            ...u,
            collectionOptions: collections.options,
            showCollections: collections.show,
            ...state,
          }
        : u,
    );
    setValue((v) => (v ? { ...v, collectionIds: collections.selection } : v));
  };

  const showOwnershipField = computeShowOwnership(config, originalCipherView, ui.organizations);
  const orgDisabled = ui.organizationIdDisabled || ui.partialEdit;
  const showPersonal = computeShowPersonalOwnershipOption(
    config,
    orgDisabled,
    value.organizationId,
  );
  const ownerItems = [
    ...(showPersonal
      ? [
          vfo1
            ? {
                value: null as OrganizationId | null,
                label: t("myVault"),
                description: email,
                iconTile: personalTile as unknown as IconTileOptions,
              }
            : { value: null as OrganizationId | null, label: email },
        ]
      : []),
    ...ui.organizations.map((org) => ({
      value: org.id as OrganizationId,
      label: org.name,
      iconTile: vfo1 ? (orgIconTile(org.productTierType) as unknown as IconTileOptions) : undefined,
    })),
  ];
  const folderItems = config.folders.map((folder) => ({
    value: folder.id ?? null,
    label: folder.name,
  }));
  const readOnlyNames = ui.readOnlyCollections.map((c) => c.name);
  const showArchiveBadge =
    !!originalCipherView?.isArchived && platform.getClientType() === ClientType.Desktop;

  return (
    <section className="tw-mb-5 bit-compact:tw-mb-4">
      <SectionHeader
        end={
          !config.hideIndividualVaultFields ? (
            <IconButton
              type="button"
              size="small"
              icon={value.favorite ? "bwi-star-f" : "bwi-star"}
              role="checkbox"
              aria-checked={value.favorite}
              label={t("favorite")}
              disabled={ui.favoriteDisabled}
              onClick={() => setValue((v) => (v ? { ...v, favorite: !v.favorite } : v))}
            />
          ) : undefined
        }
      >
        <Typography as="h2" variant="h6">
          {t("itemDetails")}
        </Typography>
        {showArchiveBadge && <ChipAction label={t("archived")} />}
      </SectionHeader>
      <Card>
        <FormField label={t("itemName")} control={name.state}>
          <Input
            value={value.name}
            disabled={nameDisabled}
            onBlur={name.markAsTouched}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              const next = event.currentTarget.value;
              setValue((v) => (v ? { ...v, name: next } : v));
            }}
          />
        </FormField>
        {showOwnershipField && (
          <FormField label={t(vfo1 ? "vault" : "owner")}>
            <Select<OrganizationId>
              items={ownerItems}
              value={value.organizationId}
              disabled={orgDisabled}
              onChange={(orgId) => {
                void changeOrganization(orgId ?? null);
              }}
            />
          </FormField>
        )}
        {ui.showCollections && (
          <FormField
            className="tw-w-full"
            label={t(vfo1 ? "sharedFolders" : "collections")}
            control={collectionsControl.state}
            disableMargin={!!config.hideIndividualVaultFields}
            hint={
              readOnlyNames.length > 0 ? (
                <Hint data-testid="view-only-hint">
                  {t("cannotRemoveViewOnlyCollections", readOnlyNames.join(", "))}
                </Hint>
              ) : undefined
            }
          >
            <MultiSelect
              className="tw-w-full"
              baseItems={ui.collectionOptions}
              value={value.collectionIds}
              disabled={collectionsDisabled}
              onBlur={collectionsControl.markAsTouched}
              onChange={(items) => setValue((v) => (v ? { ...v, collectionIds: items } : v))}
            />
          </FormField>
        )}
        {!config.hideIndividualVaultFields && (
          <FormField label={t(vfo1 ? "myFolders" : "folder")} disableMargin>
            <Select<string>
              items={folderItems}
              value={value.folderId}
              disabled={formDisabled}
              onChange={(folderId) =>
                setValue((v) => (v ? { ...v, folderId: folderId ?? null } : v))
              }
            />
          </FormField>
        )}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Additional options + custom fields
// ---------------------------------------------------------------------------------------------

let nextCustomFieldRowKey = 0;
const customFieldRowKey = () => nextCustomFieldRowKey++;

/** React port of `vault-additional-options-section` (hosts `vault-custom-fields`). */
export function AdditionalOptionsSection({
  disableSectionMargin = false,
}: {
  disableSectionMargin?: boolean;
}) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const reprompt = usePasswordReprompt();
  const [repromptEnabled, setRepromptEnabled] = useState(false);
  const partialEdit = container.config.mode === "partial-edit";
  const [value, setValue] = useState(() => {
    const prefill = container.getInitialCipherView();
    return {
      notes: prefill?.notes ?? null,
      reprompt: prefill?.reprompt === CipherRepromptType.Password,
    };
  });
  const [hasCustomFields, setHasCustomFields] = useState(false);
  const [addFieldRequest, setAddFieldRequest] = useState(0);
  const disabled = partialEdit || container.formDisabled;

  useEffect(() => {
    let cancelled = false;
    void reprompt.enabled().then((enabled) => {
      if (!cancelled) {
        setRepromptEnabled(enabled);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [reprompt]);

  const first = useRef(true);
  useEffect(() => {
    // Angular's `patchValue` in `ngOnInit` emits only when a prefill cipher exists.
    if (first.current) {
      first.current = false;
      if (!container.getInitialCipherView()) {
        return;
      }
    }
    container.patchCipher((cipher) => patchAdditionalOptions(cipher, value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <>
      <section
        className={
          disableSectionMargin && !hasCustomFields ? "tw-mb-0" : "tw-mb-5 bit-compact:tw-mb-4"
        }
      >
        <SectionHeader>
          <Typography as="h2" variant="h6">
            {t("additionalOptions")}
          </Typography>
        </SectionHeader>
        <Card>
          <FormField label={t("notes")}>
            <Input
              as="textarea"
              rows={5}
              value={value.notes ?? ""}
              disabled={disabled}
              onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
                const notes = event.currentTarget.value;
                setValue((v) => ({ ...v, notes }));
              }}
            />
          </FormField>
          {repromptEnabled && (
            <FormControl label={t("passwordPrompt")} disableMargin={hasCustomFields || partialEdit}>
              <Checkbox
                checked={value.reprompt}
                disabled={disabled}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setValue((v) => ({ ...v, reprompt: checked }));
                }}
              />
            </FormControl>
          )}
          {!hasCustomFields && !partialEdit && !container.formDisabled && (
            <Link
              as="button"
              type="button"
              linkType="primary"
              startIcon="bwi-plus"
              onClick={() => setAddFieldRequest((n) => n + 1)}
            >
              {t("addField")}
            </Link>
          )}
        </Card>
      </section>
      <CustomFieldsSection
        disableSectionMargin={disableSectionMargin}
        addFieldRequest={addFieldRequest}
        onNumberOfFieldsChange={(count) => setHasCustomFields(count > 0)}
      />
    </>
  );
}

export type AddEditCustomFieldDialogData = {
  addField: (type: FieldType, label: string) => void;
  updateLabel: (index: number, label: string) => void;
  removeField: (index: number) => void;
  cipherType: CipherType;
  editLabelConfig?: { index: number; label: string };
  disallowHiddenField?: boolean;
};

/** React port of `vault-add-edit-custom-field-dialog`. */
export function AddEditCustomFieldDialog() {
  const { t } = useI18n();
  const data = useDialogData<AddEditCustomFieldDialogData>();
  const ref = useDialogRef();
  const variant = data.editLabelConfig ? "edit" : "add";
  const typeOptions = useMemo(
    () => customFieldTypeOptions(data.cipherType, !!data.disallowHiddenField, t),
    [data.cipherType, data.disallowHiddenField, t],
  );
  // Angular's control starts at `FieldType.Text`, even when that option is filtered out.
  const [type, setType] = useState<FieldType>(FieldType.Text);
  const [label, setLabel] = useState(data.editLabelConfig?.label ?? "");
  const labelControl = useControlState({ value: label, validators: [Validators.required] });
  const invalid = labelControl.state.status === "INVALID";

  const submit = () => {
    if (invalid) {
      return;
    }
    if (variant === "add") {
      data.addField(type, label);
    } else {
      data.updateLabel(data.editLabelConfig!.index, label);
    }
  };

  return (
    <SubmitForm noValidate onSubmit={submit}>
      <Dialog
        title={t(variant === "add" ? "addField" : "editField")}
        footer={
          <>
            <Button buttonType="primary" type="submit" disabled={invalid}>
              {t(variant === "add" ? "add" : "save")}
            </Button>
            <Button
              buttonType="secondary"
              type="button"
              onClick={() => {
                void ref.close();
              }}
            >
              {t("cancel")}
            </Button>
            {variant === "edit" && (
              <IconButton
                type="button"
                buttonType="dangerGhost"
                className="tw-ml-auto"
                icon="bwi-trash"
                label={t("deleteCustomField", label)}
                onClick={() => data.removeField(data.editLabelConfig!.index)}
              />
            )}
          </>
        }
      >
        {variant === "add" && (
          <FormField
            controlId="fieldType"
            label={t("fieldType")}
            hint={customFieldTypeHint(type, t)}
          >
            <Select<FieldType>
              items={typeOptions.map((o) => ({ value: o.value, label: o.name }))}
              value={type}
              onChange={(next) => setType(next ?? FieldType.Text)}
            />
          </FormField>
        )}
        <FormField
          controlId="fieldLabel"
          label={t("fieldLabel")}
          control={labelControl.state}
          disableMargin
          hint={type === FieldType.Linked ? t("linkedFieldLabelHelpText") : undefined}
        >
          <Input
            type="text"
            value={label}
            onBlur={labelControl.markAsTouched}
            onChange={(event: ChangeEvent<HTMLInputElement>) => setLabel(event.currentTarget.value)}
          />
        </FormField>
      </Dialog>
    </SubmitForm>
  );
}

/** React port of `vault-custom-fields`. Reordering uses the keyboard handle (and drag). */
export function CustomFieldsSection({
  disableSectionMargin = false,
  addFieldRequest = 0,
  onNumberOfFieldsChange,
}: {
  disableSectionMargin?: boolean;
  /** Each increase opens the add-field dialog (`AdditionalOptions.addCustomField()`). */
  addFieldRequest?: number;
  onNumberOfFieldsChange?: (count: number) => void;
}) {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const { config, originalCipherView } = container;
  const dialogs = useService(DialogService);
  const events = useService(EventCollectionService);
  const partialEdit = config.mode === "partial-edit";
  const parentDisabled = container.formDisabled;
  const linked = useMemo(
    () => computeLinkedFieldOptions(config.cipherType, t),
    [config.cipherType, t],
  );
  type CustomFieldRow = CustomField & { reactKey: number };
  const [fields, setFields] = useState<CustomFieldRow[]>(() =>
    customFieldsFromCipher(container.getInitialCipherView(), originalCipherView).map((field) => ({
      ...field,
      reactKey: customFieldRowKey(),
    })),
  );
  const dialogRef = useRef<{ close: () => unknown } | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const focusNew = useRef(false);

  const first = useRef(true);
  useEffect(() => {
    // Angular emits once per pushed field during `ngOnInit`; an empty cipher emits nothing.
    if (first.current) {
      first.current = false;
      if (fields.length === 0) {
        return;
      }
    }
    onNumberOfFieldsChange?.(fields.length);
    container.patchCipher((cipher) => {
      cipher.fields = fieldViews(fields);
      return cipher;
    });
    if (focusNew.current) {
      focusNew.current = false;
      const rows = rowsRef.current?.querySelectorAll<HTMLDivElement>("[data-custom-field-row]");
      const last = rows?.[rows.length - 1];
      const input = last?.querySelector<HTMLInputElement>("input");
      const label = last?.querySelector("label")?.textContent?.trim() ?? "";
      void announce(t("fieldAdded", label), "polite").then(() => input?.focus());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fields]);

  const openDialog = (editLabelConfig?: { index: number; label: string }) => {
    const { cipherType, mode, originalCipher } = config;
    dialogRef.current = dialogs.open<unknown, AddEditCustomFieldDialogData>(
      AddEditCustomFieldDialog,
      {
        data: {
          addField: (type, label) => {
            void dialogRef.current?.close();
            focusNew.current = true;
            setFields((f) => [
              ...f,
              { ...newCustomField(type, label, linked), reactKey: customFieldRowKey() },
            ]);
          },
          updateLabel: (index, label) => {
            setFields((f) =>
              f.map((field, i) => (i === index ? { ...field, name: label } : field)),
            );
            void dialogRef.current?.close();
          },
          removeField: (index) => {
            setFields((f) => f.filter((_, i) => i !== index));
            void dialogRef.current?.close();
          },
          cipherType,
          editLabelConfig,
          disallowHiddenField: mode === "edit" && !originalCipher.viewPassword,
        },
      },
    );
  };

  const requestSeen = useRef(addFieldRequest);
  useEffect(() => {
    if (addFieldRequest !== requestSeen.current) {
      requestSeen.current = addFieldRequest;
      openDialog();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addFieldRequest]);

  const update = (index: number, patch: Partial<CustomField>) =>
    setFields((f) => f.map((field, i) => (i === index ? { ...field, ...patch } : field)));

  const handleKeyDown = async (
    event: KeyboardEvent<HTMLButtonElement>,
    label: string,
    i: number,
  ) => {
    const count = fields.length;
    const target = event.currentTarget;
    if (event.key === "ArrowUp" && i !== 0) {
      event.preventDefault();
      setFields((f) => moveField(f, i, i - 1));
      await announce(t("reorderFieldUp", label, i, count), "assertive");
      setTimeout(() => target.focus());
    }
    if (event.key === "ArrowDown" && i !== count - 1) {
      event.preventDefault();
      setFields((f) => moveField(f, i, i + 1));
      await announce(t("reorderFieldDown", label, i + 2, count), "assertive");
    }
  };

  const dragFrom = useRef<number | null>(null);

  const logHiddenEvent = async (visible: boolean) => {
    const { mode, originalCipher } = config;
    if (visible && (mode === "edit" || mode === "partial-edit")) {
      await events.collect(
        EventType.Cipher_ClientToggledHiddenFieldVisible,
        originalCipher.id,
        false,
        originalCipher.organizationId,
      );
    }
  };

  if (fields.length === 0) {
    return null;
  }

  const fieldDisabled = (field: CustomField) =>
    partialEdit || parentDisabled || !!field.valueDisabled;

  return (
    <section className={disableSectionMargin ? "tw-mb-0" : "tw-mb-5 bit-compact:tw-mb-4"}>
      <SectionHeader>
        <Typography as="h2" variant="h6">
          {t("customFields")}
        </Typography>
      </SectionHeader>
      <Card data-testid="custom-fields">
        <div ref={rowsRef}>
          {fields.map((field, i) => {
            const editable = canEditField(field.type, partialEdit, originalCipherView);
            const draggable = editable && fields.length > 1;
            return (
              <div
                key={field.reactKey}
                data-custom-field-row=""
                data-testid={field.name + "-entry"}
                className={
                  "tw-flex tw-p-3 -tw-mx-3 tw-gap-4 tw-bg-background tw-rounded-lg first:-tw-mt-3 last-of-type:tw-mb-0" +
                  (field.type === FieldType.Boolean ? " tw-items-center" : "")
                }
                draggable={draggable}
                onDragStart={() => {
                  dragFrom.current = i;
                }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={() => {
                  if (dragFrom.current != null && dragFrom.current !== i) {
                    const from = dragFrom.current;
                    setFields((f) => moveField(f, from, i));
                  }
                  dragFrom.current = null;
                }}
              >
                {field.type === FieldType.Text && (
                  <FormField className="tw-flex-1" label={field.name} disableMargin>
                    <Input
                      data-testid="custom-text-field"
                      value={(field.value as string) ?? ""}
                      disabled={fieldDisabled(field)}
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        update(i, { value: e.currentTarget.value })
                      }
                    />
                  </FormField>
                )}
                {field.type === FieldType.Hidden && (
                  <FormField
                    className="tw-flex-1"
                    label={field.name}
                    disableMargin
                    suffix={
                      canViewFieldPassword(field, originalCipherView) ? (
                        <PasswordInputToggle
                          data-testid="visibility-for-custom-hidden-field"
                          onToggledChange={(visible) => void logHiddenEvent(visible)}
                        />
                      ) : undefined
                    }
                  >
                    <Input
                      type="password"
                      className="tw-font-mono"
                      data-testid="custom-hidden-field"
                      value={(field.value as string) ?? ""}
                      disabled={fieldDisabled(field)}
                      onChange={(e: ChangeEvent<HTMLInputElement>) =>
                        update(i, { value: e.currentTarget.value })
                      }
                    />
                  </FormField>
                )}
                {field.type === FieldType.Boolean && (
                  <FormControl className="tw-flex-1" label={field.name} disableMargin>
                    <Checkbox
                      data-testid="custom-boolean-field"
                      checked={!!field.value}
                      disabled={fieldDisabled(field)}
                      onChange={(e) => update(i, { value: e.currentTarget.checked })}
                    />
                  </FormControl>
                )}
                {field.type === FieldType.Linked && (
                  <FormField className="tw-flex-1" label={field.name} disableMargin>
                    <Select
                      data-testid="custom-linked-field"
                      items={linked.map((o) => ({ value: o.value, label: o.name }))}
                      value={field.linkedId}
                      disabled={partialEdit || parentDisabled}
                      onChange={(linkedId) => update(i, { linkedId: linkedId ?? null })}
                    />
                  </FormField>
                )}
                {editable && (
                  <IconButton
                    type="button"
                    icon="bwi-pencil-square"
                    className="tw-self-center tw-mt-2"
                    data-testid="edit-custom-field-button"
                    label={t("editFieldLabel", field.name)}
                    disabled={parentDisabled}
                    onClick={() => openDialog({ index: i, label: field.name })}
                  />
                )}
                {editable && fields.length > 1 && (
                  <IconButton
                    role="application"
                    type="button"
                    icon="bwi-drag-and-drop"
                    className="tw-self-center tw-mt-2"
                    data-testid="reorder-toggle-button"
                    label={t("reorderToggleButton", field.name)}
                    disabled={parentDisabled}
                    onKeyDown={(e) => void handleKeyDown(e, field.name, i)}
                  />
                )}
              </div>
            );
          })}
        </div>
        {!partialEdit && !parentDisabled && (
          <Link
            as="button"
            type="button"
            linkType="primary"
            startIcon="bwi-plus"
            data-testid="add-field-button"
            onClick={() => openDialog()}
          >
            {t("addField")}
          </Link>
        )}
      </Card>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------
// Date field group
// ---------------------------------------------------------------------------------------------

export type DateFieldGroupProps = {
  monthLabel?: string;
  dayLabel?: string;
  yearLabel?: string;
  /** `YYYY-MM-DD` (unpadded accepted), or empty. */
  value?: string | null;
  /** The combined date, `undefined` while empty or incomplete. */
  onChange?: (value: string | undefined) => void;
  disabled?: boolean;
  /** Reports `{ invalidDate, fieldCount }` or `null` (the `NG_VALIDATORS` result). */
  onValidityChange?: (error: { invalidDate: true; fieldCount: number } | null) => void;
  /** A form-level `markAllAsTouched` counter. */
  touchAllVersion?: number;
};

/** React port of `vault-date-field-group` (a `ControlValueAccessor` + `Validator`). */
export function DateFieldGroup({
  monthLabel = "",
  dayLabel = "",
  yearLabel = "",
  value,
  onChange,
  disabled = false,
  onValidityChange,
  touchAllVersion = 0,
}: DateFieldGroupProps) {
  const { t } = useI18n();
  const months = useMemo(() => monthOptions(t), [t]);
  const [parts, setParts] = useState<DateParts>(() => parseDateParts(value));
  const [touched, setTouched] = useState(false);
  const groupRef = useRef<HTMLDivElement>(null);
  const lastEmitted = useRef<string | undefined>(undefined);

  // `writeValue`: an outside value that differs from what we emitted resets the parts.
  useEffect(() => {
    if ((value || undefined) !== lastEmitted.current) {
      setParts(parseDateParts(value));
      lastEmitted.current = value || undefined;
    }
  }, [value]);

  const [seenTouchAll, setSeenTouchAll] = useState(touchAllVersion);
  if (seenTouchAll !== touchAllVersion) {
    setSeenTouchAll(touchAllVersion);
    setTouched(true);
  }

  const validity = disabled ? null : validateDate(parts);
  const validityKey = JSON.stringify(validity);
  useEffect(() => {
    onValidityChange?.(validity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validityKey]);

  const set = (patch: Partial<DateParts>) => {
    const next = { ...parts, ...patch };
    setParts(next);
    const combined = combineDate(next);
    lastEmitted.current = combined;
    onChange?.(combined);
  };
  const errors = datePartErrors(parts, touched, t);
  const errorState = (message: string | undefined) => ({
    status: message ? ("INVALID" as const) : ("VALID" as const),
    touched: true,
    dirty: false,
    errors: message ? { message: { message } } : null,
    required: false,
    requiredTrue: false,
  });
  const digits = (raw: string) => raw.replace(/\D/g, "");

  return (
    <div
      ref={groupRef}
      className="tw-flex tw-flex-wrap tw-gap-1"
      onBlur={(event) => {
        if (groupRef.current?.contains(event.relatedTarget as Node)) {
          return;
        }
        setTouched(true);
      }}
    >
      <FormField className="tw-flex-1" label={monthLabel} control={errorState(errors.month)}>
        <Select<string>
          items={months.map((m) => ({ value: m.value, label: m.name }))}
          value={parts.month}
          disabled={disabled}
          onChange={(month) => set({ month: month ?? "" })}
        />
      </FormField>
      <FormField className="tw-flex-1" label={dayLabel} control={errorState(errors.day)}>
        <Input
          type="text"
          inputMode="numeric"
          maxLength={2}
          value={parts.day}
          disabled={disabled}
          onChange={(e: ChangeEvent<HTMLInputElement>) =>
            set({ day: digits(e.currentTarget.value) })
          }
        />
      </FormField>
      <FormField className="tw-flex-1" label={yearLabel} control={errorState(errors.year)}>
        <Input
          type="text"
          inputMode="numeric"
          maxLength={4}
          value={parts.year}
          disabled={disabled}
          onChange={(e: ChangeEvent<HTMLInputElement>) =>
            set({ year: digits(e.currentTarget.value) })
          }
        />
      </FormField>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Generator slot
// ---------------------------------------------------------------------------------------------

export type CipherFormGeneratorRenderProps = {
  type: "password" | "username";
  uri?: string;
  disableMargin: boolean;
  onGenerated: (credential: string) => void;
  onAlgorithm: (algorithm: AlgorithmInfo) => void;
};

/**
 * The React generator (u13) lives in `apps/web`, which `libs/vault` cannot import. The web host
 * provides it through this context; `CipherFormGenerator` renders nothing without it.
 */
const GeneratorRendererContext = createContext<
  ((props: CipherFormGeneratorRenderProps) => ReactNode) | null
>(null);

export const CipherFormGeneratorProvider = GeneratorRendererContext.Provider;

/** React port of `vault-cipher-form-generator`. */
export function CipherFormGenerator({
  type,
  uri = "",
  disableMargin = false,
  onValueGenerated,
  onAlgorithmSelected,
}: {
  type: "password" | "username";
  uri?: string;
  disableMargin?: boolean;
  onValueGenerated?: (value: string) => void;
  onAlgorithmSelected?: (algorithm: AlgorithmInfo) => void;
}) {
  const render = useContext(GeneratorRendererContext);
  if (!render) {
    return null;
  }
  return (
    <>
      {render({
        type,
        uri,
        disableMargin,
        onGenerated: (credential) => onValueGenerated?.(credential),
        onAlgorithm: (algorithm) => onAlgorithmSelected?.(algorithm),
      })}
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// New item nudge
// ---------------------------------------------------------------------------------------------

function nudgeTypeFor(cipherType: CipherType | null): NudgeType | null {
  switch (cipherType) {
    case CipherType.Login:
      return NudgeType.NewLoginItemStatus;
    case CipherType.Card:
      return NudgeType.NewCardItemStatus;
    case CipherType.Identity:
      return NudgeType.NewIdentityItemStatus;
    case CipherType.SecureNote:
      return NudgeType.NewNoteItemStatus;
    case CipherType.SshKey:
      return NudgeType.NewSshItemStatus;
    default:
      return null;
  }
}

/** React port of `vault-new-item-nudge`. */
export function NewItemNudge({ configType }: { configType: CipherType | null }) {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const nudges = useService(NudgesService);
  const [dismissed, setDismissed] = useState(false);
  const nudgeType = nudgeTypeFor(configType);
  const show$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          nudgeType ? nudges.showNudgeSpotlight$(nudgeType, userId) : of(false),
        ),
      ),
    [accounts, nudges, nudgeType],
  );
  const show = useObservable(show$, false);
  const copy = nudgeCopy(configType, t);
  if (!show || dismissed || !copy) {
    return null;
  }
  const dismiss = async () => {
    const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
    if (nudgeType && userId) {
      await nudges.dismissNudge(nudgeType, userId);
      setDismissed(true);
    }
  };
  return (
    <Callout title={copy.title} icon={null} onDismiss={() => void dismiss()}>
      {copy.body}
      {copy.bodyBold && <strong>{copy.bodyBold}</strong>}
      {copy.bodySuffix && <> {copy.bodySuffix}</>}
      {copy.linkUrl && (
        <a
          href={copy.linkUrl}
          className="tw-text-primary-600 tw-font-medium"
          target="_blank"
          rel="noopener noreferrer"
        >
          {copy.linkText}
        </a>
      )}
    </Callout>
  );
}
