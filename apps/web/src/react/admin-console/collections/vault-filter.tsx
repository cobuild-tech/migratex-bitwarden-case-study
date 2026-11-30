import { useEffect, useMemo, useRef } from "react";
import { firstValueFrom, Observable, of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ITreeNodeObject, TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { RestrictedItemTypesService } from "@bitwarden/common/vault/services/restricted-item-types.service";
import { cx, Search, SearchHandle } from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";
import { VaultFilterType } from "@bitwarden/vault/models/vault-filter-section.type";
import { VaultFilterService as VaultFilterServiceAbstraction } from "@bitwarden/vault/abstractions/vault-filter.service";

import { ACRoutedVaultFilterModel } from "../../../app/admin-console/organizations/collections/models/ac-routed-vault-filter.model";
import { useVfo1Enabled } from "../access-selector/access-selector";

import {
  ALL_COLLECTIONS_ID,
  collectionFilterTree$,
  filterNodeQueryParams,
  isFilterNodeSelected,
  ORG_EXCLUDED_TYPES,
  searchPlaceholderKey,
  trashFilterTree$,
  typeFilterTree$,
} from "./vault-filter-data";

const NO_CIPHERS: Observable<CipherView[]> = of([]);
const EMPTY_COLLAPSED = new Set<string>();

export type VaultFilterProps = {
  organization?: Organization;
  /** The routed filter (`RoutedVaultFilterService.filter$` mapped with `toACFilter`). */
  filter: ACRoutedVaultFilterModel;
  searchText?: string;
  onSearchTextChange?: (searchText: string) => void;
  /** Org-scoped ciphers from the page, used for the restricted-type rule. */
  ciphers$?: Observable<CipherView[]>;
};

/**
 * React port of the org vault `VaultFilterComponent` (`app-organization-vault-filter`): search box,
 * "All items" type section, Collections and Trash. Clicking a node navigates with the same query
 * params the Angular `RoutedVaultFilterBridge` setters write; selection is read from the URL.
 *
 * Needs the org `VaultFilterService` bound to `VaultFilterServiceAbstraction` (route provider).
 */
export function VaultFilter({
  organization,
  filter,
  searchText = "",
  onSearchTextChange,
  ciphers$ = NO_CIPHERS,
}: VaultFilterProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const navigate = useNavigate();
  const vaultFilterService = useService(VaultFilterServiceAbstraction);
  const restrictedItemTypes = useService(RestrictedItemTypesService);
  const accountService = useService(AccountService);
  const searchRef = useRef<SearchHandle>(null);

  const organizationId = organization?.id;

  useEffect(() => {
    if (organization == null) {
      return;
    }
    vaultFilterService.setOrganizationFilter(organization);
    // The Collections section is never collapsed in the org vault (`removeCollapsibleCollection`).
    void (async () => {
      const collapsed = await firstValueFrom(vaultFilterService.collapsedFilterNodes$);
      collapsed.delete(ALL_COLLECTIONS_ID);
      const userId = await firstValueFrom(getUserId(accountService.activeAccount$));
      await vaultFilterService.setCollapsedFilterNodes(collapsed, userId);
    })();
  }, [organization, vaultFilterService, accountService]);

  const typeTree$ = useMemo(
    () =>
      organizationId == null
        ? of(undefined)
        : typeFilterTree$(
            vaultFilterService,
            restrictedItemTypes.restricted$,
            ciphers$,
            organizationId,
            ORG_EXCLUDED_TYPES,
          ),
    [organizationId, vaultFilterService, restrictedItemTypes, ciphers$],
  );
  const collectionTree$ = useMemo(
    () =>
      organizationId == null ? of(undefined) : collectionFilterTree$(vaultFilterService, vfo1),
    [organizationId, vaultFilterService, vfo1],
  );
  const trashTree$ = useMemo(
    () =>
      organizationId == null ? of(undefined) : trashFilterTree$(vaultFilterService, t("trash")),
    [organizationId, vaultFilterService, t],
  );

  const typeTree = useObservable<TreeNode<VaultFilterType> | undefined>(typeTree$, undefined);
  const collectionTree = useObservable<TreeNode<VaultFilterType> | undefined>(
    collectionTree$,
    undefined,
  );
  const trashTree = useObservable<TreeNode<VaultFilterType> | undefined>(trashTree$, undefined);
  const bridgeCollectionTree = useObservable<TreeNode<VaultFilterType> | undefined>(
    vaultFilterService.collectionTree$,
    undefined,
  );
  const collapsed = useObservable(vaultFilterService.collapsedFilterNodes$, EMPTY_COLLAPSED);

  const loaded = typeTree != null && collectionTree != null && trashTree != null;

  useEffect(() => {
    if (loaded) {
      searchRef.current?.getFocusTarget()?.focus();
    }
  }, [loaded]);

  const select = (node: ITreeNodeObject): void => {
    void navigate([], {
      relative: true,
      queryParams: filterNodeQueryParams(node.id, vfo1),
      queryParamsHandling: "merge",
      // RoutedVaultFilterService.createRoute: filter clicks keep focus on the filter.
      focusAfterNav: false,
    });
  };

  const toggleCollapse = async (node: ITreeNodeObject) => {
    const nodes = new Set(collapsed);
    if (nodes.has(node.id)) {
      nodes.delete(node.id);
    } else {
      nodes.add(node.id);
    }
    const userId = await firstValueFrom(getUserId(accountService.activeAccount$));
    await vaultFilterService.setCollapsedFilterNodes(nodes, userId);
  };

  return (
    <div
      className="tw-border tw-border-solid tw-border-secondary-300 tw-rounded"
      data-testid="filters"
    >
      {!loaded ? (
        <div className="tw-text-center tw-p-5">
          <i className="bwi bwi-spinner bwi-spin" aria-hidden="true"></i>
        </div>
      ) : (
        <div>
          <div
            className="tw-bg-background-alt tw-border-0 tw-border-b tw-border-solid tw-border-secondary-100 tw-rounded-t tw-px-5 tw-py-2.5 tw-font-medium tw-uppercase"
            data-testid="filters-header"
          >
            {t("filters")}
            <a
              className="tw-float-right tw-text-primary-600 hover:tw-underline"
              href="https://bitwarden.com/help/searching-vault/"
              target="_blank"
              rel="noreferrer"
              title={t("learnMoreAboutSearchingYourVault")}
              aria-label={t("learnMoreAboutSearchingYourVault")}
            >
              <i className="bwi bwi-question-circle" aria-hidden="true"></i>
            </a>
          </div>
          <div className="tw-p-5" data-testid="filters-body">
            {/* Angular's `<bit-search appAutofocus>`: RouterFocusManagerService skips moving focus
                to <main> on navigation while <main> has an `[appAutofocus]` element, so every vault
                navigation (deep links, crumbs, back/forward) keeps focus as in Angular. The focus
                itself is the effect above. */}
            <div className="tw-mb-4" {...{ appautofocus: "" }}>
              <Search
                ref={searchRef}
                placeholder={t(searchPlaceholderKey(filter, vfo1))}
                value={searchText}
                onChange={(value) => onSearchTextChange?.(value)}
                autocomplete="off"
              />
            </div>
            <FilterSection
              tree={typeTree}
              showHeader
              filter={filter}
              collapsed={collapsed}
              bridgeCollectionTree={bridgeCollectionTree}
              onSelect={select}
              onToggle={toggleCollapse}
            />
            <FilterSection
              tree={collectionTree}
              filter={filter}
              collapsed={collapsed}
              bridgeCollectionTree={bridgeCollectionTree}
              onSelect={select}
              onToggle={toggleCollapse}
            />
            <FilterSection
              tree={trashTree}
              filter={filter}
              collapsed={collapsed}
              bridgeCollectionTree={bridgeCollectionTree}
              onSelect={select}
              onToggle={toggleCollapse}
            />
          </div>
        </div>
      )}
    </div>
  );
}

type FilterSectionProps = {
  tree: TreeNode<VaultFilterType>;
  /**
   * `vaultFilterService.collectionTree$`, the tree `RoutedVaultFilterBridgeService` resolves the
   * selected collection in (the section trees only hold the "All collections" node).
   */
  bridgeCollectionTree: TreeNode<VaultFilterType> | undefined;
  showHeader?: boolean;
  filter: ACRoutedVaultFilterModel;
  collapsed: Set<string>;
  onSelect: (node: ITreeNodeObject) => void;
  onToggle: (node: ITreeNodeObject) => void;
};

/** `app-filter-section` for the org vault sections (selectable header, no edit/add/options). */
function FilterSection({
  tree,
  showHeader = false,
  filter,
  collapsed,
  bridgeCollectionTree,
  onSelect,
  onToggle,
}: FilterSectionProps) {
  const { t } = useI18n();
  if (!tree.children?.length) {
    return null;
  }
  const head = tree.node;
  const headName = t(head.name);
  const headCollapsed = collapsed.has(head.id);

  return (
    <div className="filter">
      {showHeader && (
        <div className="filter-heading">
          <button
            type="button"
            className="toggle-button"
            onClick={() => onToggle(head)}
            aria-expanded={!headCollapsed}
            title={`${t("toggleCollapse")}: ${headName}`}
            aria-label={`${t("toggleCollapse")}: ${headName}`}
            aria-controls="sub-filters"
          >
            <i
              className={cx("bwi bwi-fw", headCollapsed ? "bwi-angle-right" : "bwi-angle-down")}
              aria-hidden="true"
            ></i>
          </button>
          <button
            type="button"
            title={`${t("filter")}: ${headName}`}
            aria-label={`${t("filter")}: ${headName}`}
            className="filter-button"
            onClick={() => onSelect(head)}
          >
            <h3
              className={cx(
                isFilterNodeSelected(head.id, filter, bridgeCollectionTree) && "active",
              )}
            >
              &nbsp;{headName}
            </h3>
          </button>
        </div>
      )}
      {!headCollapsed && (
        <ul id={`${head.name}-filters`} className="filter-options">
          <FilterOptions
            nodes={tree.children}
            filter={filter}
            collapsed={collapsed}
            bridgeCollectionTree={bridgeCollectionTree}
            onSelect={onSelect}
            onToggle={onToggle}
          />
        </ul>
      )}
    </div>
  );
}

function FilterOptions({
  nodes,
  filter,
  collapsed,
  bridgeCollectionTree,
  onSelect,
  onToggle,
}: Omit<FilterSectionProps, "tree" | "showHeader"> & { nodes: TreeNode<VaultFilterType>[] }) {
  const { t } = useI18n();
  return (
    <>
      {nodes.map((f) => {
        const nodeCollapsed = collapsed.has(f.node.id);
        const hasChildren = f.children.length > 0;
        return (
          <li
            key={f.node.id}
            className={cx(
              "filter-option",
              isFilterNodeSelected(f.node.id, filter, bridgeCollectionTree) && "active",
            )}
          >
            <span className="filter-buttons">
              {hasChildren && (
                <button
                  type="button"
                  title={`${t("toggleCollapse")}: ${f.node.name}`}
                  aria-label={`${t("toggleCollapse")}: ${f.node.name}`}
                  onClick={() => onToggle(f.node)}
                  aria-expanded={!nodeCollapsed}
                  aria-controls={`${f.node.name}_children`}
                  className="toggle-button"
                >
                  <i
                    className={cx(
                      "bwi bwi-fw",
                      nodeCollapsed ? "bwi-angle-right" : "bwi-angle-down",
                    )}
                    aria-hidden="true"
                  ></i>
                </button>
              )}
              <button
                type="button"
                className="filter-button"
                title={`${t("filter")}: ${f.node.name}`}
                aria-label={`${t("filter")}: ${f.node.name}`}
                onClick={() => onSelect(f.node)}
              >
                {!hasChildren && (
                  <i className={cx("bwi bwi-fw", f.node.icon)} aria-hidden="true"></i>
                )}
                &nbsp;{f.node.name}
              </button>
              <span className="tw-ml-auto tw-flex tw-items-center"></span>
            </span>
            {hasChildren && !nodeCollapsed && (
              <ul id={`${f.node.name}_children`} className="nested-filter-options">
                <FilterOptions
                  nodes={f.children}
                  filter={filter}
                  collapsed={collapsed}
                  bridgeCollectionTree={bridgeCollectionTree}
                  onSelect={onSelect}
                  onToggle={onToggle}
                />
              </ul>
            )}
          </li>
        );
      })}
    </>
  );
}
