import { Utils } from "@bitwarden/common/platform/misc/utils";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

/**
 * Framework-neutral port of `PasskeyReportService`. The Angular service is component-provided and
 * therefore not reachable from the root injector the React bridge uses.
 */
export interface PasskeyServiceEntry {
  instructions: string | undefined;
  supportsPasskeyLogin: boolean;
  supportsPasskeyMfa: boolean;
}

export interface PasskeyCipherRow {
  cipher: CipherView;
  instructions: string | undefined;
  supportsPasskeyLogin: boolean;
  supportsPasskeyMfa: boolean;
}

export type PasskeyReportAction = "deleted" | "saved";

export function toPasskeyDirectory(
  entries: ({ domainName: string | null | undefined } & PasskeyServiceEntry)[],
): Map<string, PasskeyServiceEntry> {
  return entries
    .filter((x) => x.domainName != null)
    .reduce(
      (map, entry) => map.set(entry.domainName as string, entry),
      new Map<string, PasskeyServiceEntry>(),
    );
}

export function getPasskeyServiceMatch(
  cipher: CipherView,
  passkeyServices: Map<string, PasskeyServiceEntry>,
): PasskeyServiceEntry | null {
  const { type, login, isDeleted, viewPassword } = cipher;
  if (
    type !== CipherType.Login ||
    !login.hasUris ||
    login.hasFido2Credentials ||
    isDeleted ||
    !viewPassword
  ) {
    return null;
  }
  for (const u of login.uris) {
    if (!u.uri) {
      continue;
    }
    const uri = u.uri.replace("www.", "");
    const key = [Utils.getHost(uri), Utils.getDomain(uri)].find(
      (k) => k != null && passkeyServices.has(k),
    );
    if (key != null) {
      return passkeyServices.get(key) ?? null;
    }
  }
  return null;
}

export function evaluatePasskeyCipher(
  cipher: CipherView,
  passkeyServices: Map<string, PasskeyServiceEntry>,
): PasskeyCipherRow | null {
  const match = getPasskeyServiceMatch(cipher, passkeyServices);
  return match == null
    ? null
    : {
        cipher,
        instructions: match.instructions || undefined,
        supportsPasskeyLogin: match.supportsPasskeyLogin,
        supportsPasskeyMfa: match.supportsPasskeyMfa,
      };
}

export function processPasskeyCiphers(
  ciphers: CipherView[],
  passkeyServices: Map<string, PasskeyServiceEntry>,
): PasskeyCipherRow[] {
  const rows: PasskeyCipherRow[] = [];
  for (const cipher of ciphers) {
    const row = evaluatePasskeyCipher(cipher, passkeyServices);
    if (row != null) {
      rows.push(row);
    }
  }
  return rows;
}

export function applyPasskeyDialogResult(
  currentRows: PasskeyCipherRow[],
  action: PasskeyReportAction,
  originalCipher: CipherView,
  passkeyServices: Map<string, PasskeyServiceEntry>,
  updatedCipherView?: CipherView,
): PasskeyCipherRow[] {
  if (action === "deleted") {
    return currentRows.filter((r) => r.cipher.id !== originalCipher.id);
  }
  if (action === "saved" && updatedCipherView) {
    const updatedRow = evaluatePasskeyCipher(updatedCipherView, passkeyServices);
    const index = currentRows.findIndex((r) => r.cipher.id === updatedCipherView.id);
    const rows = [...currentRows];
    if (updatedRow != null && index > -1) {
      rows[index] = updatedRow;
    } else if (updatedRow == null && index > -1) {
      rows.splice(index, 1);
    }
    return rows;
  }
  return [...currentRows];
}

/** Angular `filterCiphersByOrg` status ordering: 0, then 1 (my vault) inserted second. */
export function passkeyFilterStatuses(rows: PasskeyCipherRow[]): (number | string)[] {
  const statuses: (number | string)[] = [0];
  for (const row of rows) {
    if (row.cipher.organizationId != null && !statuses.includes(row.cipher.organizationId)) {
      statuses.push(row.cipher.organizationId);
    } else if (row.cipher.organizationId == null && !statuses.includes(1)) {
      statuses.splice(1, 0, 1);
    }
  }
  return statuses;
}
