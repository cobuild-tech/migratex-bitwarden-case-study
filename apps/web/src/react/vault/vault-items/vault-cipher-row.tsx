import { ComponentType, MouseEvent as ReactMouseEvent, useMemo, useRef } from "react";
import { firstValueFrom, Observable, of } from "rxjs";

import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Checkbox,
  IconButton,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  MenuTriggerHandle,
  Tooltip,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";
import { ShareItemService } from "@bitwarden/tools-share/services/share-item.service";
import { ShareLinkService } from "@bitwarden/tools-share/services/share-link.service";
import { OrganizationNameBadge, VaultItemCopyActions } from "@bitwarden/vault-react";
import { PremiumBadge, VaultIcon } from "@bitwarden/vault/react/vault-icon";
import { vfo1IconClass, vfo1Key } from "@bitwarden/vault/react/collection-folder-dialogs-data";

import type { VaultItemEvent } from "../../../app/vault/components/vault-items/vault-item-event";
import type { VaultRowLeaseBadge } from "../../../app/vault/components/vault-items/vault-row-lease-badge.token";
import { CollectionNameBadge } from "../../admin-console/collections/collection-badges";

import { openRowMenu, RowCell, stopProp } from "./vault-collection-row";
import {
  cipherPermissionText,
  cipherPermissionTooltip,
  cipherRowRules,
  cipherShowCheckbox,
} from "./vault-items-data";

const NEVER_SHARED = of(false);

export type VaultCipherRowProps<C extends CipherViewLike> = {
  cipher: C;
  disabled?: boolean;
  showOwner?: boolean;
  showCollections?: boolean;
  showGroups?: boolean;
  showControlledAccess?: boolean;
  useEvents?: boolean;
  viewingOrgVault?: boolean;
  cloneable: boolean;
  organizations: Organization[];
  collections: CollectionView[];
  checked: boolean;
  canEditCipher: boolean;
  canAssignCollections: boolean;
  canManageCollection: boolean;
  canDeleteCipher: boolean;
  canRestoreCipher: boolean;
  userCanArchive?: boolean;
  enforceOrgDataOwnershipPolicy?: boolean;
  showQuickCopyActions: boolean;
  leaseBadge?: VaultRowLeaseBadge | null;
  onCheckedToggled: () => void;
  onEvent: (event: VaultItemEvent<C>) => void;
  vfo1: boolean;
};

const fw = (icon: string) => <i className={`bwi bwi-fw ${icon}`} aria-hidden="true" />;

/** React port of `tr[appVaultCipherRow]` (cells only; the table renders the `<tr>`). */
export function VaultCipherRow<C extends CipherViewLike>(props: VaultCipherRowProps<C>) {
  const {
    cipher,
    disabled = false,
    showOwner,
    showCollections,
    showGroups,
    showControlledAccess,
    viewingOrgVault = false,
    organizations,
    collections,
    checked,
    canEditCipher,
    canManageCollection,
    canDeleteCipher,
    canRestoreCipher,
    userCanArchive = false,
    showQuickCopyActions,
    leaseBadge,
    onCheckedToggled,
    onEvent,
    vfo1,
  } = props;
  const LeaseBadge = leaseBadge as unknown as ComponentType<{ cipher: C }> | null | undefined;
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const navigate = useNavigate();
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);
  const platformUtils = useService(PlatformUtilsService);
  const premiumPrompt = useService(PremiumUpgradePromptService);
  const shareLinkService = useService(ShareLinkService);
  const shareItemService = useService(ShareItemService);
  const trigger = useRef<MenuTriggerHandle | null>(null);
  const corruptedTrigger = useRef<MenuTriggerHandle | null>(null);

  const canShare$ = useMemo<Observable<boolean>>(
    () => shareLinkService.cipherCanBeShared$(cipher) ?? NEVER_SHARED,
    [shareLinkService, cipher],
  );
  const canShare = useObservable(canShare$, false);

  const organization =
    cipher.organizationId != null
      ? organizations.find((o) => o.id === cipher.organizationId)
      : undefined;
  const rules = cipherRowRules(cipher, {
    viewingOrgVault,
    userCanArchive,
    canEditCipher,
    canAssignCollections: props.canAssignCollections,
    cloneable: props.cloneable,
    enforceOrgDataOwnershipPolicy: !!props.enforceOrgDataOwnershipPolicy,
    useEvents: !!props.useEvents,
    hasOrganizations: (organizations?.length ?? 0) > 0,
  });
  const { isPartial, isDeleted } = rules;
  const onContextMenu = (event: ReactMouseEvent) =>
    openRowMenu(
      event,
      disabled,
      rules.decryptionFailure ? corruptedTrigger.current : trigger.current,
    );
  const emit = onEvent;
  const permissionText = viewingOrgVault
    ? cipherPermissionText(cipher, collections, i18n, vfo1)
    : "";
  const permissionTooltip = viewingOrgVault
    ? cipherPermissionTooltip(cipher, collections, i18n, vfo1)
    : undefined;

  const openUri = async (uri: string) => {
    const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
    await cipherService.updateLastLaunchedDate(cipher.id as CipherId, userId);
    platformUtils.launchUri(uri);
  };

  const deleteItem = (
    <MenuItem
      type="button"
      variant="danger"
      start={fw("bwi-trash")}
      onClick={() => emit({ type: "delete", items: [{ cipher }] })}
    >
      {t(isDeleted ? "permanentlyDelete" : "delete")}
    </MenuItem>
  );

  const permission = (
    <p className="tw-mb-0 tw-truncate tw-text-sm tw-text-muted" title={permissionText}>
      {permissionText}
    </p>
  );

  return (
    <>
      <RowCell className="tw-min-w-fit" onContextMenu={onContextMenu}>
        {cipherShowCheckbox(cipher, viewingOrgVault, organization) && (
          <Checkbox
            disabled={disabled || rules.decryptionFailure || isPartial}
            checked={checked}
            onClick={stopProp}
            onChange={() => onCheckedToggled()}
            aria-label={t("vaultItemSelect")}
          />
        )}
      </RowCell>
      <RowCell className="tw-min-w-fit [&>*]:tw-flex tw-flex" onContextMenu={onContextMenu}>
        <VaultIcon cipher={cipher} />
      </RowCell>
      <RowCell className="tw-truncate tw-pr-7 lg:tw-pr-0" onContextMenu={onContextMenu}>
        <div className="tw-inline-flex tw-w-full">
          <Link
            as="button"
            type="button"
            disabled={disabled}
            id={`cipher-btn-${cipher.id}`}
            aria-haspopup="dialog"
            title={t("editItemWithName", cipher.name)}
            className="tw-overflow-hidden tw-text-ellipsis tw-text-start tw-leading-snug"
            onClick={(event) => {
              stopProp(event);
              void navigate([], {
                relative: true,
                queryParams: { itemId: cipher.id as string, action: rules.clickAction },
                queryParamsHandling: "merge",
                replaceUrl: true,
              });
            }}
          >
            {cipher.name}
          </Link>
          {rules.hasAttachments && (
            <>
              <i
                className="bwi bwi-paperclip tw-ml-2 tw-leading-normal tw-hidden lg:tw-table-cell"
                title={t("attachments")}
                aria-hidden="true"
                onClick={stopProp}
              />
              <span className="tw-sr-only">{t("attachments")}</span>
              {rules.showFixOldAttachments && (
                <>
                  <i
                    className="bwi bwi-exclamation-triangle tw-ml-2 tw-leading-normal tw-text-warning"
                    title={t("attachmentsNeedFix")}
                    aria-hidden="true"
                    onClick={stopProp}
                  />
                  <span className="tw-sr-only">{t("attachmentsNeedFix")}</span>
                </>
              )}
            </>
          )}
        </div>
        <br />
        <span className="tw-text-sm tw-text-muted" onClick={stopProp}>
          {CipherViewLikeUtils.subtitle(cipher, i18n)}
        </span>
      </RowCell>
      {showOwner && (
        <RowCell className="tw-hidden lg:tw-table-cell" onContextMenu={onContextMenu}>
          <span onClick={stopProp}>
            <OrganizationNameBadge
              disabled={disabled}
              organizationId={cipher.organizationId as string | undefined}
              organizationName={organization?.name}
            />
          </span>
        </RowCell>
      )}
      {showCollections && (
        <RowCell className="tw-hidden tw-pr-7 xl:tw-table-cell" onContextMenu={onContextMenu}>
          {cipher.collectionIds && (
            <CollectionNameBadge
              collectionIds={cipher.collectionIds as string[]}
              collections={collections}
            />
          )}
        </RowCell>
      )}
      {showGroups && (
        <RowCell
          className="tw-hidden tw-pr-7 xl:tw-table-cell tw-text-sm"
          onContextMenu={onContextMenu}
        />
      )}
      {viewingOrgVault && (
        <RowCell className="tw-hidden tw-pr-7 lg:tw-table-cell" onContextMenu={onContextMenu}>
          {permissionTooltip ? (
            <Tooltip content={permissionTooltip}>{permission}</Tooltip>
          ) : (
            permission
          )}
        </RowCell>
      )}
      {showControlledAccess && (
        <RowCell className="tw-hidden lg:tw-table-cell" onContextMenu={onContextMenu}>
          {LeaseBadge && <LeaseBadge cipher={cipher} />}
        </RowCell>
      )}
      <RowCell className="tw-text-right" onContextMenu={onContextMenu}>
        {rules.decryptionFailure ? (
          <MenuTrigger ref={corruptedTrigger} menu={<Menu>{canDeleteCipher && deleteItem}</Menu>}>
            <IconButton
              type="button"
              icon="bwi-ellipsis-v"
              size="small"
              disabled={disabled || !canManageCollection}
              label={t("options")}
              onClick={stopProp}
            />
          </MenuTrigger>
        ) : (
          <span className="tw-relative tw-inline-flex tw-items-center">
            <div className="tw-absolute tw-right-full tw-inset-y-0 tw-flex tw-items-center tw-gap-2 tw-pr-2 tw-opacity-0 tw-pointer-events-none tw-transition-opacity group-hover/cipher-row:tw-opacity-100 group-hover/cipher-row:tw-pointer-events-auto group-has-[:focus-visible]/cipher-row:tw-opacity-100 group-has-[:focus-visible]/cipher-row:tw-pointer-events-auto [&:has([aria-expanded='true'])]:tw-opacity-100 [&:has([aria-expanded='true'])]:tw-pointer-events-auto">
              {rules.canLaunch && (
                <IconButton
                  type="button"
                  icon="bwi-external-link"
                  data-testid="launch-website"
                  label={t("launchWebsite")}
                  onClick={() => void openUri(rules.launchUri!)}
                />
              )}
              <VaultItemCopyActions cipher={cipher} showQuickCopyActions={showQuickCopyActions} />
            </div>
            <MenuTrigger
              ref={trigger}
              menu={
                <Menu>
                  {rules.showFavorite && !isPartial && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "toggleFavorite", item: cipher })}
                    >
                      {fw("bwi-star")} {t(cipher.favorite ? "unfavorite" : "favorite")}
                    </MenuItem>
                  )}
                  {!isDeleted && canEditCipher && !isPartial && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "editCipher", item: cipher })}
                    >
                      {fw("bwi-pencil-square")} {t("edit")}
                    </MenuItem>
                  )}
                  {rules.showAttachments && !isPartial && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "viewAttachments", item: cipher })}
                    >
                      {fw("bwi-paperclip")} {t("attachments")}
                    </MenuItem>
                  )}
                  {rules.showClone && !isPartial && (
                    <MenuItem type="button" onClick={() => emit({ type: "clone", item: cipher })}>
                      {fw("bwi-files")} {t("clone")}
                    </MenuItem>
                  )}
                  {rules.showAssignToCollections && !isPartial && (
                    <MenuItem
                      type="button"
                      start={fw(vfo1IconClass("bwi-collection-shared", vfo1))}
                      onClick={() => emit({ type: "assignToCollections", items: [cipher] })}
                    >
                      {t(vfo1Key(vfo1, "assignToCollections", "addToSharedFolder"))}
                    </MenuItem>
                  )}
                  {canShare && (
                    <MenuItem
                      type="button"
                      start={fw("bwi-share-link")}
                      onClick={() => {
                        void shareItemService.share(cipher);
                      }}
                    >
                      {t("shareViaLink")}
                    </MenuItem>
                  )}
                  {rules.showEventLogs && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "viewEvents", item: cipher })}
                    >
                      {fw("bwi-file-text")} {t("eventLogs")}
                    </MenuItem>
                  )}
                  {rules.showArchiveButton &&
                    !isPartial &&
                    (userCanArchive ? (
                      <MenuItem
                        type="button"
                        onClick={() => emit({ type: "archive", items: [cipher] })}
                      >
                        {fw("bwi-archive")} {t("archiveVerb")}
                      </MenuItem>
                    ) : (
                      <MenuItem
                        type="button"
                        onClick={() => {
                          void premiumPrompt.promptForPremium();
                        }}
                        end={
                          <div className="-tw-mt-0.5" aria-hidden>
                            <PremiumBadge />
                          </div>
                        }
                      >
                        {fw("bwi-archive")} {t("archiveVerb")}
                      </MenuItem>
                    ))}
                  {rules.showUnArchiveButton && !isPartial && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "unarchive", items: [cipher] })}
                    >
                      {fw("bwi-unarchive")} {t("unArchive")}
                    </MenuItem>
                  )}
                  {isDeleted && canRestoreCipher && !isPartial && (
                    <MenuItem
                      type="button"
                      onClick={() => emit({ type: "restore", items: [cipher] })}
                    >
                      {fw("bwi-undo")} {t("restore")}
                    </MenuItem>
                  )}
                  {canDeleteCipher && !isPartial && deleteItem}
                </Menu>
              }
            >
              <IconButton
                type="button"
                icon="bwi-ellipsis-v"
                size="small"
                disabled={disabled}
                label={t("moreOptions")}
                onClick={stopProp}
              />
            </MenuTrigger>
          </span>
        )}
      </RowCell>
    </>
  );
}
