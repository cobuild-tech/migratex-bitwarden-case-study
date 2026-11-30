import { ChangeEvent, FormEvent, useMemo, useState } from "react";

import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/billing-api.service.abstraction";
import { PlanType, ProductTierType } from "@bitwarden/common/billing/enums";
import {
  Button,
  Dialog,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  RadioInput,
  Select,
  ToastService,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

export type OffboardingSurveyDialogData =
  | { type: "User" }
  | { type: "Organization"; id: string; plan: PlanType; productTier: ProductTierType };
export const OffboardingSurveyDialogResultType = {
  Closed: "closed",
  Submitted: "submitted",
} as const;
export type OffboardingSurveyDialogResultType =
  (typeof OffboardingSurveyDialogResultType)[keyof typeof OffboardingSurveyDialogResultType];

const businessReasons = [
  ["missing_features", "cancelSurveyMissingFeaturesLabel"],
  ["switched_service", "cancelSurveyTooComplexLabel"],
  ["too_complex", "cancelSurveyNotEnoughValueLabelV2"],
  ["unused", "cancelSurveyNotEnoughUsageLabel"],
  ["too_expensive", "cancelSurveyNeedsChangedLabel"],
  ["customer_service", "cancelSurveyPoorServiceLabel"],
  ["other", "other"],
] as const;

/** React port of the account/organization cancellation survey. */
export function OffboardingSurveyDialog() {
  const data = useDialogData<OffboardingSurveyDialogData>();
  const ref = useDialogRef<OffboardingSurveyDialogResultType>();
  const { t } = useI18n();
  const billing = useService(BillingApiServiceAbstraction);
  const toast = useService(ToastService);
  const [reason, setReason] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const [other, setOther] = useState("");
  const [loading, setLoading] = useState(false);
  const isBusiness =
    data.type === "Organization" &&
    [ProductTierType.Teams, ProductTierType.Enterprise, ProductTierType.TeamsStarter].includes(
      data.productTier,
    );
  const userReasons = useMemo(
    () => [
      { value: "missing_features", label: t("missingFeatures") },
      { value: "switched_service", label: t("movingToAnotherTool") },
      { value: "too_complex", label: t("tooDifficultToUse") },
      { value: "unused", label: t("notUsingEnough") },
      {
        value: "too_expensive",
        label: t(data.type === "User" ? "switchToFreePlan" : "tooExpensive"),
      },
      { value: "other", label: t("other") },
    ],
    [data.type, t],
  );
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!reason || feedback.length > 400 || other.length > 400) return;
    setLoading(true);
    try {
      const request = {
        reason,
        feedback: (reason === "other" ? [other, feedback] : [feedback]).filter(Boolean).join("\n"),
      };
      if (data.type === "Organization")
        await billing.cancelOrganizationSubscription(data.id, request);
      else await billing.cancelPremiumUserSubscription(request);
      toast.showToast({ variant: "success", title: undefined, message: t("canceledSubscription") });
      await ref.close(OffboardingSurveyDialogResultType.Submitted);
    } finally {
      setLoading(false);
    }
  };
  return (
    <form onSubmit={(event) => void submit(event)}>
      <Dialog
        title={t("helpUsImprove")}
        loading={loading}
        footer={
          <>
            <Button type="submit" buttonType="primary" disabled={!reason}>
              {t("completeCancellation")}
            </Button>
            <Button
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close(OffboardingSurveyDialogResultType.Closed)}
            >
              {t("close")}
            </Button>
          </>
        }
      >
        {isBusiness ? (
          <FormControlGroup
            block
            value={reason ?? undefined}
            onChange={(value) => setReason(value as string)}
          >
            {businessReasons.map(([value, label]) => (
              <FormControl key={value} label={t(label)}>
                <RadioInput value={value} />
              </FormControl>
            ))}
          </FormControlGroup>
        ) : (
          <FormField label={t("selectCancellationReason")}>
            <Select
              value={reason ?? undefined}
              onChange={(value) => setReason(value ?? null)}
              items={userReasons}
            />
          </FormField>
        )}
        {reason === "other" && (
          <FormField>
            <Input
              value={other}
              maxLength={400}
              placeholder={t("cancelSurveyOtherPlaceholder")}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                setOther(event.currentTarget.value)
              }
            />
          </FormField>
        )}
        <FormField label={t("additionalDetails")}>
          <textarea
            className="tw-w-full"
            rows={3}
            maxLength={400}
            value={feedback}
            onChange={(event) => setFeedback(event.currentTarget.value)}
          />
        </FormField>
      </Dialog>
    </form>
  );
}

export function openOffboardingSurvey(
  dialogs: Pick<import("@bitwarden/react-components").DialogService, "open">,
  data: OffboardingSurveyDialogData,
) {
  return dialogs.open<OffboardingSurveyDialogResultType, OffboardingSurveyDialogData>(
    OffboardingSurveyDialog,
    { data },
  );
}
