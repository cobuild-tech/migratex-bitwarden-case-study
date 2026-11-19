import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, map, switchMap } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { getById } from "@bitwarden/common/platform/misc/rxjs-operators";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { isGuid } from "@bitwarden/guid";
import {
  Badge,
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Card,
  Checkbox,
  Container,
  DialogService,
  ErrorSummary,
  FormControl,
  FormField,
  Input,
  Link,
  MultiSelect,
  Section,
  SectionHeader,
  Select,
  SelectItemView,
  SelectOption,
  Spinner,
  ToastService,
  Typography,
  ValidatorFn,
  Validators,
  useAutofocus,
  useBitField,
  useBitForm,
  useControlState,
} from "@bitwarden/react-components";
import {
  useI18n,
  useNavigate,
  useObservable,
  useParams,
  useQueryParams,
  useService,
} from "@bitwarden/react-core";
import { WebHeader } from "@bitwarden/web-vault/react/web-header";

import {
  AccessCondition,
  AccessRuleErrorField,
  AccessRuleErrorOutcome,
  AccessRuleId,
  AccessRuleSdkService,
  AccessRuleView,
  ACCESS_RULE_DESCRIPTION_MAX_LENGTH,
  ACCESS_RULE_DURATION_PRESETS,
  ACCESS_RULE_NAME_MAX_LENGTH,
  accessRuleDeleteConfirmOptions,
  accessRuleErrorMessageKey,
  accessRuleToFormValue,
  classifyAccessRuleError,
  conflictingCollectionIds,
  DEFAULT_MAX_EXTENSION_DURATION_SECONDS,
  EXTENSION_DURATION_OPTIONS,
  formValueToRequest,
  isAccessRuleNotFound,
  isIpAllowlist,
  isKnownAccessCondition,
  NO_DURATION_CAP,
  resolveCollectionNames,
  snapToNearestAccessRuleDuration,
} from "../..";
import { GovernedCollectionsService } from "../../services/governed-collections.service";
import { useUnsavedChanges } from "../../use-unsaved-changes.react";
import { ACCESS_RULE_TEMPLATES } from "../access-rule-templates";

import { CidrValidationService } from "./ip-allowlist/cidr-validation.service";
import {
  anyRowInvalid,
  CidrRow,
  cidrArrayErrors,
  cidrRow,
  IpAllowlistEditor,
} from "./ip-allowlist/ip-allowlist-editor.react";

type FormValues = {
  name: string;
  description: string;
  collections: SelectItemView[];
  defaultLeaseDurationSeconds: number;
  maxLeaseDurationSeconds: number;
  singleActiveLease: boolean;
  enabled: boolean;
  allowsExtensions: boolean;
  maxExtensionDurationSeconds: number;
  humanApprovalEnabled: boolean;
  ipAllowlistEnabled: boolean;
  ipAllowlistCidrs: CidrRow[];
};

const initialValues = (): FormValues => ({
  name: "",
  description: "",
  collections: [],
  defaultLeaseDurationSeconds: snapToNearestAccessRuleDuration(undefined),
  maxLeaseDurationSeconds: NO_DURATION_CAP,
  singleActiveLease: false,
  enabled: true,
  allowsExtensions: false,
  maxExtensionDurationSeconds: DEFAULT_MAX_EXTENSION_DURATION_SECONDS,
  humanApprovalEnabled: false,
  ipAllowlistEnabled: false,
  ipAllowlistCidrs: [],
});

/**
 * `coupleDurationBounds` on a load: `patchValue` writes the default first (the max is still
 * uncapped, so nothing moves), then the max, whose subscription lowers the default to it.
 */
function coupleLoadedDurations(value: FormValues): FormValues {
  const max = value.maxLeaseDurationSeconds;
  return max !== NO_DURATION_CAP && max < value.defaultLeaseDurationSeconds
    ? { ...value, defaultLeaseDurationSeconds: max }
    : value;
}

type ServerErrors = Partial<Record<AccessRuleErrorField, string>>;

function toCollectionOption(c: { id: string; name: string }): SelectItemView {
  return { id: c.id, listName: c.name, labelName: c.name, icon: "bwi-collection-shared" };
}

/** React port of `AccessRuleEditComponent`: creates or edits an access rule. */
export function AccessRuleEditPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const params = useParams();
  const queryParams = useQueryParams();
  const pamApi = useService(AccessRuleSdkService);
  const toastService = useService(ToastService);
  const dialogService = useService(DialogService);
  const accountService = useService(AccountService);
  const collectionAdminService = useService(CollectionAdminService);
  const governedCollections = useService(GovernedCollectionsService);
  const organizationService = useService(OrganizationService);
  const cidrValidation = useService(CidrValidationService);

  const organizationId = params.organizationId as OrganizationId;
  const accessRuleId = params.accessRuleId as unknown as AccessRuleId | undefined;
  const editing = accessRuleId != null;
  /** Presence of `renaming` (set by the list's "Make a copy") focuses the name field. */
  const renaming = queryParams.renaming != null;

  const [existing, setExisting] = useState<AccessRuleView | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveError, setSaveError] = useState<AccessRuleErrorOutcome | null>(null);
  const [serverErrors, setServerErrors] = useState<ServerErrors>({});
  const [unknownConditions, setUnknownConditions] = useState<AccessCondition[]>([]);
  const [allCollections, setAllCollections] = useState<{ id: string; name: string }[]>([]);
  const [allCollectionsLoading, setAllCollectionsLoading] = useState(true);
  const [cidrsTouched, setCidrsTouched] = useState(false);
  const [touchAllVersion, setTouchAllVersion] = useState(0);

  // Angular's `FormGroup.dirty`: set by user edits only, and sticky until `markAsPristine`.
  const dirtyRef = useRef(false);
  const markDirty = () => {
    dirtyRef.current = true;
  };
  useUnsavedChanges(() => dirtyRef.current);

  const form = useBitForm<FormValues>({ defaultValues: initialValues(), mode: "onChange" });
  const values = form.watch();

  /**
   * `setErrors({ serverError })` replaces a control's other errors until it is next edited, so
   * while one is set it is the field's only error.
   */
  const withServerError = (
    field: AccessRuleErrorField,
    validators: ValidatorFn[],
  ): ValidatorFn[] =>
    serverErrors[field] != null
      ? [() => ({ serverError: { message: serverErrors[field] } })]
      : validators;

  const clearServerError = (field: AccessRuleErrorField) => {
    if (serverErrors[field] != null) {
      setServerErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const name = useBitField({
    control: form.control,
    name: "name",
    validators: withServerError("name", [
      Validators.required,
      Validators.maxLength(ACCESS_RULE_NAME_MAX_LENGTH),
    ]),
  });
  const description = useBitField({
    control: form.control,
    name: "description",
    validators: [Validators.maxLength(ACCESS_RULE_DESCRIPTION_MAX_LENGTH)],
  });
  const collections = useBitField({
    control: form.control,
    name: "collections",
    validators: withServerError("collections", [Validators.required]),
  });
  const defaultDuration = useBitField({
    control: form.control,
    name: "defaultLeaseDurationSeconds",
    validators: [Validators.required],
  });
  const maxDuration = useBitField({ control: form.control, name: "maxLeaseDurationSeconds" });
  const singleActiveLease = useBitField({ control: form.control, name: "singleActiveLease" });
  const enabled = useBitField({ control: form.control, name: "enabled" });
  const allowsExtensions = useBitField({ control: form.control, name: "allowsExtensions" });
  const maxExtension = useBitField({
    control: form.control,
    name: "maxExtensionDurationSeconds",
    validators: withServerError("maxExtensionDurationSeconds", []),
  });
  const humanApproval = useBitField({ control: form.control, name: "humanApprovalEnabled" });
  const ipAllowlistEnabled = useBitField({ control: form.control, name: "ipAllowlistEnabled" });

  // The CIDR array: disabled (no errors) while the condition is off, as `coupleIpAllowlistEnabled`.
  const cidrRows = values.ipAllowlistCidrs;
  const cidrsState = useControlState({
    value: cidrRows,
    validators: [({ value }) => cidrArrayErrors(value as CidrRow[])],
    disabled: !values.ipAllowlistEnabled,
    touchAllVersion,
  }).state;
  const cidrsControl = { ...cidrsState, touched: cidrsState.touched || cidrsTouched };

  const nameRef = useRef<HTMLInputElement>(null);
  useAutofocus(nameRef, renaming && !loading);

  // `bit-callout` isn't a live region and sits above Save; move focus so a failed save is noticed.
  useEffect(() => {
    if (saveError != null) {
      document.getElementById("access-rule-edit_callout_save-error")?.focus();
    }
  }, [saveError]);

  const canAccessEventLogs = useObservable(
    useMemo(
      () =>
        accountService.activeAccount$.pipe(
          getUserId,
          switchMap((userId) => organizationService.organizations$(userId)),
          getById(organizationId),
          map((organization) => organization?.canAccessEventLogs ?? false),
        ),
      [accountService, organizationService, organizationId],
    ),
    false,
  );

  /** Collections another rule claims (disabled rules included); undefined until read. */
  const governedCollectionIds = useObservable<Set<string> | undefined>(
    useMemo(
      () =>
        governedCollections
          .rules$(organizationId)
          .pipe(
            map(
              (rules) =>
                new Set(
                  rules
                    .filter((rule) => rule.id !== accessRuleId)
                    .flatMap((rule) => rule.collections.map(uuidAsString)),
                ),
            ),
          ),
      [governedCollections, organizationId, accessRuleId],
    ),
    undefined,
  );

  const collectionsLoading = allCollectionsLoading || governedCollectionIds === undefined;

  /** Keeps selected collections, since dropping one would remove it from the rule on save. */
  const collectionOptions = useMemo(() => {
    const selectedIds = new Set(values.collections.map((c) => c.id));
    return allCollections
      .filter((c) => selectedIds.has(c.id) || !governedCollectionIds?.has(c.id))
      .map(toCollectionOption);
  }, [allCollections, governedCollectionIds, values.collections]);

  const navigateToList = useCallback(() => {
    // An exit the admin already agreed to; the guard must not ask a second time.
    dirtyRef.current = false;
    return navigate([".."], { relative: true });
  }, [navigate]);

  // initialize(): runs once per page, as the Angular constructor did.
  useEffect(() => {
    let cancelled = false;

    const ruleNotFound = async (): Promise<null> => {
      toastService.showToast({ variant: "error", message: t("pamAccessRuleNotFound") });
      await navigateToList();
      return null;
    };

    const loadRule = async (): Promise<AccessRuleView | null> => {
      if (!isGuid(uuidAsString(accessRuleId!))) {
        return await ruleNotFound();
      }
      try {
        return await pamApi.getAccessRule(organizationId, accessRuleId!);
      } catch (e) {
        if (isAccessRuleNotFound(e)) {
          return await ruleNotFound();
        }
        toastService.showToast({ variant: "error", message: t(accessRuleErrorMessageKey(e)) });
        await navigateToList();
        return null;
      }
    };

    const loadCollections = async (rule: AccessRuleView | null) => {
      try {
        const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
        const views = await firstValueFrom(
          collectionAdminService.collectionAdminViews$(organizationId, userId),
        );
        if (cancelled) {
          return;
        }
        const all = views.map((c) => ({ id: c.id, name: c.name }));
        setAllCollections(all);
        // Unfiltered, so a stale governed read can't drop one of this rule's own collections.
        const optionsById = new Map(
          all.map((c): [string, SelectItemView] => [c.id, toCollectionOption(c)]),
        );
        const selected = (rule?.collections ?? [])
          .map((id) => optionsById.get(uuidAsString(id)))
          .filter((c): c is SelectItemView => c != null);
        // Programmatic, as `setValue`: not a user edit (`dirtyRef` tracks only user changes).
        form.setValue("collections", selected);
      } catch {
        if (!cancelled) {
          toastService.showToast({
            variant: "error",
            message: t("pamAccessRuleCollectionsLoadError"),
          });
        }
      } finally {
        if (!cancelled) {
          setAllCollectionsLoading(false);
        }
      }
    };

    const initialize = async () => {
      let rule: AccessRuleView | null = null;
      try {
        if (editing) {
          rule = await loadRule();
          if (rule == null || cancelled) {
            return;
          }
          setExisting(rule);
          setUnknownConditions(rule.conditions?.filter((c) => !isKnownAccessCondition(c)) ?? []);
          form.reset(
            coupleLoadedDurations({
              ...initialValues(),
              ...accessRuleToFormValue(rule),
              collections: [],
              ipAllowlistCidrs: (rule.conditions?.find(isIpAllowlist)?.cidrs ?? []).map((c) =>
                cidrRow(c),
              ),
            }),
          );
        } else {
          const key = queryParams.template;
          const prefill = ACCESS_RULE_TEMPLATES.find((tpl) => tpl.key === key)?.prefill;
          if (prefill != null) {
            form.reset({
              ...initialValues(),
              name: t(prefill.nameKey),
              defaultLeaseDurationSeconds: snapToNearestAccessRuleDuration(
                prefill.defaultLeaseDurationSeconds,
              ),
              humanApprovalEnabled: prefill.humanApprovalEnabled,
              ipAllowlistEnabled: prefill.ipAllowlistEnabled,
            });
          }
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
      if (!cancelled) {
        await loadCollections(rule);
      }
    };

    void initialize();
    return () => {
      cancelled = true;
    };
    // Snapshot params, read once as Angular's `route.snapshot`.
  }, []);

  /** Names the colliding collections, read fresh; empty on a failed or disagreeing read. */
  const fieldSaveErrorMessage = async (messageKey: string): Promise<string> => {
    if (messageKey !== "pamAccessRuleErrorCollectionsGoverned") {
      return t(messageKey);
    }
    let names: string[] = [];
    try {
      const rules = await pamApi.listAccessRules(organizationId);
      const conflicting = conflictingCollectionIds(
        rules,
        form.getValues("collections").map((c) => c.id),
        existing?.id,
      );
      names = resolveCollectionNames(conflicting, allCollections);
    } catch {
      names = [];
    }
    return names.length === 0
      ? t(messageKey)
      : t("pamAccessRuleErrorCollectionsGovernedNamed", names.join(", "));
  };

  const submit = async () => {
    setSaveError(null);
    form.markAllAsTouched();
    setTouchAllVersion((v) => v + 1);
    setCidrsTouched(true);

    const fieldsValid = await form.trigger();
    const current = form.getValues();
    const cidrsInvalid =
      current.ipAllowlistEnabled &&
      (cidrArrayErrors(current.ipAllowlistCidrs) != null ||
        anyRowInvalid(current.ipAllowlistCidrs, (v) => cidrValidation.isValid(v)));
    if (!fieldsValid || cidrsInvalid) {
      return;
    }

    const request = formValueToRequest(
      {
        ...current,
        // A disabled array still contributes through `getRawValue()`.
        ipAllowlistCidrs: current.ipAllowlistCidrs.map((r) => r.value),
      },
      unknownConditions,
    );

    try {
      if (existing != null) {
        await pamApi.updateAccessRule(organizationId, existing.id, request);
        toastService.showToast({ variant: "success", message: t("pamAccessRuleUpdated") });
      } else {
        await pamApi.createAccessRule(organizationId, request);
        toastService.showToast({ variant: "success", message: t("pamAccessRuleCreated") });
      }
      // The write changed which collections are governed.
      governedCollections.invalidate(organizationId);
      await navigateToList();
    } catch (e) {
      const outcome = classifyAccessRuleError(e);
      if (outcome.kind === "mapped" && outcome.field != null) {
        const field = outcome.field;
        const message = await fieldSaveErrorMessage(outcome.messageKey);
        setServerErrors((prev) => ({ ...prev, [field]: message }));
        return;
      }
      setSaveError(outcome);
    }
  };

  /** Leaves through the route's guard, which asks before discarding. */
  const cancel = async () => {
    await navigate([".."], { relative: true });
  };

  const remove = async () => {
    if (existing == null) {
      return;
    }
    const confirmed = await dialogService.openSimpleDialog(
      accessRuleDeleteConfirmOptions(existing.name),
    );
    if (!confirmed) {
      return;
    }
    try {
      await pamApi.deleteAccessRule(organizationId, existing.id);
      toastService.showToast({ variant: "success", message: t("pamAccessRuleDeleted") });
      governedCollections.invalidate(organizationId);
      await navigateToList();
    } catch (e) {
      toastService.showToast({ variant: "error", message: t(accessRuleErrorMessageKey(e)) });
    }
  };

  // Duration coupling (`coupleDurationBounds`): drag the other picker along, silently.
  const changeDefaultDuration = (value: number) => {
    markDirty();
    defaultDuration.field.onChange(value);
    const max = form.getValues("maxLeaseDurationSeconds");
    if (max !== NO_DURATION_CAP && value > max) {
      form.setValue("maxLeaseDurationSeconds", value);
    }
  };
  const changeMaxDuration = (value: number) => {
    markDirty();
    maxDuration.field.onChange(value);
    if (value !== NO_DURATION_CAP && value < form.getValues("defaultLeaseDurationSeconds")) {
      form.setValue("defaultLeaseDurationSeconds", value);
    }
  };

  const checkboxProps = (
    field: ReturnType<typeof useBitField<FormValues, keyof FormValues & string>>,
    id: string,
  ) => ({
    id,
    name: field.field.name,
    checked: field.field.value === true,
    onChange: (e: { target: { checked: boolean } }) => {
      markDirty();
      field.field.onChange(e.target.checked);
    },
    onBlur: field.field.onBlur,
    control: field.control,
  });

  const titleText =
    existing?.name ?? t(editing ? "pamAccessRuleEditTitle" : "pamAccessRuleCreateTitle");

  const saveErrorMessage =
    saveError == null
      ? null
      : t(saveError.kind === "mapped" ? saveError.messageKey : "pamAccessRuleSaveErrorGeneric");

  const listHref = `#/organizations/${organizationId}/pam/access-rules`;

  return (
    <>
      <WebHeader
        title={titleText}
        breadcrumbs={
          <Breadcrumbs showTrailingArrow>
            <Breadcrumb href={listHref}>{t("pamAccessRules")}</Breadcrumb>
          </Breadcrumbs>
        }
        titleSuffix={
          // Inside the h1; reflects the saved rule, not the unsaved Status checkbox.
          <span className="tw-flex tw-h-full tw-items-center">
            {existing != null && (
              <>
                <span className="tw-sr-only">{t("status")}:</span>
                <Badge
                  variant={existing.enabled ? "success" : "subtle"}
                  startIcon={null}
                  id="access-rule-edit_badge_status"
                >
                  {t(existing.enabled ? "on" : "off")}
                </Badge>
              </>
            )}
          </span>
        }
      />

      <Container>
        {loading ? (
          <Spinner />
        ) : (
          <BitForm form={form} onSubmit={submit}>
            {saveError != null && (
              <Callout
                id="access-rule-edit_callout_save-error"
                role="alert"
                tabIndex={-1}
                type="danger"
                title={null}
                accessibleName={t("error")}
              >
                <span className="tw-inline">{saveErrorMessage}</span>
                {saveError.kind === "generic" && (
                  <Link
                    as="button"
                    type="submit"
                    linkType="danger"
                    className="tw-ms-2 tw-font-bold"
                    id="access-rule-edit_button_retry-save"
                  >
                    {t("tryAgain")}
                  </Link>
                )}
              </Callout>
            )}

            <Section>
              <SectionHeader>
                <Typography as="h2" variant="h5">
                  {t("pamAccessRuleGeneralInfoHeading")}
                </Typography>
              </SectionHeader>
              <Card>
                <FormField
                  label={t("pamAccessRuleName")}
                  control={name.control}
                  controlId="access-rule-edit_input_name"
                >
                  <Input
                    {...name.field}
                    ref={nameRef}
                    type="text"
                    placeholder={t("pamAccessRuleNamePlaceholder")}
                    onChange={(e: ChangeEvent<HTMLInputElement>) => {
                      markDirty();
                      clearServerError("name");
                      name.field.onChange(e.target.value);
                    }}
                  />
                </FormField>

                <FormField
                  label={t("pamAccessRuleDescription")}
                  control={description.control}
                  controlId="access-rule-edit_textarea_description"
                >
                  <Input
                    as="textarea"
                    {...description.field}
                    rows={2}
                    onChange={(e: ChangeEvent<HTMLTextAreaElement>) => {
                      markDirty();
                      description.field.onChange(e.target.value);
                    }}
                  />
                </FormField>

                <FormField
                  label={t("pamAccessRuleCollectionsSelect")}
                  control={collections.control}
                  hint={t("pamAccessRuleCollectionsHint")}
                  disableMargin
                >
                  <MultiSelect
                    className="tw-w-full"
                    baseItems={collectionOptions}
                    value={collections.field.value}
                    onChange={(items) => {
                      markDirty();
                      clearServerError("collections");
                      collections.field.onChange(items);
                    }}
                    onBlur={collections.field.onBlur}
                    removeSelectedItems={false}
                    loading={collectionsLoading}
                  />
                </FormField>
              </Card>
            </Section>

            <Section>
              <SectionHeader>
                <Typography as="h2" variant="h5">
                  {t("pamAccessRuleStatusHeading")}
                </Typography>
              </SectionHeader>
              <Card>
                <FormControl
                  label={t("pamAccessRuleActive")}
                  hint={t("pamAccessRuleActiveHint")}
                  disableMargin
                >
                  <Checkbox {...checkboxProps(enabled, "access-rule-edit_checkbox_enabled")} />
                </FormControl>
              </Card>
            </Section>

            <Section>
              <SectionHeader>
                <Typography as="h2" variant="h5">
                  {t("pamAccessRuleAccessDurationHeading")}
                </Typography>
              </SectionHeader>
              <Card>
                <FormField
                  label={t("pamAccessRuleDefaultDurationLabel")}
                  control={defaultDuration.control}
                  hint={t("pamAccessRuleDefaultDurationHint")}
                  controlId="access-rule-edit_select_default-duration"
                >
                  <Select<number>
                    value={defaultDuration.field.value}
                    onChange={(v) => v != null && changeDefaultDuration(v)}
                    onBlur={defaultDuration.field.onBlur}
                  >
                    {ACCESS_RULE_DURATION_PRESETS.map((opt) => (
                      <SelectOption key={opt.seconds} value={opt.seconds} label={t(opt.labelKey)} />
                    ))}
                  </Select>
                </FormField>

                <FormField
                  label={t("pamAccessRuleMaxDurationLabel")}
                  control={maxDuration.control}
                  hint={
                    values.maxLeaseDurationSeconds !== NO_DURATION_CAP
                      ? t("pamAccessRuleMaxDurationLimitHint")
                      : undefined
                  }
                  controlId="access-rule-edit_select_max-duration"
                >
                  <Select<number>
                    value={maxDuration.field.value}
                    onChange={(v) => v != null && changeMaxDuration(v)}
                    onBlur={maxDuration.field.onBlur}
                  >
                    <SelectOption
                      value={NO_DURATION_CAP}
                      label={t("pamAccessRuleMaxDurationNoCap")}
                    />
                    {ACCESS_RULE_DURATION_PRESETS.map((opt) => (
                      <SelectOption key={opt.seconds} value={opt.seconds} label={t(opt.labelKey)} />
                    ))}
                  </Select>
                </FormField>

                <FormControl
                  label={t("pamAccessRuleAllowAccessExtensions")}
                  hint={t("pamAccessRuleAllowAccessExtensionsHint")}
                  disableMargin={!values.allowsExtensions}
                >
                  <Checkbox
                    {...checkboxProps(
                      allowsExtensions,
                      "access-rule-edit_checkbox_allow-extensions",
                    )}
                  />
                </FormControl>

                {values.allowsExtensions && (
                  <FormField
                    className="tw-ml-7"
                    disableMargin
                    label={t("pamAccessRuleMaxExtensionLength")}
                    control={maxExtension.control}
                    hint={t("pamAccessRuleMaxExtensionLengthHint")}
                    controlId="access-rule-edit_select_max-extension"
                  >
                    <Select<number>
                      value={maxExtension.field.value}
                      onChange={(v) => {
                        if (v == null) {
                          return;
                        }
                        markDirty();
                        clearServerError("maxExtensionDurationSeconds");
                        maxExtension.field.onChange(v);
                      }}
                      onBlur={maxExtension.field.onBlur}
                    >
                      {EXTENSION_DURATION_OPTIONS.map((opt) => (
                        <SelectOption
                          key={opt.seconds}
                          value={opt.seconds}
                          label={t(opt.labelKey)}
                        />
                      ))}
                    </Select>
                  </FormField>
                )}
              </Card>
            </Section>

            <Section>
              <SectionHeader>
                <Typography as="h2" variant="h5">
                  {t("pamAccessRuleOptionalConditionsHeading")}
                </Typography>
              </SectionHeader>
              <Card>
                <FormControl
                  label={t("pamAccessRuleConditionHumanApproval")}
                  hint={
                    values.humanApprovalEnabled
                      ? `${t("pamAccessRuleApprovers")}: ${t("pamAccessRuleApproversCollectionManagers")}`
                      : undefined
                  }
                >
                  <Checkbox
                    {...checkboxProps(humanApproval, "access-rule-edit_checkbox_human-approval")}
                  />
                </FormControl>

                <FormControl label={t("pamAccessRuleConditionIpAllowlist")}>
                  <Checkbox
                    {...checkboxProps(ipAllowlistEnabled, "access-rule-edit_checkbox_ip-allowlist")}
                  />
                </FormControl>

                {values.ipAllowlistEnabled && (
                  <div className="tw-ml-7 tw-mb-4">
                    <IpAllowlistEditor
                      rows={cidrRows}
                      onChange={(rows) => {
                        markDirty();
                        form.setValue("ipAllowlistCidrs", rows);
                      }}
                      onSeed={(rows) => form.setValue("ipAllowlistCidrs", rows)}
                      touched={cidrsControl.touched}
                      onTouched={() => setCidrsTouched(true)}
                      touchAllVersion={touchAllVersion}
                    />
                  </div>
                )}

                <FormControl
                  label={t("pamAccessRuleSingleActiveUser")}
                  hint={t("pamAccessRuleSingleActiveAccessHint")}
                  disableMargin
                >
                  <Checkbox
                    {...checkboxProps(
                      singleActiveLease,
                      "access-rule-edit_checkbox_single-active-lease",
                    )}
                  />
                </FormControl>
              </Card>
            </Section>

            {canAccessEventLogs && (
              <Typography as="p" variant="body2" className="tw-text-muted">
                {t("pamAccessRuleEventLogNotice")}{" "}
                <Link
                  href={`#/organizations/${organizationId}/pam/audit`}
                  id="access-rule-edit_anchor_event-logs"
                >
                  {t("pamAccessRuleViewAuditLog")}
                </Link>
              </Typography>
            )}

            <ErrorSummary
              controls={{
                name: name.control,
                description: description.control,
                collections: collections.control,
                defaultLeaseDurationSeconds: defaultDuration.control,
                maxLeaseDurationSeconds: maxDuration.control,
                singleActiveLease: singleActiveLease.control,
                enabled: enabled.control,
                allowsExtensions: allowsExtensions.control,
                maxExtensionDurationSeconds: maxExtension.control,
                humanApprovalEnabled: humanApproval.control,
                ipAllowlistEnabled: ipAllowlistEnabled.control,
                ipAllowlistCidrs: cidrsControl,
              }}
            />

            <div className="tw-flex tw-items-center tw-gap-2">
              <Button
                type="submit"
                buttonType="primary"
                formButton
                id="access-rule-edit_button_save"
              >
                {t("save")}
              </Button>
              <Button
                type="button"
                buttonType="secondary"
                formButton
                action={cancel}
                id="access-rule-edit_button_cancel"
              >
                {t("cancel")}
              </Button>
              {existing != null && (
                <Button
                  type="button"
                  buttonType="danger"
                  formButton
                  action={remove}
                  className="tw-ms-auto"
                  id="access-rule-edit_button_delete"
                >
                  {t("delete")}
                </Button>
              )}
            </div>
          </BitForm>
        )}
      </Container>
    </>
  );
}
