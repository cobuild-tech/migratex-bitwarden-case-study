import { MouseEvent as ReactMouseEvent, ReactNode, useRef } from "react";

import {
  CollectionTypes,
  CollectionView,
} from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Badge,
  Checkbox,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  MenuTriggerHandle,
  TableCell,
  Tooltip,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useService } from "@bitwarden/react-core";
import { OrganizationNameBadge } from "@bitwarden/vault/react/leaves";
import { vfo1IconClass, vfo1Key } from "@bitwarden/vault/react/collection-folder-dialogs-data";

import type { GroupView } from "../../../app/admin-console/organizations/core";
import { CollectionPermission } from "../../../app/admin-console/organizations/shared/components/access-selector/access-selector.models";
import type { VaultItemEvent } from "../../../app/vault/components/vault-items/vault-item-event";
import { GroupNameBadge } from "../../admin-console/collections/collection-badges";

import {
  collectionGroups,
  collectionPermissionText,
  collectionPermissionTooltip,
  collectionQueryParams,
  collectionShowAddAccess,
  RowHeightClass,
} from "./vault-items-data";

/** A row cell that opens the row's menu on right click (`@HostListener("contextmenu")`). */
export function RowCell({
  className,
  onContextMenu,
  children,
}: {
  className?: string;
  onContextMenu: (event: ReactMouseEvent) => void;
  children?: ReactNode;
}) {
  return (
    <TableCell className={`${RowHeightClass} ${className ?? ""}`} onContextMenu={onContextMenu}>
      {children}
    </TableCell>
  );
}

/** `appStopProp`. */
export const stopProp = (event: { stopPropagation: () => void }) => event.stopPropagation();

/** `@HostListener("contextmenu")`: open the row's menu at the pointer. */
export function openRowMenu(
  event: ReactMouseEvent,
  disabled: boolean,
  trigger: MenuTriggerHandle | null,
) {
  if (event.shiftKey && event.ctrlKey) {
    return;
  }
  if (!disabled && trigger) {
    trigger.toggleMenuOnRightClick(event);
  }
}

export type VaultCollectionRowProps<C extends CipherViewLike> = {
  collection: CollectionView;
  disabled?: boolean;
  showOwner?: boolean;
  showCollections?: boolean;
  showGroups?: boolean;
  showPermissionsColumn?: boolean;
  showControlledAccess?: boolean;
  organizations: Organization[];
  groups: GroupView[];
  canEditCollection: boolean;
  canDeleteCollection: boolean;
  canViewCollectionInfo: boolean;
  checked: boolean;
  onCheckedToggled: () => void;
  onEvent: (event: VaultItemEvent<C>) => void;
  vfo1: boolean;
};

/** React port of `tr[appVaultCollectionRow]` (cells only; the table renders the `<tr>`). */
export function VaultCollectionRow<C extends CipherViewLike>({
  collection,
  disabled = false,
  showOwner,
  showCollections,
  showGroups,
  showPermissionsColumn,
  showControlledAccess,
  organizations,
  groups,
  canEditCollection,
  canDeleteCollection,
  canViewCollectionInfo,
  checked,
  onCheckedToggled,
  onEvent,
  vfo1,
}: VaultCollectionRowProps<C>) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const navigate = useNavigate();
  const trigger = useRef<MenuTriggerHandle | null>(null);
  const onContextMenu = (event: ReactMouseEvent) => openRowMenu(event, disabled, trigger.current);
  const organization = organizations.find((o) => o.id === collection.organizationId);
  const permissionText = collectionPermissionText(collection, organization, i18n, vfo1);
  const permissionTooltip = collectionPermissionTooltip(collection, i18n, vfo1);
  const showMenu = canEditCollection || canDeleteCollection || canViewCollectionInfo;

  const edit = (readonly: boolean) =>
    onEvent({ type: "editCollection", item: collection, readonly });
  const access = (readonly: boolean) =>
    onEvent({ type: "viewCollectionAccess", item: collection, readonly });

  const permission = (
    <p className="tw-mb-0 tw-truncate tw-text-muted" title={permissionText}>
      {permissionText}
    </p>
  );

  return (
    <>
      <RowCell className="tw-min-w-fit" onContextMenu={onContextMenu}>
        {(canEditCollection || canDeleteCollection) && (
          <Checkbox
            disabled={disabled}
            checked={checked}
            onClick={stopProp}
            onChange={() => onCheckedToggled()}
            aria-label={t(vfo1Key(vfo1, "collectionItemSelect", "sharedFolderItemSelect"))}
          />
        )}
      </RowCell>
      <RowCell className="tw-min-w-fit" onContextMenu={onContextMenu}>
        <div aria-hidden="true">
          <i
            className={`bwi bwi-fw bwi-lg ${vfo1IconClass(
              collection.type === CollectionTypes.DefaultUserCollection
                ? "bwi-user"
                : "bwi-collection-shared",
              vfo1,
            )}`}
          />
        </div>
      </RowCell>
      <RowCell onContextMenu={onContextMenu}>
        <div className="tw-flex">
          <Link
            as="button"
            type="button"
            linkType="secondary"
            disabled={disabled}
            className="tw-flex tw-text-start tw-leading-snug tw-max-w-56 tw-overflow-hidden"
            title={t(
              vfo1Key(vfo1, "viewCollectionWithName", "viewSharedFolderWithName"),
              collection.name,
            )}
            onClick={(event) => {
              stopProp(event);
              void navigate([], {
                relative: true,
                queryParams: collectionQueryParams(collection.id, vfo1),
                queryParamsHandling: "merge",
              });
            }}
          >
            <div className="tw-truncate tw-mr-1 tw-max-w-56">{collection.name}</div>
          </Link>
          {collectionShowAddAccess(collection, organization) && (
            <Badge
              variant="warning"
              role="button"
              className="tw-cursor-pointer"
              onClick={() =>
                onEvent({
                  type: "viewCollectionAccess",
                  item: collection,
                  readonly: false,
                  initialPermission: CollectionPermission.Manage,
                })
              }
            >
              {t("addAccess")}
            </Badge>
          )}
        </div>
      </RowCell>
      {showOwner && (
        <RowCell className="tw-hidden lg:tw-table-cell" onContextMenu={onContextMenu}>
          <span onClick={stopProp}>
            <OrganizationNameBadge
              disabled={disabled}
              organizationId={collection.organizationId as string}
              organizationName={organization?.name}
            />
          </span>
        </RowCell>
      )}
      {showCollections && <RowCell onContextMenu={onContextMenu} />}
      {showGroups && (
        <RowCell
          className="tw-hidden tw-overflow-hidden tw-pr-7 xl:tw-table-cell tw-text-sm"
          onContextMenu={onContextMenu}
        >
          <GroupNameBadge selectedGroups={collectionGroups(collection)} allGroups={groups} />
        </RowCell>
      )}
      {showPermissionsColumn && (
        <RowCell
          className="tw-hidden tw-pr-7 lg:tw-table-cell tw-text-sm"
          onContextMenu={onContextMenu}
        >
          {permissionTooltip ? (
            <Tooltip content={permissionTooltip}>{permission}</Tooltip>
          ) : (
            permission
          )}
        </RowCell>
      )}
      {showControlledAccess && (
        <RowCell className="tw-hidden lg:tw-table-cell" onContextMenu={onContextMenu} />
      )}
      <RowCell className="tw-text-right" onContextMenu={onContextMenu}>
        {showMenu && (
          <MenuTrigger
            ref={trigger}
            menu={
              <Menu>
                {canEditCollection && (
                  <>
                    <MenuItem type="button" onClick={() => edit(false)}>
                      <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true" />{" "}
                      {t("editInfo")}
                    </MenuItem>
                    <MenuItem type="button" onClick={() => access(false)}>
                      <i className="bwi bwi-fw bwi-users" aria-hidden="true" /> {t("editAccess")}
                    </MenuItem>
                  </>
                )}
                {!canEditCollection && canViewCollectionInfo && (
                  <>
                    <MenuItem type="button" onClick={() => edit(true)}>
                      <i className="bwi bwi-fw bwi-pencil-square" aria-hidden="true" />{" "}
                      {t("viewInfo")}
                    </MenuItem>
                    <MenuItem type="button" onClick={() => access(true)}>
                      <i className="bwi bwi-fw bwi-users" aria-hidden="true" /> {t("viewAccess")}
                    </MenuItem>
                  </>
                )}
                {canDeleteCollection && (
                  <MenuItem
                    type="button"
                    variant="danger"
                    start={<i className="bwi bwi-fw bwi-trash" aria-hidden="true" />}
                    onClick={() => onEvent({ type: "delete", items: [{ collection }] })}
                  >
                    {t("delete")}
                  </MenuItem>
                )}
              </Menu>
            }
          >
            <IconButton
              type="button"
              icon="bwi-ellipsis-v"
              size="small"
              disabled={disabled}
              label={t("options")}
              onClick={stopProp}
            />
          </MenuTrigger>
        )}
      </RowCell>
    </>
  );
}
