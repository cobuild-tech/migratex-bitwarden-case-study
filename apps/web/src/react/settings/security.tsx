import { useMemo } from "react";
import { map, of, switchMap } from "rxjs";

import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { Breadcrumb, Breadcrumbs, Container, TabNavBar } from "@bitwarden/react-components";
import {
  useI18n,
  useIsActive,
  useNavigate,
  useObservable,
  useService,
} from "@bitwarden/react-core";

import { AngularRouterOutlet } from "../angular-router-outlet";
import { WebHeader } from "../web-header";

const SECURITY_PATH = "/settings/security";

/** A `bit-tab-link`: a hash href (the web app uses hash routing) and `routerLinkActive`. */
function useTab(segment: string, label: string) {
  const active = useIsActive([SECURITY_PATH, segment]);
  return { label, href: `#${SECURITY_PATH}/${segment}`, active };
}

/**
 * React port of `SecurityComponent` (`#/settings/security`): header, breadcrumbs and the tab bar.
 * The tabs are still Angular child routes, rendered through {@link AngularRouterOutlet}.
 */
export function SecurityPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const decryptionOptions = useService(UserDecryptionOptionsServiceAbstraction);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);

  // `showChangePassword` starts true and is replaced once ngOnInit resolves.
  const showChangePassword$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        map((account) => account?.id ?? null),
        switchMap((userId) =>
          userId ? decryptionOptions.hasMasterPasswordById$(userId) : of(false),
        ),
      ),
    [accounts, decryptionOptions],
  );
  const showChangePassword = useObservable(showChangePassword$, true);

  const tabs = [
    useTab("session-timeout", t("sessionTimeoutHeader")),
    useTab("password", t("masterPassword")),
    useTab("two-factor", t("twoStepLogin")),
    useTab("device-management", t("devices")),
    useTab("security-keys", t("keys")),
  ];
  const links = showChangePassword ? tabs : tabs.filter((_, i) => i !== 1);

  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("security")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader
        title={t("security")}
        breadcrumbs={breadcrumbs}
        tabs={<TabNavBar links={links} />}
      />
      <Container>
        <AngularRouterOutlet />
      </Container>
    </>
  );
}
