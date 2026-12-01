import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import {
  BusinessSubscriptionPricingTierId,
  PersonalSubscriptionPricingTierId,
} from "@bitwarden/common/billing/types/subscription-pricing-tier";
import { Button, Dialog, useDialogData, useDialogRef } from "@bitwarden/react-components";
import { useI18n, useNavigate } from "@bitwarden/react-core";

export {
  openUnifiedUpgradeDialog,
  UnifiedUpgradeDialog,
  UnifiedUpgradeDialogStatus,
  UnifiedUpgradeDialogStep,
} from "./unified-upgrade-dialog";
export type {
  UnifiedUpgradeDialogData,
  UnifiedUpgradeDialogResult,
} from "./unified-upgrade-dialog";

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
