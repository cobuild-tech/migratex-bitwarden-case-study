import { useEffect, useMemo, useRef } from "react";
import { firstValueFrom, map } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { CipherId } from "@bitwarden/common/types/guid";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { PremiumUpgradePromptService } from "@bitwarden/common/vault/abstractions/premium-upgrade-prompt.service";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import {
  Icon,
  IconButton,
  Menu,
  MenuItem,
  MenuTrigger,
  MenuTriggerHandle,
  SkeletonText,
  TableCellV2,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import {
  DEFAULT_COPY_PRESENTATION,
  type VaultItemsTableCopyPresentation,
} from "../components/vault-items-table/vault-items-table-copy-presentation";
import type { VaultItemsTableRowAction } from "../components/vault-items-table/vault-items-table-row-action";
import { VaultCopyButtonsService } from "../services/vault-copy-buttons.service";

import { VaultItemCopyActions } from "./item-copy-actions";
import { PremiumBadge } from "./vault-icon";

export { DEFAULT_COPY_PRESENTATION, type VaultItemsTableCopyPresentation };
export type { VaultItemsTableRowAction };

/** `copyPresentation$()`: the user's quick copy setting as a copy presentation. */
export function useCopyPresentation(): VaultItemsTableCopyPresentation {
  const copyButtons = useService(VaultCopyButtonsService);
  const presentation$ = useMemo(
    () =>
      copyButtons.showQuickCopyActions$.pipe(
        map((on): VaultItemsTableCopyPresentation => (on ? "expanded" : DEFAULT_COPY_PRESENTATION)),
      ),
    [copyButtons],
  );
  return useObservable(presentation$, DEFAULT_COPY_PRESENTATION);
}

/** Reveal chrome for the quick action strip; see the Angular column. */
export const REVEAL_CLASSES =
  "tw-flex tw-flex-nowrap tw-items-center tw-gap-2 tw-opacity-0 tw-transition-opacity" +
  " tw-pointer-events-none group-hover/row:tw-opacity-100 group-hover/row:tw-pointer-events-auto" +
  " group-has-[:focus-visible]/row:tw-opacity-100" +
  " group-has-[:focus-visible]/row:tw-pointer-events-auto" +
  " [&:has([aria-expanded='true'])]:tw-opacity-100" +
  " [&:has([aria-expanded='true'])]:tw-pointer-events-auto";

/** The actions column's header: right-aligned "Options". */
export function VaultItemsTableActionsHeader() {
  const { t } = useI18n();
  return <span className="tw-w-full tw-text-end">{t("options")}</span>;
}

/** Loading skeleton for the actions column. */
export function VaultItemsTableActionsLoading() {
  return (
    <TableCellV2
      end={
        <div className="tw-flex tw-justify-end">
          <SkeletonText className="tw-w-6" />
        </div>
      }
    />
  );
}

export type VaultItemsTableActionsCellProps<C extends CipherViewLike> = {
  row: C;
  rowActions: readonly VaultItemsTableRowAction<C>[];
  copyPresentation?: VaultItemsTableCopyPresentation;
};

/**
 * React port of `vault-items-table-actions-column`'s cell: hover-revealed Launch and Copy, then the
 * client's overflow menu, also opened by right-clicking anywhere on the row.
 */
export function VaultItemsTableActionsCell<C extends CipherViewLike>({
  row,
  rowActions,
  copyPresentation = DEFAULT_COPY_PRESENTATION,
}: VaultItemsTableActionsCellProps<C>) {
  const { t } = useI18n();
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);
  const platformUtils = useService(PlatformUtilsService);
  const premiumPrompt = useService(PremiumUpgradePromptService);

  const actions = rowActions.filter((action) => action.show?.(row) ?? true);

  const launch = async () => {
    const uri = CipherViewLikeUtils.getLaunchUri(row);
    if (!uri) {
      return;
    }
    if (row.id) {
      const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
      await cipherService.updateLastLaunchedDate(row.id as CipherId, userId);
    }
    platformUtils.launchUri(uri);
  };

  return (
    <TableCellV2
      end={
        <div className="tw-flex tw-flex-nowrap tw-items-center tw-gap-2">
          {!CipherViewLikeUtils.decryptionFailure(row) && (
            <div className={REVEAL_CLASSES}>
              {CipherViewLikeUtils.canLaunch(row) && (
                <IconButton
                  type="button"
                  icon="bwi-external-link"
                  size="small"
                  label={t("launchWebsite")}
                  onClick={() => void launch()}
                />
              )}
              <div className="tw-flex tw-flex-nowrap tw-items-center tw-gap-2">
                <VaultItemCopyActions
                  cipher={row}
                  showQuickCopyActions={copyPresentation === "expanded"}
                />
              </div>
            </div>
          )}
          {actions.length > 0 && (
            <RowMenu
              label={t("optionsForItem", row.name)}
              menu={
                <Menu>
                  {actions.map((action) => {
                    const gated = action.premiumGated?.(row) ?? false;
                    return (
                      <MenuItem
                        key={action.id}
                        id={`vault-items-table_menu-item_${action.id}-${row.id}`}
                        variant={action.variant ?? "primary"}
                        start={<Icon name={action.icon} fixedWidth />}
                        end={
                          gated ? (
                            <div className="-tw-mt-0.5" aria-hidden>
                              <PremiumBadge />
                            </div>
                          ) : undefined
                        }
                        onClick={() => {
                          if (gated) {
                            void premiumPrompt.promptForPremium();
                          } else {
                            void action.run(row);
                          }
                        }}
                      >
                        {action.label}
                      </MenuItem>
                    );
                  })}
                </Menu>
              }
            />
          )}
        </div>
      }
    />
  );
}

/** The overflow trigger, also opened at the cursor by a right-click on its row. */
function RowMenu({ label, menu }: { label: string; menu: React.ReactElement }) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useRef<MenuTriggerHandle | null>(null);

  useEffect(() => {
    const row = buttonRef.current?.closest<HTMLElement>('[role="row"]');
    if (!row) {
      return;
    }
    const onContextMenu = (event: MouseEvent) => {
      // Shift+Ctrl is the escape hatch to the native browser/Electron menu.
      if (event.shiftKey && event.ctrlKey) {
        return;
      }
      triggerRef.current?.toggleMenuOnRightClick(event);
    };
    row.addEventListener("contextmenu", onContextMenu);
    return () => row.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return (
    <MenuTrigger ref={triggerRef} menu={menu}>
      <IconButton ref={buttonRef} type="button" icon="bwi-ellipsis-v" size="small" label={label} />
    </MenuTrigger>
  );
}
