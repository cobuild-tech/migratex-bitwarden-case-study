import { useEffect, useMemo, useRef } from "react";
import {
  combineLatest,
  distinctUntilChanged,
  firstValueFrom,
  map,
  Observable,
  shareReplay,
  switchMap,
  take,
} from "rxjs";

import { singleOrganizationPolicyApplies$ } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { CipherArchiveService } from "@bitwarden/common/vault/abstractions/cipher-archive.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { Link, Search, SearchHandle } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";
import { VaultFilterService as VaultFilterService } from "@bitwarden/vault/abstractions/vault-filter.service";
import { VaultFilter as VaultFilterModel } from "@bitwarden/vault/models/vault-filter.model";
import { VaultFilterType } from "@bitwarden/vault/models/vault-filter-section.type";
import {
  CipherStatus,
  CipherTypeFilter,
  CollectionFilter,
  FolderFilter,
  OrganizationFilter,
} from "@bitwarden/vault/models/vault-filter.type";
import { PremiumBadge } from "@bitwarden/vault/react/vault-icon";
import { useVfo1Enabled } from "@bitwarden/vault/react/cipher-view-sections";

import { OrganizationOptions } from "./organization-options";
import {
  ALL_ITEMS_FILTER,
  allowedTypeFilters,
  archivePromptsForPremium,
  isFilterNodeSelected,
  organizationAddAction,
  organizationHeaderVisible,
  searchPlaceholderKey,
  toggledCollapsedNodes,
} from "./vault-filter-data";

type AnyNode = TreeNode<VaultFilterType>;

/** React counterpart of `VaultFilterSection`; the options component is fixed to org options. */
export type FilterSectionModel = {
  key: "organization" | "type" | "folder" | "collection" | "archive" | "trash";
  data$: Observable<AnyNode>;
  showHeader: boolean;
  isSelectable: boolean;
  action: (node: AnyNode) => Promise<void> | void;
  add?: { text: string; route: string };
  edit?: { filterName: string; action: (filter: VaultFilterType) => void };
  organizationOptions?: boolean;
  premiumBadge?: boolean;
  blockFilterAction?: () => Promise<void>;
  divider?: boolean;
};

export type VaultFilterProps = {
  /**
   * The active filter. As in Angular, selecting a filter sets its `selected*Node` properties; the
   * `RoutedVaultFilterBridge` turns those writes into navigations.
   */
  activeFilter: VaultFilterModel;
  searchText: string;
  onSearchTextChange: (text: string) => void;
  onEditFolder: (folder: FolderFilter) => void;
  /** Receives the organization section, for the page's `applyOrganizationFilter`. */
  onSectionsReady?: (sections: { organization: FilterSectionModel }) => void;
};

/** React `VaultFilterComponent` (`app-vault-filter`), the legacy vault's filter column. */
export function VaultFilter({
  activeFilter,
  searchText,
  onSearchTextChange,
  onEditFolder,
  onSectionsReady,
}: VaultFilterProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const sections = useFilterSections(activeFilter, onEditFolder, vfo1);
  useSelectAllItemsOnLoad(activeFilter, sections?.type);

  const organizationSection = sections?.organization;
  useEffect(() => {
    if (organizationSection) {
      onSectionsReady?.({ organization: organizationSection });
    }
  }, [organizationSection, onSectionsReady]);

  return (
    <div
      className="tw-border tw-border-solid tw-border-secondary-300 tw-rounded"
      data-testid="filters"
    >
      {!sections ? (
        <div className="tw-text-center tw-p-5">
          <i className="bwi bwi-spinner bwi-spin" aria-hidden="true" />
        </div>
      ) : (
        <div>
          <div
            className="tw-bg-background-alt tw-border-0 tw-border-b tw-border-solid tw-border-secondary-100 tw-rounded-t tw-px-5 tw-py-2.5 tw-font-medium tw-uppercase"
            data-testid="filters-header"
          >
            {t("filters")}
            <Link
              className="tw-float-right"
              href="https://bitwarden.com/help/searching-vault/"
              target="_blank"
              rel="noreferrer"
              title={t("learnMoreAboutSearchingYourVault")}
              aria-label={t("learnMoreAboutSearchingYourVault")}
              startIcon="bwi-question-circle"
            />
          </div>
          <div className="tw-p-5" data-testid="filters-body">
            <div className="tw-mb-4">
              <AutofocusSearch
                placeholder={t(searchPlaceholderKey(activeFilter, vfo1))}
                value={searchText}
                onChange={onSearchTextChange}
              />
            </div>
            {FILTER_ORDER.map((key) => (
              <div className="filter" key={key}>
                <VaultFilterSection
                  activeFilter={activeFilter}
                  section={sections[key]}
                  isCollectionFilter={key === "collection"}
                />
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const FILTER_ORDER = ["organization", "type", "folder", "collection", "archive", "trash"] as const;

/** `appAutofocus` on `<bit-search>`. */
function AutofocusSearch(props: {
  placeholder: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const ref = useRef<SearchHandle>(null);
  useEffect(() => {
    ref.current?.getFocusTarget()?.focus();
  }, []);
  return <Search ref={ref} id="search" autocomplete="off" {...props} />;
}

/** `ngOnInit`: selects the type tree's root ("All items") once the type tree first loads. */
function useSelectAllItemsOnLoad(activeFilter: VaultFilterModel, type?: FilterSectionModel) {
  const done = useRef(false);
  useEffect(() => {
    if (done.current || !type) {
      return;
    }
    done.current = true;
    let cancelled = false;
    void firstValueFrom(type.data$).then((root) => {
      if (!cancelled) {
        activeFilter.selectedCipherTypeNode = root as TreeNode<CipherTypeFilter>;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeFilter, type]);
}

type Sections = Record<FilterSectionModel["key"], FilterSectionModel>;

/** `buildAllFilters`, kept live: the org section follows policy changes, as Angular re-builds it. */
export function useFilterSections(
  activeFilter: VaultFilterModel,
  onEditFolder: (folder: FolderFilter) => void,
  vfo1: boolean,
  options: { excludeTypes?: CipherStatus[]; organizationId?: string } = {},
): Sections | undefined {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const policyService = useService(PolicyService);
  const vaultFilterService = useService(VaultFilterService);
  const restrictedItemTypesService = useService(RestrictedItemTypesService);
  const cipherService = useService(CipherService);
  const cipherArchiveService = useService(CipherArchiveService);
  const premiumUpgradePromptService = useService(PremiumUpgradePromptService);

  // The latest props, read by the actions so the section objects stay stable.
  const latest = useRef({ activeFilter, onEditFolder });
  useEffect(() => {
    latest.current = { activeFilter, onEditFolder };
  });

  const { excludeTypes, organizationId } = options;
  const excludeKey = (excludeTypes ?? []).join(",");

  const sections$ = useMemo(() => {
    const userId$ = accountService.activeAccount$.pipe(getUserId);

    const applyType = (node: AnyNode) => {
      const filter = latest.current.activeFilter;
      filter.resetFilter();
      filter.selectedCipherTypeNode = node as TreeNode<CipherTypeFilter>;
    };

    const applyOrganization = async (node: AnyNode) => {
      const orgNode = node as TreeNode<OrganizationFilter>;
      const filter = latest.current.activeFilter;
      if (orgNode?.node.id === "AllVaults") {
        filter.resetOrganization();
      } else {
        filter.selectedOrganizationNode = orgNode;
      }
      vaultFilterService.setOrganizationFilter(orgNode.node);
      await vaultFilterService.expandOrgFilter(await firstValueFrom(userId$));
    };

    const organization$ = userId$.pipe(
      switchMap((userId) =>
        combineLatest([
          singleOrganizationPolicyApplies$(userId, policyService),
          policyService.policyAppliesToUser$(PolicyType.OrganizationDataOwnership, userId),
        ]),
      ),
      map(([singleOrg, personalVault]): FilterSectionModel => ({
        key: "organization",
        data$: vaultFilterService.organizationTree$ as Observable<AnyNode>,
        showHeader: organizationHeaderVisible(singleOrg, personalVault),
        isSelectable: true,
        action: applyOrganization,
        organizationOptions: true,
        add: organizationAddAction(singleOrg, vfo1),
        divider: true,
      })),
    );

    const typeData$ = userId$.pipe(
      switchMap((userId) =>
        combineLatest([
          restrictedItemTypesService.restricted$,
          // Include gated ("partial") ciphers so a type present only as gated rows still surfaces.
          cipherService.cipherListViewsWithPartials$(userId),
          vaultFilterService.cipherTypeFilters$,
        ]),
      ),
      map(([restricted, ciphers, filters]) =>
        allowedTypeFilters(
          filters,
          restricted,
          ciphers,
          excludeKey ? (excludeKey.split(",") as CipherStatus[]) : [],
          organizationId,
        ),
      ),
      switchMap((allowed) => vaultFilterService.buildTypeTree(ALL_ITEMS_FILTER, allowed)),
      distinctUntilChanged(),
      shareReplay({ bufferSize: 1, refCount: true }),
    ) as Observable<AnyNode>;

    const archive$ = userId$.pipe(
      switchMap((userId) =>
        combineLatest([
          cipherArchiveService.archivedCiphers$(userId).pipe(map((c) => c.length > 0)),
          cipherArchiveService.userHasPremium$(userId),
        ]),
      ),
      map(([hasArchived, hasPremium]): FilterSectionModel => ({
        key: "archive",
        data$: vaultFilterService.buildTypeTree(
          { id: "headArchive", name: "HeadArchive", type: "archive", icon: "bwi-archive" },
          [{ id: "archive", name: t("archiveNoun"), type: "archive", icon: "bwi-archive" }],
        ) as Observable<AnyNode>,
        showHeader: false,
        isSelectable: true,
        action: applyType,
        premiumBadge: true,
        blockFilterAction: archivePromptsForPremium(hasPremium, hasArchived)
          ? async () => await premiumUpgradePromptService.promptForPremium()
          : undefined,
      })),
    );

    const fixed = {
      type: {
        key: "type",
        data$: typeData$,
        showHeader: true,
        isSelectable: true,
        action: applyType,
      },
      folder: {
        key: "folder",
        data$: vaultFilterService.folderTree$ as Observable<AnyNode>,
        showHeader: true,
        isSelectable: false,
        action: (node: AnyNode) => {
          const filter = latest.current.activeFilter;
          filter.resetFilter();
          filter.selectedFolderNode = node as TreeNode<FolderFilter>;
        },
        edit: {
          filterName: t(vfo1 ? "myFolder" : "folder"),
          action: (folder: VaultFilterType) => latest.current.onEditFolder(folder as FolderFilter),
        },
      },
      collection: {
        key: "collection",
        data$: vaultFilterService.collectionTree$ as Observable<AnyNode>,
        showHeader: true,
        isSelectable: true,
        action: (node: AnyNode) => {
          const filter = latest.current.activeFilter;
          filter.resetFilter();
          filter.selectedCollectionNode = node as TreeNode<CollectionFilter>;
        },
      },
      trash: {
        key: "trash",
        data$: vaultFilterService.buildTypeTree(
          { id: "headTrash", name: "HeadTrash", type: "trash", icon: "bwi-trash" },
          [{ id: "trash", name: t("trash"), type: "trash", icon: "bwi-trash" }],
        ) as Observable<AnyNode>,
        showHeader: false,
        isSelectable: true,
        action: applyType,
      },
    } satisfies Record<string, FilterSectionModel>;

    // The archive premium check reads once, as `addArchiveFilter` awaits it in `ngOnInit`.
    return combineLatest([organization$, archive$.pipe(take(1))]).pipe(
      map(([organization, archive]): Sections => ({ ...fixed, organization, archive })),
    );
  }, [
    accountService,
    policyService,
    vaultFilterService,
    restrictedItemTypesService,
    cipherService,
    cipherArchiveService,
    premiumUpgradePromptService,
    t,
    vfo1,
    excludeKey,
    organizationId,
  ]);

  return useObservable(sections$, undefined);
}

export type VaultFilterSectionProps = {
  activeFilter: VaultFilterModel;
  section: FilterSectionModel;
  /** Whether this is the collection section (the `shareWithCollections` coachmark anchor). */
  isCollectionFilter?: boolean;
};

/** React `VaultFilterSectionComponent` (`app-filter-section`). */
export function VaultFilterSection({ activeFilter, section }: VaultFilterSectionProps) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const accountService = useService(AccountService);
  const vaultFilterService = useService(VaultFilterService);
  const data = useObservable(section.data$, undefined);
  const collapsed = useObservable(vaultFilterService.collapsedFilterNodes$, EMPTY_SET);

  const isOrganizationFilter = data?.node instanceof Organization;
  const isAllVaultsSelected = isOrganizationFilter && !activeFilter.selectedOrganizationNode;
  const isCollapsed = (id: string) => collapsed.has(id);

  const toggleCollapse = async (id: string) => {
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
    await vaultFilterService.setCollapsedFilterNodes(toggledCollapsedNodes(collapsed, id), userId);
  };

  const onFilterSelect = async (node: AnyNode) => {
    if (section.blockFilterAction) {
      await section.blockFilterAction();
      return;
    }
    await section.action(node);
  };

  const addLink = section.add?.route ? (
    <li className="filter-option">
      <span className="filter-buttons">
        <a
          href="#"

          className="filter-button tw-truncate"
          onClick={(e) => {
            e.preventDefault();
            void navigate(section.add!.route);
          }}
        >
          <i className="bwi bwi-plus bwi-fw" aria-hidden="true" />
          &nbsp;{t(section.add.text)}
        </a>
      </span>
    </li>
  ) : null;

  const hr = section.divider ? <hr /> : null;

  if (!data) {
    return null;
  }
  const headerNode = data;
  const filters = data.children;
  const headerName = t(headerNode.node.name);

  if (!filters?.length) {
    if (!addLink) {
      return null;
    }
    return (
      <>
        <ul id={`${headerNode.node.name}-filters`} className="filter-options">
          {addLink}
        </ul>
        {hr}
      </>
    );
  }

  const renderNodes = (nodes: AnyNode[]) =>
    nodes.map((f) => (
      <FilterOption
        key={f.node.id ?? `null-${f.node.name}`}
        node={f}
        section={section}
        selected={isFilterNodeSelected(activeFilter, f)}
        collapsed={isCollapsed(f.node.id)}
        isOrganizationFilter={isOrganizationFilter}
        onToggle={() => void toggleCollapse(f.node.id)}
        onSelect={() => void onFilterSelect(f)}
        renderChildren={renderNodes}
      />
    ));

  return (
    <>
      {section.showHeader && (
        <div className="filter-heading">
          <button
            type="button"

            className="toggle-button"
            onClick={() => void toggleCollapse(headerNode.node.id)}
            aria-expanded={!isCollapsed(headerNode.node.id)}
            title={`${t("toggleCollapse")}: ${headerName}`}
            aria-label={`${t("toggleCollapse")}: ${headerName}`}
            aria-controls="sub-filters"
          >
            <i
              className={`bwi bwi-fw ${isCollapsed(headerNode.node.id) ? "bwi-angle-right" : "bwi-angle-down"}`}
              aria-hidden="true"
            />
          </button>
          {section.isSelectable ? (
            <button
              type="button"
              title={`${t(isOrganizationFilter ? "vault" : "filter")}: ${headerName}`}
              aria-label={`${t(isOrganizationFilter ? "vault" : "filter")}: ${headerName}`}

              className="filter-button"
              onClick={() => void onFilterSelect(headerNode)}
            >
              <h3
                className={
                  isAllVaultsSelected || isFilterNodeSelected(activeFilter, headerNode)
                    ? "active"
                    : undefined
                }
              >
                &nbsp;{headerName}
              </h3>
            </button>
          ) : (
            <h3 className="filter-title">&nbsp;{headerName}</h3>
          )}
        </div>
      )}
      {!isCollapsed(headerNode.node.id) && (
        <ul id={`${headerNode.node.name}-filters`} className="filter-options">
          {renderNodes(filters)}
          {addLink}
        </ul>
      )}
      {hr}
    </>
  );
}

const EMPTY_SET: Set<string> = new Set();

function FilterOption({
  node: f,
  section,
  selected,
  collapsed,
  isOrganizationFilter,
  onToggle,
  onSelect,
  renderChildren,
}: {
  node: AnyNode;
  section: FilterSectionModel;
  selected: boolean;
  collapsed: boolean;
  isOrganizationFilter: boolean;
  onToggle: () => void;
  onSelect: () => void;
  renderChildren: (nodes: AnyNode[]) => React.ReactNode;
}) {
  const { t } = useI18n();
  const node = f.node as VaultFilterType & {
    icon?: string;
    enabled?: boolean;
    hideOptions?: boolean;
  };
  const disabledOrg = isOrganizationFilter && !node.enabled;
  const hasChildren = f.children.length > 0;
  const selectLabel = `${isOrganizationFilter ? "vault" : t("filter")}: ${node.name}`;

  return (
    <li className={`filter-option${selected ? " active" : ""}`}>
      <span className="filter-buttons">
        {hasChildren && (
          <button
            type="button"
            title={`${t("toggleCollapse")}: ${node.name}`}
            aria-label={`${t("toggleCollapse")}: ${node.name}`}
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-controls={`${node.name}_children`}

            className="toggle-button"
          >
            <i
              className={`bwi bwi-fw ${collapsed ? "bwi-angle-right" : "bwi-angle-down"}`}
              aria-hidden="true"
            />
          </button>
        )}
        <button
          type="button"

          className={`filter-button${disabledOrg ? " disabled-organization" : ""}`}
          title={selectLabel}
          aria-label={selectLabel}
          onClick={onSelect}
        >
          {!hasChildren && <i className={`bwi bwi-fw ${node.icon ?? ""}`} aria-hidden="true" />}
          &nbsp;{node.name}
        </button>
        <span className="tw-ml-auto tw-flex tw-items-center">
          {section.edit && node.id && (
            <button
              type="button"

              className="edit-button"
              onClick={() => section.edit!.action(node)}
              title={t("editWithName", section.edit.filterName, node.name)}
              aria-label={t("editWithName", section.edit.filterName, node.name)}
            >
              <i className="bwi bwi-pencil bwi-fw" aria-hidden="true" />
            </button>
          )}
          {disabledOrg && (
            <i
              className="org-options bwi bwi-fw bwi-exclamation-triangle text-danger"
              aria-label={t("organizationIsDisabled")}
              title={t("organizationIsDisabled")}
            />
          )}
          {section.organizationOptions && !node.hideOptions && (
            <OrganizationOptions organization={node as unknown as Organization} />
          )}
          {section.premiumBadge && <PremiumBadge />}
        </span>
      </span>
      {hasChildren && !collapsed && (
        <ul id={`${node.name}_children`} className="nested-filter-options">
          {renderChildren(f.children)}
        </ul>
      )}
    </li>
  );
}
