import { useMemo } from "react";
import { useFormContext } from "react-hook-form";
import { map } from "rxjs";

import {
  DEFAULT_FILL_ASSIST_RULES_URL,
  LEGACY_DEFAULT_FILL_ASSIST_RULES_URLS,
} from "@bitwarden/common/autofill/constants";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import {
  FormControlGroup,
  FormField,
  Input,
  Link,
  RadioButton,
  runValidators,
  useBitField,
  ValidatorFn,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { PolicyEditorContext, PolicyEditorValues, ReactPolicyEditor } from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";

/** Uneditable protocol prefix rendered ahead of the URL input. */
const HTTPS_PREFIX = "https://";
/** A leading `https://`, including in-progress forms (`https:`, `https:/`). */
const HTTPS_PREFIX_PATTERN = /^https:\/?\/?/i;
/** A scheme attempt at the start of the input (RFC 3986 scheme syntax, minus `.`). */
const SCHEME_ATTEMPT = /^[a-z][a-z0-9+-]*:/i;

function stripHttpsPrefix(value: string): string {
  return value.replace(HTTPS_PREFIX_PATTERN, "");
}

/** `requiredHostPathValidator` from `fill-assist.component.ts`. */
function requiredHostPathValidator(errorMessage: string): ValidatorFn {
  return ({ value: raw }) => {
    if (!raw) {
      return { url: { message: errorMessage } };
    }
    const value = stripHttpsPrefix(raw);
    if (!value || SCHEME_ATTEMPT.test(value)) {
      return { url: { message: errorMessage } };
    }
    try {
      new URL(HTTPS_PREFIX + value);
      return null;
    } catch {
      return { url: { message: errorMessage } };
    }
  };
}

export const RuleSource = Object.freeze({
  Default: "default",
  Custom: "custom",
} as const);
export type RuleSource = (typeof RuleSource)[keyof typeof RuleSource];

function isDefaultRulesUrl(url: string | null | undefined): boolean {
  if (!url) {
    return true;
  }
  return url === DEFAULT_FILL_ASSIST_RULES_URL || LEGACY_DEFAULT_FILL_ASSIST_RULES_URLS.has(url);
}

type FillAssistData = { ruleSource: RuleSource; rulesUrl: string };

function urlValidators(t: PolicyEditorContext["t"]) {
  return [requiredHostPathValidator(t("invalidFillAssistRulesUrlV2"))];
}

/** `buildRequestData`: the default sentinel, or the normalized `https://` URL. */
function requestData(data: FillAssistData) {
  if (data.ruleSource === RuleSource.Default) {
    return { rulesUrl: DEFAULT_FILL_ASSIST_RULES_URL };
  }
  const rulesUrl =
    typeof data.rulesUrl === "string" ? data.rulesUrl.trim().replace(/\/+$/, "") : data.rulesUrl;
  return { rulesUrl: rulesUrl ? HTTPS_PREFIX + stripHttpsPrefix(rulesUrl) : rulesUrl };
}

function FillAssistPolicyFields() {
  const { t } = useI18n();
  const environment = useService(EnvironmentService);
  const isCloud$ = useMemo(
    () => environment.environment$.pipe(map((env) => env.isCloud())),
    [environment],
  );
  const isCloud = useObservable(isCloud$, false);
  const { control, setValue } = useFormContext<PolicyEditorValues<FillAssistData>>();
  const validators = useMemo(() => urlValidators(t), [t]);
  const ruleSource = useBitField({ control, name: "data.ruleSource" });
  const custom = ruleSource.field.value === RuleSource.Custom;
  // The URL control is disabled (no validators, no errors) unless the source is Custom.
  const rulesUrl = useBitField({
    control,
    name: "data.rulesUrl",
    validators: custom ? validators : [],
  });

  return (
    <>
      <EnabledSwitch id="fill-assist-policy_input_enabled" />
      {isCloud && (
        <>
          <FormControlGroup
            label={t("fillAssistRuleSource")}
            block
            value={ruleSource.field.value}
            onChange={(value) => ruleSource.field.onChange(value)}
            onBlur={ruleSource.field.onBlur}
            control={ruleSource.control}
          >
            <RadioButton
              id="fill-assist-policy_input_rule-source-default"
              value={RuleSource.Default}
              label={t("fillAssistRuleSourceDefault")}
              hint={t("fillAssistRuleSourceDefaultDesc")}
              className="!tw-mb-0"
            />
            <RadioButton
              id="fill-assist-policy_input_rule-source-custom"
              value={RuleSource.Custom}
              label={t("fillAssistRuleSourceCustom")}
              hint={t("fillAssistRuleSourceCustomDesc")}
              className="!tw-mb-0"
            />
          </FormControlGroup>

          {custom && (
            <FormField
              controlId="fill-assist-policy_input_rules-url"
              className="tw-flex-auto"
              label={t("fillAssistRulesUrlV2")}
              prefix={<span>{HTTPS_PREFIX}</span>}
              required
              control={rulesUrl.control}
              hint={
                <Link
                  className="[&>div]:!tw-gap-1"
                  href="https://bitwarden.com/help/policies/#activate-fill-assist"
                  target="_blank"
                  rel="noreferrer"
                  endIcon="bwi-external-link"
                >
                  {t("learnMoreAboutCustomRules")}
                </Link>
              }
            >
              <Input
                {...rulesUrl.field}
                type="text"
                required
                value={rulesUrl.field.value ?? ""}
                control={rulesUrl.control}
                onBlur={() => {
                  rulesUrl.field.onBlur();
                  // `onRulesUrlBlur`: strip a typed or pasted prefix on blur, not per keystroke.
                  const value = rulesUrl.field.value;
                  if (typeof value === "string" && HTTPS_PREFIX_PATTERN.test(value)) {
                    setValue("data.rulesUrl", stripHttpsPrefix(value), { shouldValidate: true });
                  }
                }}
              />
            </FormField>
          )}
        </>
      )}
    </>
  );
}

/** React port of `FillAssistPolicyComponent`. */
export const fillAssistPolicyEditor: ReactPolicyEditor<FillAssistData> = {
  defaultValues: (policyResponse) => {
    const saved = policyResponse.data;
    let data: FillAssistData = { ruleSource: RuleSource.Default, rulesUrl: "" };
    if (saved) {
      const storedUrl = typeof saved.rulesUrl === "string" ? saved.rulesUrl : undefined;
      const isDefault = isDefaultRulesUrl(storedUrl);
      data = {
        ruleSource: isDefault ? RuleSource.Default : RuleSource.Custom,
        rulesUrl: isDefault ? "" : stripHttpsPrefix(storedUrl!),
      };
    }
    return { enabled: policyResponse.enabled ?? false, data };
  },
  // `getRawValue()` includes the disabled URL control.
  rawData: (values) => values.data,
  invalid: (values, { t }) =>
    values.data.ruleSource === RuleSource.Custom &&
    runValidators(urlValidators(t), { value: values.data.rulesUrl }) != null,
  buildRequest: (values, { t }) => {
    const data = requestData(values.data);
    if (values.data.ruleSource === RuleSource.Custom && !data.rulesUrl) {
      throw new Error(t("invalidFillAssistRulesUrlV2"));
    }
    return { policy: { enabled: values.enabled ?? false, data }, metadata: null };
  },
  Fields: FillAssistPolicyFields,
};
