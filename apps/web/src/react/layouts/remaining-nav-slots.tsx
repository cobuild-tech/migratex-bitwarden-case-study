import { MouseEvent, useMemo } from "react";
import { combineLatest, firstValueFrom, map, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { ChipAction, NavGroup, NavItem } from "@bitwarden/react-components";
import {
  useActiveFlags,
  useI18n,
  useNavigate,
  useObservable,
  useRouteHref,
  useService,
} from "@bitwarden/react-core";

import { FreeFamiliesPolicyService } from "../../app/billing/services/free-families-policy.service";

export function VaultManageNav() {
  const { t } = useI18n();
  const href = useRouteHref();
  const navigate = useNavigate();
  const accounts = useService(AccountService);
  const archive = useService(CipherArchiveService);
  const premium = useService(PremiumUpgradePromptService);
  const canArchive$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((id) => archive.userCanArchive$(id)),
      ),
    [accounts, archive],
  );
  const canArchive = useObservable(canArchive$, true);
  const [archiveActive, trashActive] = useActiveFlags(["/vault/archive", "/vault/trash"], {
    exact: true,
  });
  const selectArchive = async () => {
    if (archiveActive) return;
    if (!canArchive) {
      const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
      const archived = await firstValueFrom(archive.archivedCiphers$(userId));
      if (archived.length === 0) {
        await premium.promptForPremium();
        return;
      }
    }
    await navigate(["/vault/archive"]);
  };
  return (
    <div className="tw-flex tw-flex-col tw-gap-0.5">
      <NavItem icon="bwi-folder" text={t("myFolders")} href={href("/folders")} />
      <NavItem
        icon="bwi-archive"
        text={t("archiveNoun")}
        active={archiveActive}
        onClick={() => void selectArchive()}
        end={
          !canArchive ? (
            <ChipAction
              type="button"
              startIcon="bwi-diamond"
              label={t("upgrade")}
              size="small"
              onClick={(event: MouseEvent<HTMLButtonElement>) => {
                event.stopPropagation();
                void premium.promptForPremium();
              }}
            />
          ) : undefined
        }
      />
      <NavItem
        icon="bwi-trash"
        text={t("trash")}
        href={href("/vault/trash")}
        active={trashActive}
      />
    </div>
  );
}

export function PamUserNavSlot() {
  const { t } = useI18n();
  const href = useRouteHref();
  const config = useService(ConfigService);
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const show$ = useMemo(
    () =>
      combineLatest([
        config.getFeatureFlag$(FeatureFlag.Pam),
        accounts.activeAccount$.pipe(
          getUserId,
          switchMap((id) => organizations.organizations$(id)),
          map((items) => items.some((organization) => organization.usePam)),
        ),
      ]).pipe(map(([enabled, member]) => enabled && member)),
    [accounts, config, organizations],
  );
  return useObservable(show$, false) ? (
    <NavItem icon="bwi-lock-encrypted" text={t("pamAccessRequestsTitle")} href={href("/pam")} />
  ) : null;
}

export function PamOrgNavSlot({ organization }: { organization: Organization }) {
  const { t } = useI18n();
  const href = useRouteHref();
  const config = useService(ConfigService);
  const enabled = useObservable(
    useMemo(() => config.getFeatureFlag$(FeatureFlag.Pam), [config]),
    false,
  );
  return enabled && organization.canManageAccessRules ? (
    <NavGroup icon="bwi-lock-encrypted" text={t("privilegedControls")} href={href("pam")}>
      <NavItem text={t("pamAccessRules")} href={href("pam/access-rules")} />
    </NavGroup>
  ) : null;
}

export function FreeFamiliesNavItem() {
  const { t } = useI18n();
  const href = useRouteHref();
  const policy = useService(FreeFamiliesPolicyService);
  const show = useObservable(policy.showFreeFamilies$, false);
  return show ? (
    <NavItem text={t("sponsoredFamilies")} href={href("/settings/sponsored-families")} />
  ) : null;
}
