import { useMemo } from "react";
import { firstValueFrom, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Button, Callout } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { Vfo1TourCalloutService } from "../services/vfo1-tour-callout.service";

/**
 * React port of `VaultTourCalloutComponent` (`vault-tour-callout`). The VFO1 walkthrough itself
 * (`Vfo1TourCalloutService` → `CoachmarkService`) stays Angular.
 */
export function VaultTourCallout() {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const calloutService = useService(Vfo1TourCalloutService);

  const show$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => calloutService.show$(userId)),
      ),
    [accountService, calloutService],
  );
  const show = useObservable(show$, false);

  if (!show) {
    return null;
  }

  const dismiss = async () => {
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
    await calloutService.dismiss(userId);
  };

  return (
    <Callout
      className="[&_aside]:!tw-m-0"
      type="info"
      icon="bwi-rocket"
      title={t("whatsNew")}
      onDismiss={() => void dismiss()}
      end={
        <Button
          buttonType="primary"
          endIcon="bwi-arrow-right"
          onClick={(): void => void calloutService.startTour()}
        >
          {t("exploreTheNewVault")}
        </Button>
      }
    >
      {t("tourTheNewVaultDescription")}
    </Callout>
  );
}
