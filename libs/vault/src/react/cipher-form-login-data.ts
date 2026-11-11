import {
  UriMatchStrategy,
  UriMatchStrategySetting,
} from "@bitwarden/common/models/domain/domain-service";
import { AttachmentView } from "@bitwarden/common/vault/models/view/attachment.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { Fido2CredentialView } from "@bitwarden/common/vault/models/view/fido2-credential.view";
import { LoginUriView } from "@bitwarden/common/vault/models/view/login-uri.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";

import type { CipherFormConfig } from "../cipher-form/abstractions/cipher-form-config.service";
import { DESKTOP_APP_URI_PREFIX } from "../models/desktop-app-uri.constants";

/**
 * Framework-free rules of the login details, autofill options and attachments components
 * (`vault-login-details-section`, `vault-autofill-options`, `vault-autofill-uri-option`,
 * `app-cipher-attachments`).
 */

type Translate = (key: string, ...args: unknown[]) => string;

// ---------------------------------------------------------------------------------------------
// Login details
// ---------------------------------------------------------------------------------------------

export type LoginDetailsValue = {
  username: string | null | undefined;
  password: string | null | undefined;
  totp: string | null | undefined;
};

/** `viewHiddenFields`: the original cipher's `viewPassword`, or `true` for a new cipher. */
export function loginViewHiddenFields(originalCipherView: CipherView | null): boolean {
  return originalCipherView ? originalCipherView.viewPassword : true;
}

/**
 * `ngOnInit`: `initFromExistingCipher` (initial values win with `??`; passkeys kept unless
 * cloning) or `initNewCipher` (initial values with `||`, no TOTP).
 */
export function initialLoginValue(
  config: Pick<CipherFormConfig, "mode" | "initialValues">,
  prefill: CipherView | null,
): { value: LoginDetailsValue; fido2Credentials: Fido2CredentialView[] | null | undefined } {
  const initialValues = config.initialValues;
  if (prefill) {
    const login = prefill.login;
    return {
      value: {
        username: initialValues?.username ?? login.username,
        password: initialValues?.password ?? login.password,
        totp: login.totp,
      },
      fido2Credentials: config.mode !== "clone" ? login.fido2Credentials : undefined,
    };
  }
  return {
    value: {
      username: initialValues?.username || "",
      password: initialValues?.password || "",
      totp: "",
    },
    fido2Credentials: undefined,
  };
}

/** The `valueChanges` subscriber: `getRawValue()` into `cipher.login`, TOTP trimmed. */
export function patchLoginDetails(cipher: CipherView, value: LoginDetailsValue): CipherView {
  Object.assign(cipher.login, {
    username: value.username,
    password: value.password,
    totp: value.totp?.trim(),
  } as LoginView);
  return cipher;
}

/** `logVisibleEvent`: only a reveal, only in edit/partial-edit, only with an original cipher. */
export function shouldLogLoginReveal(
  visible: boolean,
  config: Pick<CipherFormConfig, "mode" | "originalCipher">,
): boolean {
  return visible && ["edit", "partial-edit"].includes(config.mode) && !!config.originalCipher;
}

export const DeletePasskeyDialogResult = Object.freeze({
  Delete: "delete",
  Cancel: "cancel",
} as const);
export type DeletePasskeyDialogResult =
  (typeof DeletePasskeyDialogResult)[keyof typeof DeletePasskeyDialogResult];

// ---------------------------------------------------------------------------------------------
// Autofill options
// ---------------------------------------------------------------------------------------------

export type UriField = {
  uri: string | null | undefined;
  matchDetection: UriMatchStrategySetting | null | undefined;
};

export type AutofillOptionsValue = {
  uris: UriField[];
  autofillOnPageLoad: boolean | null | undefined;
};

/**
 * `ngOnInit`: existing URIs (plus `initialValues.loginUri` when the form did not start from the
 * cache and the URI is not already there), or one URI for a new cipher.
 */
export function initialAutofillValue(
  config: Pick<CipherFormConfig, "initialValues">,
  prefill: CipherView | null,
  initializedWithCachedCipher: boolean,
): AutofillOptionsValue {
  const loginUri = config.initialValues?.loginUri;
  if (prefill) {
    const login = prefill.login;
    const uris: UriField[] = (login.uris ?? []).map((u) => ({
      uri: u.uri,
      matchDetection: u.match,
    }));
    if (
      loginUri &&
      !initializedWithCachedCipher &&
      // `findIndex(...) === -1`: no URI list at all also skips the initial value.
      login.uris?.findIndex((u) => u.uri === loginUri) === -1
    ) {
      uris.push({ uri: loginUri, matchDetection: null });
    }
    return { uris, autofillOnPageLoad: login.autofillOnPageLoad };
  }
  return {
    uris: [{ uri: loginUri ?? null, matchDetection: null }],
    autofillOnPageLoad: null,
  };
}

/**
 * The `valueChanges` subscriber. A drop/keyboard reorder (`updateUriFields`) writes
 * `match ?? null`; pass `nullMatch` for that path.
 */
export function patchAutofillOptions(
  cipher: CipherView,
  value: AutofillOptionsValue,
  nullMatch = false,
): CipherView {
  cipher.login.uris = value.uris.map(
    (u) =>
      Object.assign(new LoginUriView(), {
        uri: u.uri,
        match: nullMatch ? (u.matchDetection ?? null) : u.matchDetection,
      }) as LoginUriView,
  );
  if (!nullMatch) {
    cipher.login.autofillOnPageLoad = value.autofillOnPageLoad as boolean;
  }
  return cipher;
}

/** `moveItemInArray` on a copy. */
export function moveUri<T>(list: T[], from: number, to: number): T[] {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

/** `autofillOptions`, with the default's label updated from `autofillOnPageLoadDefault$`. */
export function autofillOnPageLoadOptions(
  t: Translate,
  defaultValue?: boolean | null,
): { label: string; value: boolean | null }[] {
  const options: { label: string; value: boolean | null }[] = [
    { label: t("default"), value: null },
    { label: t("yes"), value: true },
    { label: t("no"), value: false },
  ];
  if (defaultValue === undefined) {
    return options;
  }
  const defaultOption = options.find((o) => o.value === defaultValue);
  if (defaultOption) {
    options[0].label = t("defaultLabelWithValue", defaultOption.label);
  }
  return options;
}

export const ADVANCED_MATCH_WARNING: Partial<Record<UriMatchStrategySetting, string>> = {
  [UriMatchStrategy.StartsWith]: "startsWithAdvancedOptionWarning",
  [UriMatchStrategy.RegularExpression]: "regExAdvancedOptionWarning",
};

export function isAdvancedMatch(strategy: UriMatchStrategySetting | null | undefined): boolean {
  return (
    strategy === UriMatchStrategy.StartsWith || strategy === UriMatchStrategy.RegularExpression
  );
}

/** `uriMatchOptions`; a non-null default shows as "Default (<label>)". */
export function uriMatchOptions(
  t: Translate,
  defaultMatchDetection?: UriMatchStrategySetting | null,
): { label: string; value: UriMatchStrategySetting | null; disabled?: boolean }[] {
  const options: { label: string; value: UriMatchStrategySetting | null; disabled?: boolean }[] = [
    { label: t("default"), value: null },
    { label: t("baseDomain"), value: UriMatchStrategy.Domain },
    { label: t("host"), value: UriMatchStrategy.Host },
    { label: t("exact"), value: UriMatchStrategy.Exact },
    { label: t("never"), value: UriMatchStrategy.Never },
    { label: t("uriAdvancedOption"), value: null, disabled: true },
    { label: t("startsWith"), value: UriMatchStrategy.StartsWith },
    { label: t("regEx"), value: UriMatchStrategy.RegularExpression },
  ];
  if (defaultMatchDetection != null) {
    options[0].label = t(
      "defaultLabelWithValue",
      options.find((o) => o.value === defaultMatchDetection)?.label,
    );
  }
  return options;
}

/** `uriLabel`: "App (URI)" only for `desktopapp://` URIs when `showAppLabel`. */
export function uriLabel(
  t: Translate,
  uri: string | null | undefined,
  index: number,
  showAppLabel: boolean,
): string {
  const isAppUri = showAppLabel && (uri?.startsWith(DESKTOP_APP_URI_PREFIX) ?? false);
  if (isAppUri) {
    return index === 0 ? t("appUri") : t("appUriCount", index + 1);
  }
  return index === 0 ? t("websiteUri") : t("websiteUriCount", index + 1);
}

/** `getMatchHints()`: the default hint, plus the advanced warning key. */
export function uriMatchHints(strategy: UriMatchStrategySetting | null | undefined): string[] {
  const hints = ["uriMatchDefaultStrategyHint"];
  if (isAdvancedMatch(strategy)) {
    hints.push(ADVANCED_MATCH_WARNING[strategy as UriMatchStrategySetting] as string);
  }
  return hints;
}

// ---------------------------------------------------------------------------------------------
// Attachments
// ---------------------------------------------------------------------------------------------

/** 500 MB. */
export const MAX_ATTACHMENT_FILE_SIZE = 524288000;

/** The pre-upload checks of `submit`, as the error toast's message key (or `null`). */
export function attachmentUploadError(
  file: File | null | undefined,
  attachments: AttachmentView[] | null | undefined,
): "selectFile" | "maxFileSize" | "duplicateAttachmentNameError" | null {
  if (file == null) {
    return "selectFile";
  }
  if (file.size > MAX_ATTACHMENT_FILE_SIZE) {
    return "maxFileSize";
  }
  if ((attachments ?? []).some((a) => (a.fileName ?? "") === file.name)) {
    return "duplicateAttachmentNameError";
  }
  return null;
}

/** The upload error toast: a string error, an `Error`'s message, else `unexpectedError`. */
export function attachmentUploadErrorMessage(error: unknown, t: Translate): string {
  if (typeof error === "string") {
    return error;
  }
  if (error instanceof Error && error?.message) {
    return error.message;
  }
  return t("unexpectedError");
}

/** `AttachmentDialogResult` (same values as the Angular dialog). */
export const AttachmentDialogResult = Object.freeze({
  Uploaded: "uploaded",
  Removed: "removed",
  Closed: "closed",
} as const);
export type AttachmentDialogResult =
  (typeof AttachmentDialogResult)[keyof typeof AttachmentDialogResult];
export interface AttachmentDialogCloseResult {
  action: AttachmentDialogResult;
}
