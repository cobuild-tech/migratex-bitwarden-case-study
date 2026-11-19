import { Router } from "@angular/router";
import { firstValueFrom } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import {
  Breadcrumb,
  Breadcrumbs,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Search,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { RoutedVaultFilterModel } from "@bitwarden/vault";
import { NewCipherMenu } from "@bitwarden/vault-react";

import { CollectionDialogTabType } from "../../../app/admin-console/organizations/shared/components/collection-dialog";
import { WebHeader } from "../../web-header";
import { useVfo1Enabled } from "../access-selector";

import {
  breadcrumbCollections,
  canCreateCipher,
  canCreateCollection,
  canDeleteCollection,
  canEditCollection,
  canViewCollectionInfo,
  collectionIcon,
  collectionQueryParams,
  freeOrgUpgradeDialogOptions,
  headerIcon,
  headerTitle,
  isOrganizationSuspended,
  orgRootQueryParams,
  reachedFreeOrgCollectionLimit,
  showBreadcrumbs,
  showHeaderSearch,
  showNewMenu,
} from "./vault-header-data";

export type VaultHeaderProps = {
  loading?: boolean;
  filter: RoutedVaultFilterModel;
  organization: Organization;
  collection?: TreeNode<CollectionAdminView>;
  searchText?: string;
  onAddCipher?: (type: CipherType | undefined) => void;
  onAddCollection?: () => void;
  onEditCollection?: (event: { tab: CollectionDialogTabType; readonly: boolean }) => void;
  onDeleteCollection?: () => void;
  onSearchTextChange?: (text: string) => void;
  onOpenAddItemDialog?: () => void;
};

/**
 * React port of the org vault `VaultHeaderComponent` (`app-org-vault-header`): title and icon,
 * breadcrumbs from the selected collection, collection menu, provider search and "New" menu.
 * The "New" menu is the React `NewCipherMenu` (u29 h).
 */
export function VaultHeader({
  loading = false,
  filter,
  organization,
  collection,
  searchText = "",
  onAddCipher,
  onAddCollection,
  onEditCollection,
  onDeleteCollection,
  onSearchTextChange,
  onOpenAddItemDialog,
}: VaultHeaderProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const navigate = useNavigate();
  const angularDialogs = useService(AngularDialogService);
  const accountService = useService(AccountService);
  const collectionAdminService = useService(CollectionAdminService);
  const router = useService(Router);

  const canEdit = canEditCollection(collection, organization);
  const canDelete = canDeleteCollection(collection, organization);
  const canViewInfo = canViewCollectionInfo(collection, organization);
  const tv = (legacyKey: string, vfo1Key: string) => t(vfo1 ? vfo1Key : legacyKey);

  const handleAddCollection = async () => {
    if (await reachedFreeOrgCollectionLimit(organization, accountService, collectionAdminService)) {
      const ref = angularDialogs.openSimpleDialogRef(
        freeOrgUpgradeDialogOptions(t, vfo1, organization),
      );
      const result = await firstValueFrom(ref.closed);
      if (result && organization.canEditSubscription) {
        await navigate(["/organizations", organization.id, "billing", "subscription"], {
          queryParams: { upgrade: true },
        });
      }
      return;
    }
    onAddCollection?.();
  };

  const edit = (tab: CollectionDialogTabType, readonly: boolean) =>
    onEditCollection?.({ tab, readonly });

  // `<bit-breadcrumb [route]="[]" [queryParams] queryParamsHandling="merge">` renders a routerLink
  // `<a href>`: a link (new tab, link role), not a button. Same merged URL as the routerLink.
  const crumbHref = (queryParams: Record<string, string | null>): string =>
    "#" +
    router.serializeUrl(router.createUrlTree([], { queryParams, queryParamsHandling: "merge" }));

  const breadcrumbs = showBreadcrumbs(filter) ? (
    <Breadcrumbs showTrailingArrow>
      <Breadcrumb key="org-root" href={crumbHref(orgRootQueryParams(organization.id))}>
        {organization.name} <span>{tv("collections", "sharedFolders").toLowerCase()}</span>
      </Breadcrumb>
      {breadcrumbCollections(collection).map((c) => (
        <Breadcrumb
          key={c.id}
          icon={collectionIcon(vfo1) as never}
          href={crumbHref(collectionQueryParams(c.id, vfo1))}
        >
          {c.name}
        </Breadcrumb>
      ))}
    </Breadcrumbs>
  ) : undefined;

  const collectionMenu = (
    <Menu>
      {canEdit && (
        <>
          <MenuItem onClick={() => edit(CollectionDialogTabType.Info, false)}>
            <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true"></i> {t("editInfo")}
          </MenuItem>
          <MenuItem onClick={() => edit(CollectionDialogTabType.Access, false)}>
            <i className="bwi bwi-fw bwi-users" aria-hidden="true"></i> {t("access")}
          </MenuItem>
        </>
      )}
      {!canEdit && canViewInfo && (
        <>
          <MenuItem onClick={() => edit(CollectionDialogTabType.Info, true)}>
            <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true"></i> {t("viewInfo")}
          </MenuItem>
          <MenuItem onClick={() => edit(CollectionDialogTabType.Access, true)}>
            <i className="bwi bwi-fw bwi-users" aria-hidden="true"></i> {t("viewAccess")}
          </MenuItem>
        </>
      )}
      {canDelete && (
        <MenuItem onClick={() => onDeleteCollection?.()}>
          <span className="tw-text-danger">
            <i className="bwi bwi-fw bwi-trash" aria-hidden="true"></i> {t("delete")}
          </span>
        </MenuItem>
      )}
    </Menu>
  );

  const titleSuffix = (
    <>
      {collection != null && (canEdit || canDelete || canViewInfo) && (
        <MenuTrigger menu={collectionMenu}>
          <IconButton
            type="button"
            icon="bwi-angle-down"
            size="small"
            label={tv("editCollection", "editSharedFolder")}
          />
        </MenuTrigger>
      )}
      {loading && (
        <small>
          <i
            className="bwi bwi-spinner bwi-spin tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          ></i>
          <span className="tw-sr-only">{t("loading")}</span>
        </small>
      )}
    </>
  );

  return (
    <WebHeader
      title={headerTitle(t, vfo1, filter, organization, collection)}
      icon={headerIcon(filter, vfo1) as never}
      breadcrumbs={breadcrumbs}
      titleSuffix={titleSuffix}
    >
      {showHeaderSearch(organization) && (
        <Search
          className="tw-grow"
          value={searchText}
          onChange={(text) => onSearchTextChange?.(text)}
          placeholder={tv("searchCollection", "searchSharedFolder")}
        />
      )}
      {showNewMenu(filter) && (
        <div className="tw-shrink-0">
          <NewCipherMenu
            canCreateCipher={canCreateCipher(organization)}
            canCreateCollection={canCreateCollection(organization)}
            disabled={isOrganizationSuspended(organization)}
            onCipherAdded={(type) => onAddCipher?.(type)}
            onCollectionAdded={() => void handleAddCollection()}
            onAddItemDialog={() => onOpenAddItemDialog?.()}
          />
        </div>
      )}
    </WebHeader>
  );
}
