import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import {
  BusinessSubscriptionPricingTierId,
  PersonalSubscriptionPricingTierId,
  PersonalSubscriptionPricingTierIds,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { Button, Card, Dialog, useDialogData, useDialogRef } from "@bitwarden/react-components";
import { useI18n, useNavigate } from "@bitwarden/react-core";

export const UnifiedUpgradeDialogStatus = {
  Closed: "closed",
  UpgradedToPremium: "upgradedToPremium",
  UpgradedToFamilies: "upgradedToFamilies",
} as const;
export const UnifiedUpgradeDialogStep = {
  PlanSelection: "planSelection",
  Payment: "payment",
} as const;
export type UnifiedUpgradeDialogResult = {
  status: (typeof UnifiedUpgradeDialogStatus)[keyof typeof UnifiedUpgradeDialogStatus];
  organizationId?: string | null;
};
export type UnifiedUpgradeDialogData = {
  account: Account;
  initialStep?: (typeof UnifiedUpgradeDialogStep)[keyof typeof UnifiedUpgradeDialogStep] | null;
  selectedPlan?: PersonalSubscriptionPricingTierId | null;
  planSelectionStepTitleOverride?: string | null;
  hideContinueWithoutUpgradingButton?: boolean;
  redirectOnCompletion?: boolean;
};

/**
 * React upgrade handoff. The full checkout lives on the React subscription route; this dialog
 * preserves plan selection and closes before navigating there, so no Angular payment UI remains.
 */
export function UnifiedUpgradeDialog() {
  const data = useDialogData<UnifiedUpgradeDialogData>();
  const ref = useDialogRef<UnifiedUpgradeDialogResult>();
  const { t } = useI18n();
  const navigate = useNavigate();
  const choose = async (plan: PersonalSubscriptionPricingTierId) => {
    await ref.close({ status: UnifiedUpgradeDialogStatus.Closed });
    await navigate(`/settings/subscription?plan=${plan}`);
  };
  return (
    <Dialog
      title={t(data.planSelectionStepTitleOverride ?? "upgradeYourAccount")}
      footer={
        !data.hideContinueWithoutUpgradingButton ? (
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => void ref.close({ status: UnifiedUpgradeDialogStatus.Closed })}
          >
            {t("continueWithoutUpgrading")}
          </Button>
        ) : undefined
      }
    >
      <div className="tw-grid tw-grid-cols-1 md:tw-grid-cols-2 tw-gap-4">
        <Card>
          <h3>{t("premium")}</h3>
          <Button
            type="button"
            buttonType="primary"
            onClick={(): void => void choose(PersonalSubscriptionPricingTierIds.Premium)}
          >
            {t("select")}
          </Button>
        </Card>
        <Card>
          <h3>{t("families")}</h3>
          <Button
            type="button"
            buttonType="primary"
            onClick={(): void => void choose(PersonalSubscriptionPricingTierIds.Families)}
          >
            {t("select")}
          </Button>
        </Card>
      </div>
    </Dialog>
  );
}

export const PremiumOrgUpgradeDialogStatus = {
  Closed: "closed",
  UpgradedToFamilies: "upgradedToFamilies",
  UpgradedToTeams: "upgradedToTeams",
  UpgradedToEnterprise: "upgradedToEnterprise",
} as const;
export type PremiumOrgUpgradeDialogResult = {
  status: (typeof PremiumOrgUpgradeDialogStatus)[keyof typeof PremiumOrgUpgradeDialogStatus];
  organizationId?: string | null;
};
export type PremiumOrgUpgradeDialogData = {
  account: Account;
  selectedPlan?: BusinessSubscriptionPricingTierId | PersonalSubscriptionPricingTierId | null;
  redirectOnCompletion?: boolean;
};

export function PremiumOrgUpgradeDialog() {
  const data = useDialogData<PremiumOrgUpgradeDialogData>();
  const ref = useDialogRef<PremiumOrgUpgradeDialogResult>();
  const { t } = useI18n();
  const navigate = useNavigate();
  const continueUpgrade = async () => {
    await ref.close({ status: PremiumOrgUpgradeDialogStatus.Closed });
    await navigate(
      `/settings/subscription?upgradeOrganization=true${data.selectedPlan ? `&plan=${data.selectedPlan}` : ""}`,
    );
  };
  return (
    <Dialog
      title={t("upgradeOrganization")}
      footer={
        <>
          <Button type="button" buttonType="primary" onClick={(): void => void continueUpgrade()}>
            {t("continue")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={(): void => void ref.close({ status: PremiumOrgUpgradeDialogStatus.Closed })}
          >
            {t("close")}
          </Button>
        </>
      }
    >
      {t("premiumOrgUpgradeDescription")}
    </Dialog>
  );
}
