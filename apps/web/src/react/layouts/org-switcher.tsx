import { useMemo, useState } from "react";
import { combineLatest, map, of, switchMap } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { IconTile, NavDivider, NavGroup, NavItem } from "@bitwarden/react-components";
import {
  useActiveFlags,
  useI18n,
  useObservable,
  useParams,
  useRouteHref,
  useService,
} from "@bitwarden/react-core";
import { orgIconTile } from "@bitwarden/vault/models/vault-icon-tile";

import { useFeatureFlag } from "./layout-hooks";

export type OrgSwitcherProps = {
  /** `[filter]`: which organizations are listed. */
  filter?: (org: Organization) => boolean;
  /** `[hideNewButton]` */
  hideNewButton?: boolean;
  /**
   * Where an organization's home lives: Angular's `['../', org.id]` resolved against the
   * layout's route, `/organizations` for the Admin Console and `/sm` for Secrets Manager.
   */
  basePath: "/organizations" | "/sm";
};

/** React port of `OrgSwitcherComponent` (`org-switcher`). */
export function OrgSwitcher({
  filter = () => true,
  hideNewButton = false,
  basePath,
}: OrgSwitcherProps) {
  const { t } = useI18n();
  const organizationService = useService(OrganizationService);
  const accountService = useService(AccountService);
  const href = useRouteHref();
  const params = useParams();
  const vfo1 = useFeatureFlag(FeatureFlag.VFO1Foundation);
  // `undefined` leaves the group to its own toggle; selecting an organization closes it.
  const [open, setOpen] = useState<boolean | undefined>(undefined);

  const organizations$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        switchMap((account) =>
          account == null
            ? of([] as Organization[])
            : organizationService.organizations$(account.id),
        ),
        map((orgs) => orgs.filter(filter).sort((a, b) => a.name.localeCompare(b.name))),
      ),
    // `filter` is a stable module-level predicate in every caller.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [accountService, organizationService],
  );
  const organizations = useObservable(
    useMemo(() => combineLatest([organizations$]).pipe(map(([orgs]) => orgs)), [organizations$]),
    [] as Organization[],
  );
  const active = organizations.find((org) => org.id === params.organizationId);
  const routes = useMemo(
    () => organizations.map((org) => `${basePath}/${org.id}`),
    [organizations, basePath],
  );
  const exact = useActiveFlags(routes, { exact: true });

  if (active == null) {
    return null;
  }
  const label = (name: string) => `${t("organization")} ${name}`;
  const warning = (
    <i
      className="bwi bwi-exclamation-triangle tw-my-auto"
      role="img"
      aria-label={t("organizationIsDisabled")}
      title={t("organizationIsDisabled")}
    />
  );
  const tile = orgIconTile(active.productTierType);

  return (
    <>
      <NavGroup
        text={active.name}
        ariaLabel={label(active.name)}
        icon="bwi-business"
        href={href(`${basePath}/${active.id}`)}
        active={exact[organizations.indexOf(active)] === true}
        open={open}
        start={
          <IconTile
            icon={tile.icon}
            variant={tile.variant ?? "primary"}
            emphasis={tile.emphasis ?? "subtle"}
            size="sm"
          />
        }
        end={active.enabled ? undefined : warning}
      >
        {organizations.map((org, index) => (
          <NavItem
            key={org.id}
            text={org.name}
            ariaLabel={label(org.name)}
            href={href(`${basePath}/${org.id}`)}
            active={exact[index] === true}
            onClick={() => {
              // Reset afterwards so the next selection is a change `NavGroup` applies again.
              setOpen(false);
              setTimeout(() => setOpen(undefined), 0);
            }}
            end={org.enabled ? undefined : warning}
          />
        ))}
        {!hideNewButton && !vfo1 && (
          <NavItem
            icon="bwi-plus"
            text={t("newOrganization")}
            href={href("/create-organization")}
          />
        )}
        {!vfo1 && <NavDivider />}
      </NavGroup>
      {vfo1 && (
        <div className="-tw-mx-3">
          <NavDivider />
        </div>
      )}
    </>
  );
}
