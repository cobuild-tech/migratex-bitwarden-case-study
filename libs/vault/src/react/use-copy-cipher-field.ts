import { useEffect, useState } from "react";
import { firstValueFrom } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { uuidAsString } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import {
  CipherViewLike,
  CipherViewLikeUtils,
} from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { useService } from "@bitwarden/react-core";

import { CopyAction, CopyCipherFieldService } from "../services/copy-cipher-field.service";

import { cipherFieldValue } from "./copy-cipher-field-data";

export type UseCopyCipherFieldOptions = {
  /** `appCopyField`: the field to copy. */
  action: CopyAction;
  cipher: CipherViewLike | null | undefined;
  /** Externally forced disabled state (e.g. while a list refreshes). */
  disabled?: boolean;
};

export type UseCopyCipherFieldResult = {
  /**
   * The host's disabled state: forced, or the field has no value, or TOTP is not allowed.
   * Menu items hide themselves when this is `true` (`tw-hidden`), as the directive does.
   */
  disabled: boolean;
  /** The click handler. Does nothing while disabled. */
  copy: () => Promise<void>;
};

/**
 * React port of `CopyCipherFieldDirective` (`[appCopyField]`). Reprompt, the toast and event
 * collection stay in the shared `CopyCipherFieldService`, exactly as the directive uses it.
 */
export function useCopyCipherField({
  action,
  cipher,
  disabled = false,
}: UseCopyCipherFieldOptions): UseCopyCipherFieldResult {
  const copyService = useService(CopyCipherFieldService);
  const accountService = useService(AccountService);
  const cipherService = useService(CipherService);

  // `null` until the async availability check runs, matching the directive's initial host state.
  const [unavailable, setUnavailable] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    const check = async () => {
      const result =
        !cipher ||
        !CipherViewLikeUtils.hasCopyableValue(cipher, action) ||
        (action === "totp" && !(await copyService.totpAllowed(cipher)));
      if (current) {
        setUnavailable(result);
      }
    };
    void check();
    return () => {
      current = false;
    };
  }, [action, cipher, copyService]);

  const hostDisabled = disabled || unavailable === true;

  const copy = async () => {
    if (hostDisabled || !cipher) {
      return;
    }
    let full: CipherView;
    if (CipherViewLikeUtils.isCipherListView(cipher)) {
      // A `CipherListView` holds no secrets: decrypt the full cipher first.
      const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
      const encrypted = await cipherService.get(uuidAsString(cipher.id!), userId);
      full = await cipherService.decrypt(encrypted, userId);
    } else {
      full = cipher;
    }
    await copyService.copy(cipherFieldValue(full, action) ?? "", action, cipher);
  };

  return { disabled: hostDisabled, copy };
}
