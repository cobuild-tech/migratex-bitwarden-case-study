import { useMemo } from "react";

import { Button, Callout } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { UpgradeFlowService } from "../../app/billing/individual/upgrade/services/upgrade-flow.service";

/** React ports of the two premium upgrade controls formerly hosted from Angular. */
export function UpgradeNavButton() {
  const { t } = useI18n();
  const upgrade = useService(UpgradeFlowService);
  return (
    <div className="tw-px-2 tw-mt-3 tw-mb-2 tw-h-10">
      <div className="tw-rounded-full tw-bg-primary-100 tw-size-full">
        <button
          type="button"
          className="tw-py-1.5 tw-px-4 tw-flex tw-gap-2 tw-items-center tw-size-full focus-visible:tw-ring-2 focus-visible:tw-ring-offset-0 focus:tw-outline-none focus-visible:tw-outline-none focus-visible:tw-ring-text-alt2 focus-visible:tw-z-10 tw-font-medium tw-rounded-full tw-transition tw-border tw-border-solid tw-text-left tw-bg-primary-100 tw-text-primary-600 tw-border-primary-600 hover:tw-bg-hover-default hover:tw-text-primary-700 hover:tw-border-primary-700"
          onClick={(): void => {
            void upgrade.upgrade();
          }}
        >
          <i className="bwi bwi-premium" aria-hidden="true" />
          {t("upgradeYourPlan")}
        </button>
      </div>
    </div>
  );
}

export function UpgradeCallout() {
  const { t } = useI18n();
  const upgrade = useService(UpgradeFlowService);
  const dismissed$ = useMemo(() => upgrade.calloutDismissed$, [upgrade]);
  const dismissed = useObservable(dismissed$, true);
  if (dismissed) return null;
  return (
    <Callout
      className="[&_aside]:!tw-m-0"
      type="info"
      icon="bwi-premium"
      title={t("upgradeYourPlan")}
      onDismiss={() => void upgrade.dismissCallout()}
      end={
        <Button
          id="upgrade-callout_button_upgrade"
          type="button"
          buttonType="primary"
          endIcon="bwi-arrow-right"
          onClick={(): void => {
            void upgrade.upgrade();
          }}
        >
          {t("upgradeNow")}
        </Button>
      }
    >
      {t("getAdvancedOnlineSecurityWithBitwardenPremium")}
    </Callout>
  );
}
