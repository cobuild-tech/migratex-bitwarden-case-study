import { useMemo, useState } from "react";
import { useFormContext } from "react-hook-form";
import { firstValueFrom, map, Observable, switchMap } from "rxjs";

import { AutoConfirmSvg } from "@bitwarden/assets/svg";
import { AutomaticUserConfirmationService } from "@bitwarden/auto-confirm";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import {
  Badge,
  Button,
  Checkbox,
  FormControl,
  Link,
  Svg,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import {
  defaultPolicyRequest,
  PolicyEditorValues,
  PolicyStepContext,
  PolicyStepProps,
  PolicyStepResult,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch, enabledOnlyValues } from "./simple-toggle";
import { useEnabledValue, useVfo1T } from "./use-vfo1";

/** `new AutoConfirmPolicy(true)`, the first-time setup prompt from the vault page. */
type MaybeFirstTimeDialog = { firstTimeDialog?: boolean };

/** Whether the synced policies have `type` enabled (`policyService.policies$`). */
function usePolicyEnabled(type: PolicyType): boolean {
  const accounts = useService(AccountService);
  const policies = useService(PolicyService);
  const enabled$ = useMemo<Observable<boolean>>(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => policies.policies$(userId)),
        map((list) => list.find((p) => p.type === type)?.enabled ?? false),
      ),
    [accounts, policies, type],
  );
  return useObservable(enabled$, false);
}

/** `saveDisabled$`: Save stays off while both the saved policy and the switch are off. */
function useSaveDisabled(): boolean {
  const autoConfirmEnabled = usePolicyEnabled(PolicyType.AutomaticUserConfirmation);
  const enabled = useEnabledValue();
  return !autoConfirmEnabled && !enabled;
}

function CloseButton({ labelKey }: { labelKey: string }) {
  const { t } = useI18n();
  const ref = useDialogRef();
  return (
    <Button
      type="button"
      buttonType="secondary"
      onClick={() => {
        void ref.close();
      }}
    >
      {t(labelKey)}
    </Button>
  );
}

function SetupTitle({ policy }: PolicyStepProps) {
  const { t } = useI18n();
  return (
    <div className="tw-flex tw-flex-col">
      {(policy as MaybeFirstTimeDialog).firstTimeDialog && (
        <Badge variant="info" className="tw-w-[99px] tw-my-2">
          {t("availableNow")}
        </Badge>
      )}
      <span>{t(policy.name)}</span>
    </div>
  );
}

function SetupBody() {
  const { t } = useI18n();
  const vfo1T = useVfo1T();
  const { getValues, setValue } = useFormContext<PolicyEditorValues>();
  const singleOrgEnabled = usePolicyEnabled(PolicyType.SingleOrg);
  // `riskAccepted` starts accepted for an already-enabled policy. It is not part of the policy
  // form, so ticking it doesn't make the dialog dirty.
  const [riskAccepted, setRiskAccepted] = useState(() => !!getValues("enabled"));

  return (
    <>
      <p className="tw-mb-6">
        {vfo1T("autoConfirmPolicyEditDescription", "autoConfirmPolicyEditDescriptionVfo1")}
      </p>
      <ul className="tw-mb-6 tw-pl-6">
        <li>
          <span className="tw-font-medium">{t("autoConfirmAcceptSecurityRiskTitle")}</span>{" "}
          {t("autoConfirmAcceptSecurityRiskDescription")}{" "}
          <Link
            href="https://bitwarden.com/help/automatic-confirmation/"
            target="_blank"
            endIcon="bwi-external-link"
          >
            {t("autoConfirmAcceptSecurityRiskLearnMore")}
          </Link>
        </li>
        <li>
          <span className="tw-font-medium">
            {singleOrgEnabled
              ? vfo1T("autoConfirmSingleOrgExemption", "autoConfirmSingleOrgExemptionVfo1")
              : vfo1T("autoConfirmSingleOrgRequired", "autoConfirmSingleOrgRequiredVfo1")}
          </span>{" "}
          {vfo1T("autoConfirmSingleOrgRequiredDesc", "autoConfirmSingleOrgRequiredDescVfo1")}
        </li>
        <li>
          <span className="tw-font-medium">{t("autoConfirmNoEmergencyAccess")}</span>{" "}
          {t("autoConfirmNoEmergencyAccessDescription")}
        </li>
      </ul>
      <FormControl label={t("autoConfirmCheckBoxLabel")} className="tw-mb-4">
        <Checkbox
          id="riskAccepted"
          checked={riskAccepted}
          onChange={(event) => {
            const accepted = event.target.checked;
            setRiskAccepted(accepted);
            if (!accepted) {
              // `enabled.disable(); enabled.setValue(false)`: programmatic, not a user edit.
              setValue("enabled", false);
            }
          }}
        />
      </FormControl>
      <EnabledSwitch id="enabled" disabled={!riskAccepted} />
    </>
  );
}

function SetupFooter() {
  const { t } = useI18n();
  const saveDisabled = useSaveDisabled();
  return (
    <>
      <Button formButton type="submit" buttonType="primary" disabled={saveDisabled}>
        {t("saveAndContinue")}
      </Button>
      <CloseButton labelKey="cancel" />
    </>
  );
}

function ExtensionTitle() {
  const { t } = useI18n();
  return <>{t("howToTurnOnAutoConfirm")}</>;
}

function ExtensionBody() {
  const { t } = useI18n();
  return (
    <>
      <div className="tw-flex tw-justify-center tw-mb-6">
        <Svg className="tw-w-[233px]" content={AutoConfirmSvg} />
      </div>
      <ol>
        <li>1. {t("autoConfirmExtension1")}</li>
        <li>
          2. {t("autoConfirmExtension2")} <strong>{t("autoConfirmExtension3")}</strong>
        </li>
      </ol>
    </>
  );
}

function ExtensionFooter() {
  const { t } = useI18n();
  const saveDisabled = useSaveDisabled();
  return (
    <>
      <Button formButton type="submit" buttonType="primary" disabled={saveDisabled}>
        {t("openExtension")}
        <i className="bwi bwi-external-link tw-ml-1" aria-hidden="true"></i>
      </Button>
      <CloseButton labelKey="close" />
    </>
  );
}

/** `(!organization?.isAdmin && organization?.canManagePolicies) ?? false`. */
function managePoliciesOnly(organization: Organization | undefined): boolean {
  return (!organization?.isAdmin && organization?.canManagePolicies) ?? false;
}

/**
 * `AutoConfirmPolicyEditComponent.savePolicy`: turns Single organization on first when it is off
 * (and back off if the auto-confirm save fails), dismisses the first-time setup prompt, and ends
 * the workflow when the policy was turned off or the user can only manage policies.
 */
export async function saveAutoConfirmPolicy(ctx: PolicyStepContext): Promise<PolicyStepResult> {
  const { services, organization, values } = ctx;
  const policyApi = services.get(PolicyApiServiceAbstraction);
  const autoConfirm = services.get(AutomaticUserConfirmationService);
  const userId = await firstValueFrom(services.get(AccountService).activeAccount$.pipe(getUserId));

  const policies = await firstValueFrom(services.get(PolicyService).policies$(userId));
  const enabledSingleOrgDuringAction = !(
    policies.find((p) => p.type === PolicyType.SingleOrg)?.enabled ?? false
  );

  if (enabledSingleOrgDuringAction) {
    await policyApi.putPolicy(organization.id, PolicyType.SingleOrg, {
      policy: { enabled: true, data: null },
      metadata: null,
    });
  }

  try {
    await policyApi.putPolicy(
      organization.id,
      PolicyType.AutomaticUserConfirmation,
      defaultPolicyRequest(autoConfirmPolicyEditor, values),
    );
  } catch (error) {
    if (enabledSingleOrgDuringAction) {
      await policyApi.putPolicy(organization.id, PolicyType.SingleOrg, {
        policy: { enabled: false, data: null },
        metadata: null,
      });
    }
    throw error;
  }

  const currentState = await firstValueFrom(autoConfirm.configuration$(userId));
  await autoConfirm.upsert(userId, { ...currentState, showSetupDialog: false });

  if (!values.enabled || managePoliciesOnly(organization)) {
    return { closeDialog: true };
  }
}

/**
 * React port of `AutoConfirmPolicyEditComponent`: a two-step `MultiStepPolicyEditDialogComponent`
 * (or `MultiStepPolicyEditModalComponent` from the vault page) that saves the policy, then sends
 * the admin to the browser extension prompt.
 */
export const autoConfirmPolicyEditor: ReactPolicyEditor<null> = {
  presentation: "multiStep",
  defaultValues: enabledOnlyValues,
  steps: [
    {
      Title: SetupTitle,
      Body: SetupBody,
      Footer: SetupFooter,
      sideEffect: saveAutoConfirmPolicy,
    },
    {
      Title: ExtensionTitle,
      Body: ExtensionBody,
      Footer: ExtensionFooter,
      sideEffect: async (ctx) => {
        await ctx.navigate(["/browser-extension-prompt"], {
          queryParams: { url: "AutoConfirm" },
        });
      },
    },
  ],
  // Every step renders its own body; the Angular component's template is only step templates.
  Fields: () => null,
};
