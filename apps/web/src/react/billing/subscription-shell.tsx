import { useMemo } from "react";
import { catchError, from, map, of, switchMap } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Breadcrumb, Breadcrumbs, TabNavBar } from "@bitwarden/react-components";
import {
  useI18n,
  useIsActive,
  useNavigate,
  useObservable,
  useService,
} from "@bitwarden/react-core";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import { AngularRouterOutlet } from "../angular-router-outlet";
import { WebHeader } from "../web-header";

const SUBSCRIPTION_PATH = "/settings/subscription";

/** A `bit-tab-link`: a hash href (the web app uses hash routing) and `routerLinkActive`. */
function useTab(segment: string, label: string) {
  const active = useIsActive([SUBSCRIPTION_PATH, segment]);
  return { label, href: `#${SUBSCRIPTION_PATH}/${segment}`, active };
}

/**
 * React port of `SubscriptionComponent` (`#/settings/subscription`): header, VFO1 breadcrumbs and
 * the tab bar (hidden when self-hosted). The children stay routes, rendered through
 * {@link AngularRouterOutlet}. Unlike the security shell, the original has no `bit-container`.
 */
export function SubscriptionShellPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const billingClient = useService(AccountBillingClient);
  const config = useService(ConfigService);
  const log = useService(LogService);
  const platformUtils = useService(PlatformUtilsService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);
  // `ngOnInit` reads it once.
  const selfHosted = useMemo(() => platformUtils.isSelfHost(), [platformUtils]);

  // Quirk kept: a failed lookup is logged and treated as "no subscription" (links to premium).
  const showSubscriptionPageLink$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        switchMap((account) => {
          if (!account) {
            return of(false);
          }
          return from(billingClient.getSubscription()).pipe(
            map((subscription) => !!subscription),
            catchError((error: unknown) => {
              log.error("Failed to fetch subscription for tab link", error);
              return of(false);
            }),
          );
        }),
      ),
    [accounts, billingClient, log],
  );
  // `| async` starts as null, so the link points at premium until the lookup resolves.
  const showSubscriptionPageLink = useObservable(showSubscriptionPageLink$, false);

  const tabs = [
    useTab(showSubscriptionPageLink ? "user-subscription" : "premium", t("subscription")),
    useTab("payment-details", t("paymentDetails")),
    useTab("billing-history", t("billingHistory")),
  ];

  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("subscription")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader
        title={t("subscription")}
        breadcrumbs={breadcrumbs}
        tabs={selfHosted ? undefined : <TabNavBar links={tabs} />}
      />
      <AngularRouterOutlet />
    </>
  );
}
