import { useEffect, useMemo, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { PolicyStatusResponse } from "@bitwarden/common/admin-console/models/response/policy-status.response";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { SendControlsPolicyData } from "@bitwarden/common/tools/models/send-controls-policy-data";
import { SendDeletionDatePreset } from "@bitwarden/common/tools/models/send-deletion-date-preset";
import { WhoCanAccessType } from "@bitwarden/common/tools/models/send-who-can-access-type";
import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import {
  Checkbox,
  FormControl,
  FormField,
  Hint,
  Input,
  MultiSelect,
  runValidators,
  Select,
  SelectItemView,
  SelectOption,
  Switch,
  useBitField,
  useControlState,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import {
  PolicyEditorContext,
  PolicyEditorFieldsProps,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

type SendControlsData = {
  disableSend: boolean;
  whoCanAccess: WhoCanAccessType;
  allowedDomains: string | null;
  disableHideEmail: boolean;
  allowedSendTypes: SendType[];
  deletionHours: SendDeletionDatePreset | null;
};

type SendTypeOption = SelectItemView & { value: SendType };

const EMAIL_DOMAIN_REGEX = /^[^\s@]+\.[^\s@]+$/;

/** `emailDomainValidator`. */
function emailDomainValidator(t: PolicyEditorContext["t"]): ValidatorFn {
  return ({ value }) => {
    if (value == null || value == "") {
      return null;
    }
    const domains: string[] = String(value)
      .split(",")
      .map((d) => d.trim())
      .filter((d) => d.length > 0);
    if (domains.length === 0 || domains.some((d) => !EMAIL_DOMAIN_REGEX.test(d))) {
      return { multipleDomainsInvalid: { message: t("multipleInputDomainsInvalid") } };
    }
    return null;
  };
}

/**
 * `loadData`. Like Angular, it fills the defaults into the saved `policyResponse.data` object
 * itself, so Save's changed-data check compares against the filled-in values.
 */
function loadData(
  policyResponse: PolicyStatusResponse,
  temporaryItemSharing: boolean,
): SendControlsData {
  const saved: SendControlsPolicyData =
    (policyResponse.data as SendControlsPolicyData) ?? new SendControlsPolicyData();
  saved.allowedSendTypes = saved.allowedSendTypes ?? [
    SendType.Text,
    SendType.File,
    ...(temporaryItemSharing ? [SendType.Item] : []),
  ];
  if (saved.whoCanAccess == null) {
    saved.whoCanAccess = WhoCanAccessType.Any;
  }
  const data: SendControlsData = {
    disableSend: false,
    whoCanAccess: WhoCanAccessType.Any,
    allowedDomains: null,
    disableHideEmail: false,
    allowedSendTypes: [SendType.Text, SendType.File],
    deletionHours: null,
  };
  for (const key of Object.keys(data) as (keyof SendControlsData)[]) {
    if (key in saved) {
      (data as Record<string, unknown>)[key] = saved[key];
    }
  }
  return data;
}

function SendControlsPolicyFields({ policyResponse }: PolicyEditorFieldsProps) {
  const { t } = useI18n();
  const config = useService(ConfigService);
  const orgDomainApi = useService(OrgDomainApiServiceAbstraction);
  const temporaryItemSharing$ = useMemo(
    () => config.getFeatureFlag$(FeatureFlag.PM34203TemporaryItemSharing),
    [config],
  );
  const temporaryItemSharing = useObservable<boolean | undefined>(temporaryItemSharing$, undefined);
  const { control, setValue, getValues } = useFormContext<PolicyEditorValues<SendControlsData>>();
  const disableSend = useWatch({ control, name: "data.disableSend" });
  const allowedSendTypes = useWatch({ control, name: "data.allowedSendTypes" });
  const deletionHours = useWatch({ control, name: "data.deletionHours" });

  const allSendTypeOptions = useMemo<SendTypeOption[]>(() => {
    const options: SendTypeOption[] = [
      {
        id: SendType.Text.toString(),
        icon: "bwi-file-text",
        listName: t("sendTypeText"),
        labelName: t("sendTypeText"),
        value: SendType.Text,
      },
      {
        id: SendType.File.toString(),
        icon: "bwi-file",
        listName: t("sendTypeFile"),
        labelName: t("sendTypeFile"),
        value: SendType.File,
      },
    ];
    if (temporaryItemSharing) {
      options.push({
        id: SendType.Item.toString(),
        icon: "bwi-lock",
        listName: t("vaultItems"),
        labelName: t("vaultItems"),
        value: SendType.Item,
      });
    }
    return options;
  }, [t, temporaryItemSharing]);

  // The Angular effect re-runs `loadData` whenever the Send type options change.
  useEffect(() => {
    setValue("data", loadData(policyResponse, !!temporaryItemSharing));
  }, [policyResponse, temporaryItemSharing, setValue]);

  // `fetchClaimedDomains`: skipped for a policy never saved (no organizationId) or one with domains.
  const [claimedDomains, setClaimedDomains] = useState<string | null>(null);
  useEffect(() => {
    const orgId = policyResponse.organizationId;
    if (!orgId || policyResponse.data?.allowedDomains != null) {
      return;
    }
    let current = true;
    orgDomainApi
      .getAllByOrgId(orgId)
      .then((orgDomains) => {
        if (current && orgDomains?.length) {
          setClaimedDomains(orgDomains.map((d) => d.domainName).join(", "));
        }
      })
      .catch(() => {
        // Claimed domains are an optional auto-fill.
      });
    return () => {
      current = false;
    };
  }, [orgDomainApi, policyResponse]);

  const whoCanAccess = useBitField({ control, name: "data.whoCanAccess" });
  const showDomains = whoCanAccess.field.value === WhoCanAccessType.SpecificPeople;
  const domainValidators = useMemo(() => [emailDomainValidator(t)], [t]);
  const allowedDomains = useBitField({
    control,
    name: "data.allowedDomains",
    validators: showDomains ? domainValidators : [],
  });
  const disableHideEmail = useBitField({ control, name: "data.disableHideEmail" });
  const deletionHoursField = useBitField({ control, name: "data.deletionHours" });

  const selectedSendTypes = allSendTypeOptions.filter((o) =>
    (allowedSendTypes ?? []).includes(o.value),
  );
  const sendTypesControl = useControlState({
    value: selectedSendTypes,
    validators: [Validators.required],
  });

  const deletionHoursOptions: { label: string; value: SendDeletionDatePreset }[] = [
    { label: t("oneHour"), value: SendDeletionDatePreset.OneHour },
    { label: t("oneDay"), value: SendDeletionDatePreset.OneDay },
    { label: t("days", "2"), value: SendDeletionDatePreset.TwoDays },
    { label: t("days", "3"), value: SendDeletionDatePreset.ThreeDays },
    { label: t("days", "7"), value: SendDeletionDatePreset.SevenDays },
    { label: t("days", "14"), value: SendDeletionDatePreset.FourteenDays },
    { label: t("days", "30"), value: SendDeletionDatePreset.ThirtyDays },
  ];

  const allowedDomainsHint =
    claimedDomains != null
      ? `${t("allowedDomainsAutopopulateAlert")} ${t("separateDomainsWithComma")}`
      : t("separateDomainsWithComma");

  // Changes made through the switch, the multi-select and the deletion checkbox are `patchValue`
  // calls in Angular, so they don't mark the policy dirty; `setValue` keeps that.
  return (
    <div>
      <FormControl label={t("sendControlsPolicySwitchLabelV2")} className="tw-mt-4">
        <Switch
          id="enableSendControlsPolicySwitch"
          selected={!disableSend}
          onChange={(enableSend) => setValue("data.disableSend", !enableSend)}
        />
      </FormControl>
      <div hidden={!!disableSend}>
        <FormField label={t("sendTypes")} control={sendTypesControl.state}>
          <MultiSelect
            baseItems={allSendTypeOptions}
            value={selectedSendTypes}
            // Angular binds `[disabled]="!enabled.value"` next to `[formControl]`, but the form
            // control's `setDisabledState(false)` wins at setup and nothing on this form changes
            // `enabled` afterwards, so the multi-select is always usable there. Match that.
            onChange={(items) =>
              setValue(
                "data.allowedSendTypes",
                (items as SendTypeOption[]).map((item) => item.value),
              )
            }
            onBlur={sendTypesControl.markAsTouched}
          />
        </FormField>
        <FormField label={t("sendControlAccessOptions")} control={whoCanAccess.control}>
          <Select<WhoCanAccessType>
            value={whoCanAccess.field.value}
            onChange={(value) => {
              whoCanAccess.field.onChange(value);
              if (value === WhoCanAccessType.SpecificPeople) {
                if (!getValues("data.allowedDomains")) {
                  setValue("data.allowedDomains", claimedDomains);
                }
              } else {
                setValue("data.allowedDomains", null);
              }
            }}
            onBlur={whoCanAccess.field.onBlur}
          >
            <SelectOption value={WhoCanAccessType.Any} label={t("any")} />
            <SelectOption value={WhoCanAccessType.SpecificPeople} label={t("emailVerification")} />
            <SelectOption
              value={WhoCanAccessType.PasswordProtected}
              label={t("sendAccessOptionAnyoneWithAPassword")}
            />
          </Select>
        </FormField>
        {showDomains && (
          <FormField
            className="tw-mt-2"
            label={t("allowedDomains")}
            hint={allowedDomainsHint}
            control={allowedDomains.control}
          >
            <Input
              {...allowedDomains.field}
              type="text"
              value={allowedDomains.field.value ?? ""}
              control={allowedDomains.control}
            />
          </FormField>
        )}
        <Hint className="tw-mb-2">{t("additionalOptions")}</Hint>
        <FormControl label={t("enforceDeletionDate")}>
          <Checkbox
            checked={deletionHours != null}
            onChange={(event) =>
              setValue(
                "data.deletionHours",
                event.target.checked ? SendDeletionDatePreset.ThreeDays : null,
              )
            }
          />
        </FormControl>
        {deletionHours != null && (
          <FormField label={t("sendDeletionDate")} control={deletionHoursField.control}>
            <Select<SendDeletionDatePreset>
              value={deletionHoursField.field.value}
              onChange={(value) => deletionHoursField.field.onChange(value ?? null)}
              onBlur={deletionHoursField.field.onBlur}
            >
              {deletionHoursOptions.map((option) => (
                <SelectOption key={option.value} value={option.value} label={option.label} />
              ))}
            </Select>
          </FormField>
        )}
        <FormControl label={t("sendControlHideEmailDescription")} disableMargin>
          <Checkbox
            id="disableHideEmail"
            checked={!!disableHideEmail.field.value}
            onChange={(event) => disableHideEmail.field.onChange(event.target.checked)}
            onBlur={disableHideEmail.field.onBlur}
            control={disableHideEmail.control}
          />
        </FormControl>
      </div>
    </div>
  );
}

/** React port of `SendControlsPolicyComponent`. */
export const sendControlsPolicyEditor: ReactPolicyEditor<SendControlsData> = {
  defaultValues: (policyResponse) => ({
    enabled: policyResponse.enabled ?? false,
    data: loadData(policyResponse, false),
  }),
  rawData: (values) => values.data,
  invalid: ({ data }, { t }) =>
    runValidators([Validators.required], { value: data.allowedSendTypes }) != null ||
    (data.whoCanAccess === WhoCanAccessType.SpecificPeople &&
      runValidators([emailDomainValidator(t)], { value: data.allowedDomains }) != null),
  // The policy is always on; the Send switch drives `data.disableSend` instead.
  buildRequest: ({ data }) => ({ policy: { enabled: true, data }, metadata: null }),
  Fields: SendControlsPolicyFields,
};
