import { ComponentProps, ReactElement, Ref, useMemo } from "react";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import {
  RestrictedCipherType,
  RestrictedItemTypesService,
} from "@bitwarden/common/vault/services/restricted-item-types.service";
import {
  Button,
  Dialog,
  DialogConfig,
  DialogService,
  Icon,
  IconTile,
  Item,
  ItemContent,
  Menu,
  MenuDivider,
  MenuItem,
  MenuTrigger,
  PopoverAnchor,
  PopoverAnchorProps,
  useMergeRefs,
  useTooltip,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { useVfo1Enabled } from "./cipher-view-sections";
import { vfo1IconClass, vfo1Key } from "./collection-folder-dialogs-data";
import {
  AddItemDialogCloseResult,
  AddItemDialogData,
  addItemDialogSize,
  AddItemGridResult,
  addItemGridItems,
  ADD_ITEM_LARGE_THRESHOLD,
  canCreateAnything,
  isOnlyCollectionCreation,
  newCipherButtonLabelKey,
  newCipherMenuItems,
} from "./new-item-menu-data";

type BitwardenIcon = ComponentProps<typeof Icon>["name"];
type ButtonType = NonNullable<ComponentProps<typeof Button>["buttonType"]>;

const NO_RESTRICTIONS: RestrictedCipherType[] = [];

function useRestrictedTypes(): RestrictedCipherType[] {
  const service = useService(RestrictedItemTypesService);
  return useObservable(service.restricted$, NO_RESTRICTIONS);
}

function useNewItemDialogFlag(): boolean {
  const config = useService(ConfigService);
  const flag$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.PM32009NewItemTypes), [config]);
  return useObservable(flag$, false);
}

/**
 * The coachmark popover anchored to the "New" button. The Angular `CoachmarkService` tour lives
 * in the personal vault (its `addItem` step routes to `/vault`), so the caller that owns the tour
 * supplies the open state and popover; without it the button renders no coachmark.
 */
export type NewCipherMenuCoachmark = {
  open: boolean;
  popover: ReactElement;
  onOpenChange: (open: boolean) => void;
  position?: PopoverAnchorProps["position"];
};

export type NewCipherMenuProps = {
  canCreateCipher?: boolean;
  canCreateFolder?: boolean;
  canCreateCollection?: boolean;
  canCreateSshKey?: boolean;
  icon?: BitwardenIcon;
  buttonType?: ButtonType;
  id?: string;
  /** e.g. the organization is suspended. */
  disabled?: boolean;
  coachmark?: NewCipherMenuCoachmark;
  onFolderAdded?: () => void;
  onCollectionAdded?: () => void;
  onCipherAdded?: (type: CipherType) => void;
  /** `(onAddItemDialog)`: the `PM32009NewItemTypes` button was clicked. */
  onAddItemDialog?: () => void;
};

/**
 * A `Button` with `[bitTooltip]` that keeps the caller's `ref`, so it can be the child of
 * `MenuTrigger` (the `Tooltip` wrapper would swallow its ref). With `coachmark`, the popover is
 * anchored to the button element itself, as Angular's `[bitPopoverAnchorFor]` on the `<button>`.
 * It must sit inside `MenuTrigger`: that trigger's own `ref` is an imperative handle, not an
 * element, and a `PopoverAnchor` around it would re-anchor on every render.
 */
function TooltipButton({
  tooltip: content,
  coachmark,
  ref,
  ...props
}: ComponentProps<typeof Button> & {
  tooltip: string;
  coachmark?: NewCipherMenuCoachmark;
  ref?: Ref<HTMLElement>;
}) {
  const { tooltip, triggerRef, triggerProps } = useTooltip({ content });
  const mergedRef = useMergeRefs(ref, triggerRef);
  /* React 19 passes `ref` as a prop; Button spreads it onto the element. */
  const button = <Button {...({ ...props, ref: mergedRef } as object)} {...triggerProps} />;
  return (
    <>
      {coachmark ? (
        <PopoverAnchor
          popover={coachmark.popover}
          open={coachmark.open}
          onOpenChange={coachmark.onOpenChange}
          position={coachmark.position}
          spotlight={coachmark.open}
          host={null}
        >
          {button}
        </PopoverAnchor>
      ) : (
        button
      )}
      {tooltip}
    </>
  );
}

/** React port of `NewCipherMenuComponent` (`vault-new-cipher-menu`). */
export function NewCipherMenu({
  canCreateCipher = false,
  canCreateFolder = false,
  canCreateCollection = false,
  canCreateSshKey = false,
  icon = "bwi-plus",
  buttonType = "primary",
  id,
  disabled = false,
  coachmark,
  onFolderAdded,
  onCollectionAdded,
  onCipherAdded,
  onAddItemDialog,
}: NewCipherMenuProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const useNewItemDialog = useNewItemDialogFlag();
  const restricted = useRestrictedTypes();

  const perms = { canCreateCipher, canCreateFolder, canCreateCollection };
  if (!canCreateAnything(perms)) {
    return null;
  }

  const label = t(newCipherButtonLabelKey(perms, buttonType, vfo1));
  const onlyCollection = isOnlyCollectionCreation(perms);

  const handleClick = () => {
    if (onlyCollection) {
      onCollectionAdded?.();
      return;
    }
    if (useNewItemDialog) {
      onAddItemDialog?.();
    }
  };

  let button = (
    <TooltipButton
      tooltip={disabled ? t("organizationIsSuspended") : ""}
      buttonType={buttonType}
      type="button"
      id={id ?? (useNewItemDialog ? "newItemButton" : "newItemDropdown")}
      disabled={disabled}
      coachmark={coachmark}
      title={label}
      aria-label={label}
      startIcon={icon}
      onClick={handleClick}
    >
      {label}
    </TooltipButton>
  );

  if (!useNewItemDialog && !onlyCollection) {
    const items = newCipherMenuItems(restricted, canCreateCipher, canCreateSshKey);
    button = (
      <MenuTrigger
        menu={
          <Menu>
            {items.map((item) => (
              <MenuItem
                key={item.type}
                type="button"
                start={<Icon name={item.icon as BitwardenIcon} fixedWidth aria-hidden="true" />}
                onClick={() => onCipherAdded?.(item.type)}
              >
                {t(item.labelKey)}
              </MenuItem>
            ))}
            {(canCreateFolder || canCreateCollection) && <MenuDivider />}
            {canCreateFolder && (
              <MenuItem
                type="button"
                start={<Icon name="bwi-folder" fixedWidth />}
                onClick={() => onFolderAdded?.()}
              >
                {t("folder")}
              </MenuItem>
            )}
            {canCreateCollection && (
              <MenuItem
                type="button"
                start={
                  <Icon
                    name={vfo1IconClass("bwi-collection-shared", vfo1) as BitwardenIcon}
                    fixedWidth
                  />
                }
                onClick={() => onCollectionAdded?.()}
              >
                {t(vfo1Key(vfo1, "collection", "sharedFolder"))}
              </MenuItem>
            )}
          </Menu>
        }
      >
        {button}
      </MenuTrigger>
    );
  }

  return useNewItemDialog ? button : <div>{button}</div>;
}

export type AddItemGridProps = {
  canCreateCipher?: boolean;
  canCreateFolder?: boolean;
  canCreateCollection?: boolean;
  canCreateSshKey?: boolean;
  onItemSelected: (result: AddItemGridResult) => void;
};

/** React port of `AddItemGridComponent`. */
export function AddItemGrid({
  canCreateCipher = true,
  canCreateFolder = false,
  canCreateCollection = false,
  canCreateSshKey = false,
  onItemSelected,
}: AddItemGridProps) {
  const { t } = useI18n();
  const vfo1 = useVfo1Enabled();
  const restricted = useRestrictedTypes();
  const items = addItemGridItems(
    { canCreateCipher, canCreateFolder, canCreateCollection, canCreateSshKey },
    restricted,
    vfo1,
  );

  return (
    <ul
      className={
        "tw-grid tw-grid-cols-1 tw-gap-x-4 tw-gap-y-2 tw-list-none tw-p-0 tw-m-0" +
        (items.length >= ADD_ITEM_LARGE_THRESHOLD ? " md:tw-grid-cols-2" : "")
      }
    >
      {items.map((item) => (
        <li key={item.labelKey}>
          <Item className="!tw-mb-0">
            <ItemContent
              as="button"
              type="button"
              className="tw-w-full tw-flex tw-items-center tw-gap-4"
              onClick={() => onItemSelected(item.result)}
              start={<IconTile icon={item.icon as BitwardenIcon} variant="primary" size="base" />}
              secondary={t(item.subtitleKey)}
              end={<Icon name="bwi-angle-right" className="tw-text-main bwi-lg" />}
            >
              {t(item.labelKey)}
            </ItemContent>
          </Item>
        </li>
      ))}
    </ul>
  );
}

/** React port of `AddItemDialogComponent`. */
export function AddItemDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<AddItemDialogCloseResult>();
  const data = useDialogData<AddItemDialogData>();
  const vfo1 = useVfo1Enabled();
  const restricted = useRestrictedTypes();
  const perms = {
    canCreateCipher: data?.canCreateCipher ?? true,
    canCreateFolder: data?.canCreateFolder ?? false,
    canCreateCollection: data?.canCreateCollection ?? false,
    canCreateSshKey: data?.canCreateSshKey ?? false,
  };
  const size = addItemDialogSize(addItemGridItems(perms, restricted, vfo1).length);

  return (
    <Dialog size={size} background="alt" title={t("chooseItemToAdd")}>
      <AddItemGrid
        {...perms}
        onItemSelected={(result) => {
          void ref.close(result);
        }}
      />
    </Dialog>
  );
}

/** `AddItemDialogComponent.open(dialogService, data)`. */
export function openAddItemDialog(
  dialogService: Pick<DialogService, "open">,
  data: AddItemDialogData,
) {
  return dialogService.open<AddItemDialogCloseResult, AddItemDialogData>(AddItemDialog, {
    data,
  } as DialogConfig<AddItemDialogData>);
}
