import { useEffect } from "react";
import { useFormContext } from "react-hook-form";

import { SavePolicyRequest } from "@bitwarden/common/admin-console/models/request/save-policy.request";
import { EncryptService } from "@bitwarden/legacy-crypto";
import { Checkbox, FormControl, Link, useBitField } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  disabledControl,
  PolicyEditorFieldsProps,
  PolicyEditorValues,
  ReactPolicyEditor,
} from "../policy-editor";

import { EnabledSwitch } from "./simple-toggle";
import { useEnabledValue, useVfo1T } from "./use-vfo1";

type OrganizationDataOwnershipData = { enableIndividualItemsTransfer: boolean };

function OrganizationDataOwnershipPolicyFields({ organization }: PolicyEditorFieldsProps) {
  const { t } = useI18n();
  const vfo1T = useVfo1T();
  const { control, watch, setValue } =
    useFormContext<PolicyEditorValues<OrganizationDataOwnershipData>>();
  const transfer = useBitField({ control, name: "data.enableIndividualItemsTransfer" });
  const enabled = useEnabledValue();
  const useMyItems = organization.useMyItems ?? false;
  const transferDisabled = !(enabled && useMyItems);

  // The constructor's `enabled.valueChanges`: the transfer prompt is cleared unless the policy is
  // on and the organization uses My Items.
  useEffect(() => {
    const subscription = watch((value, { name }) => {
      if (name === "enabled" && !(value.enabled && useMyItems)) {
        setValue("data.enableIndividualItemsTransfer", false);
      }
    });
    return () => subscription.unsubscribe();
  }, [watch, setValue, useMyItems]);

  return (
    <>
      <p>
        {t("centralizeDataOwnershipDescV3")}
        <Link
          href="https://bitwarden.com/resources/credential-lifecycle-management/"
          target="_blank"
          rel="noreferrer"
        >
          {t("centralizeDataOwnershipContentAnchor")}
        </Link>
        .
      </p>
      <div className="tw-text-left tw-overflow-hidden tw-mb-2">
        <strong>{t("benefits")}:</strong>
        <ul className="tw-pl-7 tw-space-y-2 tw-pt-2">
          <li>{t("centralizeDataOwnershipBenefit1")}</li>
          <li>{t("centralizeDataOwnershipBenefit2")}</li>
          <li>
            {vfo1T("centralizeDataOwnershipBenefit3V2", "centralizeDataOwnershipBenefit3Vfo1")}
          </li>
        </ul>
      </div>
      <div className="tw-mt-4">
        <EnabledSwitch id="enableOrganizationDataOwnershipPolicySwitch" />
      </div>
      {useMyItems && (
        <FormControl label={vfo1T("promptUsersToMoveItemsV2", "promptUsersToMoveItemsVfo1")}>
          <Checkbox
            id="enableIndividualItemsTransferV2"
            checked={!!transfer.field.value}
            onChange={(event) => transfer.field.onChange(event.target.checked)}
            onBlur={transfer.field.onBlur}
            disabled={transferDisabled}
            control={disabledControl(transfer.control, transferDisabled)}
          />
        </FormControl>
      )}
    </>
  );
}

/**
 * React port of `OrganizationDataOwnershipPolicyComponent`, opened in a single-step
 * `MultiStepPolicyEditDialogComponent`. Saving sends the "My items" collection name encrypted
 * with the organization key, exactly as the Angular editor does.
 */
export const organizationDataOwnershipPolicyEditor: ReactPolicyEditor<OrganizationDataOwnershipData> =
  {
    presentation: "multiStep",
    defaultValues: (policyResponse) => ({
      enabled: policyResponse.enabled ?? false,
      data: {
        enableIndividualItemsTransfer:
          (policyResponse.data as Partial<OrganizationDataOwnershipData> | null)
            ?.enableIndividualItemsTransfer ?? false,
      },
    }),
    rawData: (values) => values.data,
    buildRequest: async (
      values,
      { t, organization, services, orgKey },
    ): Promise<SavePolicyRequest<{ defaultUserCollectionName: string }>> => {
      if (orgKey == null) {
        throw new Error("No encryption key for this organization.");
      }
      const encrypted = await services.get(EncryptService).encryptString(t("myItems"), orgKey);
      if (!encrypted.encryptedString) {
        throw new Error("Encryption error");
      }
      return {
        policy: {
          enabled: values.enabled ?? false,
          data: {
            enableIndividualItemsTransfer:
              ((organization.useMyItems ?? false) && values.data.enableIndividualItemsTransfer) ??
              false,
          },
        },
        metadata: { defaultUserCollectionName: encrypted.encryptedString },
      };
    },
    Fields: OrganizationDataOwnershipPolicyFields,
  };
