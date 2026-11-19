import { ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import { of, switchMap } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { CollectionId, OrganizationId, UserId } from "@bitwarden/common/types/guid";
import {
  IconTile,
  IconTileOptions,
  NavGroup,
  NavItem,
  NavSection,
  NavSectionEmpty,
} from "@bitwarden/react-components";
import {
  useActiveFlags,
  useI18n,
  useIsActive,
  useObservable,
  useService,
} from "@bitwarden/react-core";

import { CoachmarkService } from "../components/coachmark/coachmark.service";
import {
  PinnedFolderNode,
  resolvePinnedFolderNodes,
} from "../components/vault-pinned-nav/pinned-shared-folder-nodes";
import { ALL_ITEMS_ICON_TILE, navIconTile } from "../models/vault-icon-tile";
import {
  VaultNavItemType,
  VaultNavItemViewModel,
  VaultsNavViewModel,
} from "../models/vault-nav-view-model";
import { PinnedSharedFoldersService } from "../services/pinned-shared-folders.service";
import { VaultNavService } from "../services/vault-nav.service";

import { useRouteHref } from "./use-route-href";
import { useSignalValue } from "./use-signal-value";
import {
  coachmarkExpands,
  coachmarkVaultId,
  currentPageRoute,
  exactMatchRoutes,
  navQueryParamsHandling,
  pinnedFolderRoutes,
  vaultNavLayout,
  vaultNavRoutes,
} from "./vault-nav-section-data";

const NO_COLLECTIONS: CollectionView[] = [];
const NO_PINNED_IDS: CollectionId[] = [];

function NavTile({ tile }: { tile: IconTileOptions }) {
  return (
    <IconTile
      icon={tile.icon}
      variant={tile.variant ?? "primary"}
      color={tile.color}
      emphasis={tile.emphasis ?? "subtle"}
      size="sm"
    />
  );
}

export type VaultNavSectionProps = {
  /**
   * The `VAULT_NAV_ORGANIZATION_OPTIONS` component: the ⋮ menu each organization group shows at its
   * end (web passes its React `OrganizationOptions`). Omitted renders no menu, as without the token.
   */
  renderOrganizationOptions?: (organizationId: OrganizationId) => ReactNode;
};

/**
 * React port of `VaultNavSectionComponent` (`vault-nav-section`): the Password Manager side-nav
 * Vaults section from the shared {@link VaultNavService} view-model. Must render inside a
 * `SideNavProvider`.
 */
export function VaultNavSection({ renderOrganizationOptions }: VaultNavSectionProps) {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const vaultNavService = useService(VaultNavService);
  const coachmark = useService(CoachmarkService);

  const nav$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => vaultNavService.viewModel$(userId)),
      ),
    [accountService, vaultNavService],
  );
  const nav = useObservable<VaultsNavViewModel | undefined>(nav$, undefined);
  const activeStep = useSignalValue(coachmark.activeStepId);

  const routes = useMemo(() => vaultNavRoutes(nav), [nav]);
  const exactRoutes = useMemo(() => exactMatchRoutes(routes), [routes]);
  const exactActive = useActiveFlags(exactRoutes, { exact: true });
  const current = currentPageRoute(exactRoutes, exactActive);
  // Entries on `routerLinkActive`'s default subset match: the personal vault and Shared folders.
  const subsetRoutes = useMemo(
    () => [...routes.vaults.values(), ...routes.sharedFolders.values()],
    [routes],
  );
  const subsetActive = useActiveFlags(subsetRoutes);

  const href = useRouteHref();
  const linkTo = (route: string[] | undefined) =>
    href(route, navQueryParamsHandling(route, current) === "preserve");
  const exactIsActive = (route: string[] | undefined) =>
    route != null && exactActive[exactRoutes.indexOf(route)] === true;
  const subsetIsActive = (route: string[] | undefined) =>
    route != null && subsetActive[subsetRoutes.indexOf(route)] === true;

  // `pinnedFolderInViewIds`: the organizations whose Pinned section holds the folder in view.
  const [pinnedInView, setPinnedInView] = useState<ReadonlySet<string>>(() => new Set());
  const setPinnedFolderInView = useCallback((vaultId: string, inView: boolean) => {
    setPinnedInView((ids) => {
      if (ids.has(vaultId) === inView) {
        return ids;
      }
      const next = new Set(ids);
      if (inView) {
        next.add(vaultId);
      } else {
        next.delete(vaultId);
      }
      return next;
    });
  }, []);

  if (nav == null) {
    return null;
  }

  const targetVaultId = coachmarkVaultId(nav);
  const layout = vaultNavLayout(nav);

  const vaultGroups = nav.vaults.map((vault) =>
    vault.type === VaultNavItemType.Personal ? (
      <NavItem
        key={vault.id}
        text={vault.label}
        href={linkTo(routes.vaults.get(vault.id))}
        active={subsetIsActive(routes.vaults.get(vault.id))}
        start={<NavTile tile={navIconTile(vault)} />}
      />
    ) : (
      <OrganizationGroup
        key={vault.id}
        vault={vault}
        open={
          nav.organizationDataOwnership || coachmarkExpands(activeStep, vault.id, targetVaultId)
        }
        vaultHref={linkTo(routes.vaults.get(vault.id))}
        vaultActive={exactIsActive(routes.vaults.get(vault.id))}
        myItemsHref={linkTo(routes.myItems.get(vault.id))}
        myItemsActive={exactIsActive(routes.myItems.get(vault.id))}
        sharedFoldersHref={linkTo(routes.sharedFolders.get(vault.id))}
        sharedFoldersActive={
          subsetIsActive(routes.sharedFolders.get(vault.id)) && !pinnedInView.has(vault.id)
        }
        organizationOptions={renderOrganizationOptions?.(vault.id as OrganizationId)}
        onPinnedFolderInViewChange={setPinnedFolderInView}
      />
    ),
  );

  return (
    <>
      {nav.vaults.length > 1 && (
        <NavItem
          className="tw-mb-2"
          text={t("allItems")}
          href={linkTo(routes.allItems)}
          active={exactIsActive(routes.allItems)}
          start={<NavTile tile={ALL_ITEMS_ICON_TILE} />}
        />
      )}
      {layout === "personalOnly" && (
        // A lone vault still routes to /vault; only the label differs.
        <NavItem
          text={nav.vaults[0].label}
          href={linkTo(routes.allItems)}
          active={exactIsActive(routes.allItems)}
          start={<NavTile tile={navIconTile(nav.vaults[0])} />}
        />
      )}
      {layout === "vaultsSection" && <NavSection label={t("vaults")}>{vaultGroups}</NavSection>}
      {layout === "ownershipGroups" && vaultGroups}
    </>
  );
}

function OrganizationGroup({
  vault,
  open,
  vaultHref,
  vaultActive,
  myItemsHref,
  myItemsActive,
  sharedFoldersHref,
  sharedFoldersActive,
  organizationOptions,
  onPinnedFolderInViewChange,
}: {
  vault: VaultNavItemViewModel;
  open: boolean;
  vaultHref: string | undefined;
  vaultActive: boolean;
  myItemsHref: string | undefined;
  myItemsActive: boolean;
  sharedFoldersHref: string | undefined;
  sharedFoldersActive: boolean;
  organizationOptions: ReactNode;
  onPinnedFolderInViewChange: (vaultId: string, inView: boolean) => void;
}) {
  const { t } = useI18n();
  const onFolderInViewChange = useCallback(
    (inView: boolean) => onPinnedFolderInViewChange(vault.id, inView),
    [onPinnedFolderInViewChange, vault.id],
  );
  return (
    // `bitHoverRevealContainer`: the options menu shows on hover or focus within the group row.
    <div className="tw-group">
      <NavGroup
        text={vault.label}
        open={open}
        start={<NavTile tile={navIconTile(vault)} />}
        end={
          <>
            {!vault.enabled && (
              <i
                className="bwi bwi-exclamation-triangle"
                role="img"
                aria-label={t("organizationIsDisabled")}
                title={t("organizationIsDisabled")}
              />
            )}
            {organizationOptions != null && (
              <span
                className="tw-flex tw-opacity-0 group-hover:tw-opacity-100 focus-within:tw-opacity-100"
                onClick={(event) => event.stopPropagation()}
              >
                {organizationOptions}
              </span>
            )}
          </>
        }
      >
        <NavItem
          icon="bwi-list-alt"
          text={t("allVaultItems")}
          href={vaultHref}
          active={vaultActive}
        />
        {vault.defaultUserCollectionId && (
          <NavItem
            icon="bwi-user"
            text={t("myItemsV2")}
            href={myItemsHref}
            active={myItemsActive}
          />
        )}
        {/*
          Left on the default subset match, so it also lights on the folder drill-ins nested beneath
          it. A folder in the Pinned section has its own entry, so this one stays unlit for it.
        */}
        <NavItem
          icon="bwi-shared-folder"
          text={t("sharedFolders")}
          href={sharedFoldersHref}
          active={sharedFoldersActive}
        />
        <VaultPinnedNav
          organizationId={vault.id as OrganizationId}
          onFolderInViewChange={onFolderInViewChange}
        />
      </NavGroup>
    </div>
  );
}

export type VaultPinnedNavProps = {
  organizationId: OrganizationId;
  /** `folderInViewChange`: whether the page in view is one of this section's folders. */
  onFolderInViewChange?: (inView: boolean) => void;
};

/**
 * React port of `VaultPinnedNavComponent` (`vault-pinned-nav`): the "Pinned" section of one
 * organization's side-nav group. With nothing pinned it shows a dismissible hint until dismissed.
 */
export function VaultPinnedNav({ organizationId, onFolderInViewChange }: VaultPinnedNavProps) {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const collectionService = useService(CollectionService);
  const pinnedSharedFolders = useService(PinnedSharedFoldersService);

  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);
  const userId = useObservable<UserId | undefined>(userId$, undefined);
  const pinnedIds = useObservable(
    useMemo(
      () => (userId == null ? of(NO_PINNED_IDS) : pinnedSharedFolders.pinnedIds$(userId)),
      [pinnedSharedFolders, userId],
    ),
    NO_PINNED_IDS,
  );
  // Unknown until the state loads; assuming dismissed keeps the hint from flashing in.
  const emptyStateDismissed = useObservable(
    useMemo(
      () => (userId == null ? of(true) : pinnedSharedFolders.emptyStateDismissed$(userId)),
      [pinnedSharedFolders, userId],
    ),
    true,
  );
  const collections = useObservable(
    useMemo(
      () => (userId == null ? of(NO_COLLECTIONS) : collectionService.decryptedCollections$(userId)),
      [collectionService, userId],
    ),
    NO_COLLECTIONS,
  );

  const nodes = useMemo(
    () => resolvePinnedFolderNodes({ organizationId, collections, pinnedIds }),
    [organizationId, collections, pinnedIds],
  );
  const routes = useMemo(() => pinnedFolderRoutes(organizationId, nodes), [organizationId, nodes]);
  const folderActive = useActiveFlags(
    useMemo(() => [...routes.values()], [routes]),
    {
      exact: true,
    },
  );
  const folderInView = folderActive.some((active) => active);

  useEffect(() => {
    onFolderInViewChange?.(folderInView);
  }, [folderInView, onFolderInViewChange]);

  const dismissEmptyState = async () => {
    if (userId != null) {
      await pinnedSharedFolders.dismissEmptyState(userId);
    }
  };

  if (nodes.length > 0) {
    return (
      <NavSection label={t("pinned")} icon="bwi-pin">
        {nodes.map((node) => (
          <VaultPinnedNavNode key={node.id} node={node} routes={routes} />
        ))}
      </NavSection>
    );
  }
  if (!emptyStateDismissed) {
    return (
      <NavSection label={t("pinned")} icon="bwi-pin">
        <NavSectionEmpty onDismiss={() => void dismissEmptyState()}>
          {t("pinnedEmptyStatePrefix")} <strong>{t("pinToSidebar")}</strong>{" "}
          {t("pinnedEmptyStateSuffix")}
        </NavSectionEmpty>
      </NavSection>
    );
  }
  return null;
}

/**
 * React port of `VaultPinnedNavNodeComponent`: a group with a chevron when folders are nested
 * beneath it (the row navigates, only the chevron toggles), a plain item otherwise.
 */
export function VaultPinnedNavNode({
  node,
  routes,
}: {
  node: PinnedFolderNode;
  routes: ReadonlyMap<CollectionId, string[]>;
}) {
  const href = useRouteHref();
  const route = routes.get(node.id);
  // The group keeps its active styles while its own folder is in view (`forceActiveStyles`).
  const exactActive = useIsActive(route ?? [], false, true) && route != null;
  const subsetActive = useIsActive(route ?? [], false, false) && route != null;

  if (node.children.length > 0) {
    return (
      <NavGroup
        icon="bwi-shared-folder"
        text={node.name}
        href={href(route)}
        active={exactActive}
        disableToggleOnClick
      >
        {node.children.map((child) => (
          <VaultPinnedNavNode key={child.id} node={child} routes={routes} />
        ))}
      </NavGroup>
    );
  }
  return (
    <NavItem icon="bwi-shared-folder" text={node.name} href={href(route)} active={subsetActive} />
  );
}
