import { ReactNode } from "react";

import { Button, StatusLockup, Svg } from "@bitwarden/react-components";
import { useI18n } from "@bitwarden/react-core";

import {
  ADD_ITEM_EMPTY_STATES,
  EMPTY_VAULT_STATE,
  emptyVaultProperties,
  EmptyVaultInputs,
} from "./empty-vault-data";

export type EmptyVaultProps = EmptyVaultInputs & {
  /** `(clearSearch)` */
  onClearSearch?: () => void;
  /** `(clearFilters)` */
  onClearFilters?: () => void;
  /** `[slot=empty-add-item]`: shown only for the "vault is empty" states. */
  addItem?: ReactNode;
};

/**
 * React port of `EmptyVaultComponent` (`vault-empty-vault`). Purely presentational; pair it with
 * `VaultItemsTable`'s `renderEmpty` context (`hasItems`, `filterValues`, `clearSearch`,
 * `clearFilters`).
 */
export function EmptyVault({ onClearSearch, onClearFilters, addItem, ...inputs }: EmptyVaultProps) {
  const { t } = useI18n();
  const props = emptyVaultProperties(inputs, t);
  if (!props) {
    return null;
  }

  let button: ReactNode = null;
  if (ADD_ITEM_EMPTY_STATES.includes(props.key)) {
    button = addItem;
  } else if (props.key === EMPTY_VAULT_STATE.noSearchMatches) {
    button = (
      <Button buttonType="secondary" startIcon="bwi-clear" onClick={() => onClearSearch?.()}>
        {t("clearSearch")}
      </Button>
    );
  } else if (props.key === EMPTY_VAULT_STATE.noFilterMatches) {
    button = (
      <Button buttonType="secondary" startIcon="bwi-clear" onClick={() => onClearFilters?.()}>
        {t("clearAll")}
      </Button>
    );
  }

  return (
    <StatusLockup
      graphic={props.icon ? <Svg content={props.icon} /> : undefined}
      title={props.title ? <span>{props.title}</span> : undefined}
      description={props.description ? <span>{props.description}</span> : undefined}
      button={button ?? undefined}
    />
  );
}
