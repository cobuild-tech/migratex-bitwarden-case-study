import { CipherType } from "@bitwarden/common/vault/enums";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { IconButton, Menu, MenuItem, MenuTrigger } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import { CopyFieldAction } from "../services/copy-cipher-field.service";

import { useCopyCipherField } from "./use-copy-cipher-field";

/** A copy entry: the full-phrase label key and the `appCopyField` action. */
export type CopyItem = { key: string; field: CopyFieldAction };

/**
 * Per type: the fields counted for "has values" / "single copyable", and the menu entries (which
 * can differ in order). Mirrors `VaultItemCopyActionsComponent`.
 */
type TypeConfig = { candidates: (cipher: CipherViewLike) => CopyItem[]; menu: CopyItem[] };

const loginItems = (cipher: CipherViewLike): CopyItem[] => {
  const items: CopyItem[] = [
    { key: "copyUsername", field: "username" },
    { key: "copyPassword", field: "password" },
    { key: "copyVerificationCode", field: "totp" },
  ];
  return cipher.viewPassword ? items : items.filter((item) => item.field !== "password");
};

const BANK: CopyItem[] = [
  { key: "copyNameOnAccount", field: "nameOnAccount" },
  { key: "copyAccountNumber", field: "accountNumber" },
  { key: "copyRoutingNumber", field: "routingNumber" },
  { key: "copyBranchNumber", field: "branchNumber" },
  { key: "copyPin", field: "pin" },
  { key: "copyIban", field: "iban" },
  { key: "copySwiftCode", field: "swiftCode" },
];

const TYPES: Partial<Record<CipherType, TypeConfig>> = {
  [CipherType.Login]: { candidates: loginItems, menu: [] },
  [CipherType.Card]: {
    candidates: () => [
      { key: "copySecurityCode", field: "securityCode" },
      { key: "copyNumber", field: "cardNumber" },
    ],
    menu: [
      { key: "copyNumber", field: "cardNumber" },
      { key: "copySecurityCode", field: "securityCode" },
    ],
  },
  [CipherType.Identity]: {
    candidates: () => [
      { key: "copyAddress", field: "address" },
      { key: "copyEmail", field: "email" },
      { key: "copyUsername", field: "username" },
      { key: "copyPhone", field: "phone" },
    ],
    menu: [
      { key: "copyUsername", field: "username" },
      { key: "copyEmail", field: "email" },
      { key: "copyPhone", field: "phone" },
      { key: "copyAddress", field: "address" },
    ],
  },
  [CipherType.BankAccount]: {
    candidates: () => BANK,
    menu: [],
  },
  [CipherType.DriversLicense]: {
    candidates: () => [
      { key: "copyFirstName", field: "firstNameLicense" },
      { key: "copyMiddleName", field: "middleNameLicense" },
      { key: "copyLastName", field: "lastNameLicense" },
      { key: "copyLicenseNumber", field: "licenseNumber" },
    ],
    menu: [],
  },
  [CipherType.Passport]: {
    candidates: () => [
      { key: "copyFirstName", field: "givenName" },
      { key: "copyLastName", field: "surname" },
      { key: "copyPassportNumber", field: "passportNumber" },
      { key: "copyNationalIdentificationNumber", field: "nationalIdentificationNumber" },
    ],
    menu: [],
  },
};

const SSH_MENU: CopyItem[] = [
  { key: "copyPrivateKey", field: "privateKey" },
  { key: "copyPublicKey", field: "publicKey" },
  { key: "copyFingerprint", field: "keyFingerprint" },
];

/** Fields with a value among `items`. */
export function copyableItems(cipher: CipherViewLike, items: CopyItem[]): CopyItem[] {
  return items.filter(({ field }) => CipherViewLikeUtils.hasCopyableValue(cipher, field));
}

/** `findSingleCopyableItem`: the only item with a value, else null. */
export function singleCopyableItem(cipher: CipherViewLike, items: CopyItem[]): CopyItem | null {
  const withValue = copyableItems(cipher, items);
  return withValue.length === 1 ? withValue[0] : null;
}

/** The menu shown when more than one field (or none) has a value. */
export function copyMenuItems(cipher: CipherViewLike): CopyItem[] {
  const type = CipherViewLikeUtils.getType(cipher);
  if (type === CipherType.SshKey) {
    return SSH_MENU;
  }
  const config = TYPES[type];
  if (!config) {
    return [];
  }
  return config.menu.length ? config.menu : config.candidates(cipher);
}

/**
 * Count of populated fields, as `getNumberOf*Values`. Uses `hasCopyableValue`, which reads
 * `copyableFields` on list views and the decrypted fields on full views.
 */
export function copyableValueCount(cipher: CipherViewLike): number {
  const type = CipherViewLikeUtils.getType(cipher);
  if (type === CipherType.SecureNote) {
    return CipherViewLikeUtils.hasCopyableValue(cipher, "secureNote") ? 1 : 0;
  }
  if (type === CipherType.SshKey) {
    return copyableItems(cipher, SSH_MENU).length > 0 ? 1 : 0;
  }
  const config = TYPES[type];
  return config ? copyableItems(cipher, config.candidates(cipher)).length : 0;
}

function CopyFieldButton({
  cipher,
  field,
  icon,
  label,
  disabled,
}: {
  cipher: CipherViewLike;
  field: CopyFieldAction;
  icon: string;
  label: string;
  disabled?: boolean;
}) {
  const { disabled: hostDisabled, copy } = useCopyCipherField({ action: field, cipher, disabled });
  return (
    <IconButton
      type="button"
      icon={icon}
      size="small"
      label={label}
      disabled={hostDisabled}
      onClick={(): void => void copy()}
    />
  );
}

function CopyMenuItem({ cipher, item }: { cipher: CipherViewLike; item: CopyItem }) {
  const { t } = useI18n();
  const { disabled, copy } = useCopyCipherField({ action: item.field, cipher });
  return (
    // `appCopyField` on a menu item hides it while it has nothing to copy.
    <MenuItem
      type="button"
      className={disabled ? "tw-hidden" : undefined}
      onClick={(): void => void copy()}
    >
      {t(item.key)}
    </MenuItem>
  );
}

const QUICK: Partial<
  Record<CipherType, { field: CopyFieldAction; icon: string; key: string; none: string }[]>
> = {
  [CipherType.Login]: [
    { field: "username", icon: "bwi-user", key: "copyUsername", none: "noUsername" },
    { field: "password", icon: "bwi-key", key: "copyPassword", none: "noPassword" },
    { field: "totp", icon: "bwi-clock", key: "copyVerificationCode", none: "noVerificationCode" },
  ],
  [CipherType.Card]: [
    { field: "cardNumber", icon: "bwi-hashtag", key: "copyNumber", none: "noNumber" },
    { field: "securityCode", icon: "bwi-key", key: "copySecurityCode", none: "noSecurityCode" },
  ],
};

export type VaultItemCopyActionsProps = {
  cipher: CipherViewLike;
  showQuickCopyActions?: boolean;
  disabled?: boolean;
};

/** React port of `vault-item-copy-actions`. */
export function VaultItemCopyActions({
  cipher,
  showQuickCopyActions = false,
  disabled = false,
}: VaultItemCopyActionsProps) {
  const { t } = useI18n();
  const type = CipherViewLikeUtils.getType(cipher);
  const quick = QUICK[type];

  let content;
  if (showQuickCopyActions && quick) {
    content = quick
      .filter((q) => q.field !== "password" || cipher.viewPassword)
      .map((q) => (
        <bit-item-action key={q.field}>
          <CopyFieldButton
            cipher={cipher}
            field={q.field}
            icon={q.icon}
            disabled={disabled}
            label={CipherViewLikeUtils.hasCopyableValue(cipher, q.field) ? t(q.key) : t(q.none)}
          />
        </bit-item-action>
      ));
  } else if (type === CipherType.SecureNote) {
    content = (
      <bit-item-action>
        <CopyFieldButton
          cipher={cipher}
          field="secureNote"
          icon="bwi-clone"
          disabled={disabled}
          label={copyableValueCount(cipher) > 0 ? t("copyNote") : t("noDetailsToCopy")}
        />
      </bit-item-action>
    );
  } else if (TYPES[type] || type === CipherType.SshKey) {
    const single =
      type === CipherType.SshKey
        ? null
        : singleCopyableItem(cipher, TYPES[type]!.candidates(cipher));
    const hasValues = copyableValueCount(cipher) > 0;
    content = (
      <bit-item-action>
        {single ? (
          <CopyFieldButton
            cipher={cipher}
            field={single.field}
            icon="bwi-clone"
            label={t(single.key)}
            disabled={disabled}
          />
        ) : (
          <MenuTrigger
            menu={
              <Menu>
                {copyMenuItems(cipher).map((item) => (
                  <CopyMenuItem key={item.field} cipher={cipher} item={item} />
                ))}
              </Menu>
            }
          >
            <IconButton
              type="button"
              icon="bwi-clone"
              size="small"
              label={hasValues ? t("copy") : t("noDetailsToCopy")}
              disabled={disabled || !hasValues}
            />
          </MenuTrigger>
        )}
      </bit-item-action>
    );
  }

  return (
    <div
      data-vault-item-copy-actions=""
      className="tw-flex tw-items-center tw-gap-2 [&_button[biticonbutton]]:-tw-mx-1"
    >
      {content}
    </div>
  );
}
