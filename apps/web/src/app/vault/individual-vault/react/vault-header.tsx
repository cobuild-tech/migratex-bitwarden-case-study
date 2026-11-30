import { firstValueFrom } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { TreeNode } from "@bitwarden/common/vault/models/domain/tree-node";
import { DialogService as AngularDialogService } from "@bitwarden/components/dialog/dialog.contract";
import {
  Breadcrumb,
  Breadcrumbs,
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useRouteHref, useService } from "@bitwarden/react-core";
import { RoutedVaultFilterModel } from "@bitwarden/vault/models/routed-vault-filter.model";
import { NewCipherMenu } from "@bitwarden/vault/react/new-item-menu";
import { useCoachmarkAnchor } from "@bitwarden/vault/react/vault-coachmark";
import { useVfo1Enabled } from "@bitwarden/vault/react/cipher-view-sections";

import { WebHeader } from "../../../../react/web-header";
import { CollectionDialogTabType } from "../../../admin-console/organizations/shared/components/collection-dialog/collection-dialog.models";

import {
  activeOrganization,
  activeOrganizationId,
  breadcrumbCollections,
  canCreateCipher,
  canDeleteCollection,
  canEditCollection,
  freeOrgAtCollectionLimit,
  freeOrgUpgradeDialogOptions,
  headerIcon,
  headerTitle,
  isOrganizationSuspended,
  organizationBreadcrumbQueryParams,
  showBreadcrumbs,
  vfo1Icon,
} from "./vault-header-data";

export type VaultHeaderProps = {
  loading?: boolean;
  filter: RoutedVaultFilterModel | undefined;
  organizations?: Organization[];
  collection?: TreeNode<CollectionView>;
  canCreateCollections?: boolean;
  onAddCipher?: (type: CipherType | undefined) => void;
  onAddCollection?: () => void;
  onAddFolder?: () => void;
  onEditCollection?: (event: { tab: CollectionDialogTabType }) => void;
  onDeleteCollection?: () => void;
  onOpenAddItemDialog?: () => void;
};

/**
 * React port of the personal vault `VaultHeaderComponent` (`app-vault-header`): title and icon,
 * breadcrumbs from the selected collection, collection menu, loading spinner and the u29 h
 * "New" menu (`NewCipherMenu`).
 */
export function VaultHeader({
  loading = true,
  filter,
  organizations = [],
  collection,
  canCreateCollections = false,
  onAddCipher,
  onAddCollection,
  onAddFolder,
  onEditCollection,
  onDeleteCollection,
  onOpenAddItemDialog,
}: VaultHeaderProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  // Angular's <vault-new-cipher-menu> renders the addItem coachmark by default.
  const addItemCoachmark = useCoachmarkAnchor("addItem");
  const navigate = useNavigate();
  const angularDialogs = useService(AngularDialogService);
  const accountService = useService(AccountService);
  const collectionAdminService = useService(CollectionAdminService);
  const routeHref = useRouteHref();

  const orgId = activeOrganizationId(filter, collection);
  const org = activeOrganization(organizations, filter, collection);
  const canEdit = canEditCollection(organizations, collection);
  const canDelete = canDeleteCollection(organizations, collection);

  const handleAddCollection = async () => {
    const limited = await freeOrgAtCollectionLimit(
      organizations,
      accountService,
      collectionAdminService,
    );
    if (!limited) {
      onAddCollection?.();
      return;
    }
    const ref = angularDialogs.openSimpleDialogRef(freeOrgUpgradeDialogOptions(t, vfo1, limited));
    const result: boolean | undefined = await firstValueFrom(ref.closed);
    if (result && limited.canEditSubscription) {
      await navigate(["/organizations", limited.id, "billing", "subscription"], {
        queryParams: { upgrade: true },
      });
    }
  };

  // `<bit-breadcrumb [route]="[]" [queryParams] queryParamsHandling="merge">` is a routerLink.
  const crumbHref = (queryParams: Record<string, string | null>): string =>
    routeHref([], "merge", queryParams) ?? "#/";

  const breadcrumbs = showBreadcrumbs(filter) ? (
    <Breadcrumbs showTrailingArrow>
      {orgId && (
        <Breadcrumb key="org-root" href={crumbHref(organizationBreadcrumbQueryParams(orgId, vfo1))}>
          {organizations.find((o) => o.id === orgId)?.name} {t("vault").toLowerCase()}
        </Breadcrumb>
      )}
      {breadcrumbCollections(collection).map((c) => (
        <Breadcrumb
          key={c.id}
          icon={vfo1Icon("bwi-collection-shared", vfo1) as never}
          href={crumbHref({ collectionId: c.id })}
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
          <MenuItem onClick={() => onEditCollection?.({ tab: CollectionDialogTabType.Info })}>
            <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true"></i> {t("editInfo")}
          </MenuItem>
          <MenuItem onClick={() => onEditCollection?.({ tab: CollectionDialogTabType.Access })}>
            <i className="bwi bwi-fw bwi-users" aria-hidden="true"></i> {t("access")}
          </MenuItem>
        </>
      )}
      {canDelete && (
        <MenuItem
          variant="danger"
          start={<Icon name="bwi-trash" fixedWidth />}
          onClick={() => onDeleteCollection?.()}
        >
          {t("delete")}
        </MenuItem>
      )}
    </Menu>
  );

  const titleSuffix = (
    <>
      {collection != null && (canEdit || canDelete) && (
        <MenuTrigger menu={collectionMenu}>
          <IconButton
            type="button"
            icon="bwi-angle-down"
            size="small"
            label={t(vfo1 ? "editSharedFolder" : "editCollection")}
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

  const icon = vfo1Icon(headerIcon(filter, collection), vfo1);

  return (
    <WebHeader
      title={headerTitle(t, filter, organizations, collection)}
      icon={(icon || undefined) as never}
      breadcrumbs={breadcrumbs}
      titleSuffix={titleSuffix}
    >
      {/* Angular reads `filter.type` unguarded; a missing filter would throw there. */}
      {filter?.type !== "trash" && (
        <div className="tw-shrink-0">
          <NewCipherMenu
            coachmark={addItemCoachmark}
            canCreateCipher={canCreateCipher(org)}
            canCreateFolder
            canCreateSshKey
            canCreateCollection={canCreateCollections}
            disabled={isOrganizationSuspended(org)}
            onCipherAdded={(type) => onAddCipher?.(type)}
            onFolderAdded={() => onAddFolder?.()}
            onCollectionAdded={() => void handleAddCollection()}
            onAddItemDialog={() => onOpenAddItemDialog?.()}
          />
        </div>
      )}
    </WebHeader>
  );
}
