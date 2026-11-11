// Framework-free rules of `CipherViewComponent` and its sections (u29 package b).
import { catchError, combineLatest, from, map, Observable, of, startWith, switchMap } from "rxjs";

// eslint-disable-next-line no-restricted-imports
import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { isCardExpired } from "@bitwarden/common/autofill/utils";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { getByIds } from "@bitwarden/common/platform/misc";
import { CipherId, UserId } from "@bitwarden/common/types/guid";
import {
  CipherRiskService,
  isPasswordAtRisk,
} from "@bitwarden/common/vault/abstractions/cipher-risk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { CipherType, LinkedIdType } from "@bitwarden/common/vault/enums";
import { LinkedMetadata } from "@bitwarden/common/vault/linked-field-option.decorator";
import { CardView } from "@bitwarden/common/vault/models/view/card.view";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";
import { FolderView } from "@bitwarden/common/vault/models/view/folder.view";
import { IdentityView } from "@bitwarden/common/vault/models/view/identity.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { SecurityTaskType, TaskService } from "@bitwarden/common/vault/tasks";

// ---------------------------------------------------------------------------------------------
// Section visibility (`CipherViewComponent` computed signals)
// ---------------------------------------------------------------------------------------------

const anyValue = (value: object | null | undefined) =>
  Object.values(value ?? {}).some((v) => Boolean(v));

export function hasCard(cipher: CipherView): boolean {
  const { cardholderName, code, expMonth, expYear, number } = cipher.card ?? ({} as CardView);
  return Boolean(cardholderName || code || expMonth || expYear || number);
}

export function cardIsExpired(cipher: CipherView): boolean {
  return isCardExpired(cipher.card);
}

export function hasLogin(cipher: CipherView): boolean {
  const { username, password, totp, fido2Credentials } = cipher.login ?? ({} as LoginView);
  return Boolean(username || password || totp || (fido2Credentials?.length ?? 0) > 0);
}

export function hasAutofill(cipher: CipherView): boolean {
  return (cipher.login?.uris?.length ?? 0) > 0;
}

export function hasSshKey(cipher: CipherView): boolean {
  return !!cipher.sshKey?.privateKey;
}

export const hasBankAccount = (cipher: CipherView) => anyValue(cipher.bankAccount);
export const hasDriversLicense = (cipher: CipherView) => anyValue(cipher.driversLicense);
export const hasPassport = (cipher: CipherView) => anyValue(cipher.passport);

// ---------------------------------------------------------------------------------------------
// Data streams (`CipherViewComponent` toSignal pipelines)
// ---------------------------------------------------------------------------------------------

export type CipherViewDeps = {
  organizationService: Pick<OrganizationService, "organizations$">;
  collectionService: Pick<CollectionService, "decryptedCollections$">;
  folderService: Pick<FolderService, "getDecrypted$">;
  cipherService: Pick<CipherService, "ciphers$">;
  taskService: Pick<TaskService, "pendingTasks$">;
  billingAccountService: Pick<BillingAccountProfileStateService, "hasPremiumFromAnySource$">;
  cipherRiskService: Pick<CipherRiskService, "computeCipherRiskForUser">;
  logService: Pick<LogService, "error">;
};

type UserId$ = Observable<UserId | null | undefined>;

/** Provided collections win; else the cipher's `collectionIds` from the user's collections. */
export function resolvedCollections$(
  deps: Pick<CipherViewDeps, "collectionService">,
  userId$: UserId$,
  cipher: CipherView,
  providedCollections: CollectionView[] | undefined,
): Observable<CollectionView[] | undefined> {
  return userId$.pipe(
    switchMap((userId) => {
      if (providedCollections && providedCollections.length > 0) {
        return of(providedCollections);
      }
      if (!userId) {
        return of(undefined);
      }
      if (cipher.collectionIds && cipher.collectionIds.length > 0) {
        return deps.collectionService
          .decryptedCollections$(userId)
          .pipe(getByIds(cipher.collectionIds));
      }
      return of(undefined);
    }),
  );
}

export function organization$(
  deps: Pick<CipherViewDeps, "organizationService">,
  userId$: UserId$,
  cipher: CipherView,
): Observable<Organization | undefined> {
  return userId$.pipe(
    switchMap((userId) => {
      if (!userId || !cipher?.organizationId) {
        return of(undefined);
      }
      return deps.organizationService
        .organizations$(userId)
        .pipe(map((orgs) => orgs.find((org) => org.id === cipher.organizationId)));
    }),
  );
}

export function folder$(
  deps: Pick<CipherViewDeps, "folderService">,
  userId$: UserId$,
  cipher: CipherView,
): Observable<FolderView | undefined> {
  return userId$.pipe(
    switchMap((userId) => {
      if (!userId || !cipher?.folderId) {
        return of(undefined);
      }
      return deps.folderService.getDecrypted$(cipher.folderId, userId) as Observable<
        FolderView | undefined
      >;
    }),
  );
}

/** An org login with a pending "update at-risk credential" task the user can act on. */
export function hadPendingChangePasswordTask$(
  deps: Pick<CipherViewDeps, "cipherService" | "taskService" | "logService">,
  userId$: UserId$,
  cipher: CipherView,
): Observable<boolean> {
  return userId$.pipe(
    switchMap((userId) => {
      if (cipher?.type !== CipherType.Login || !cipher?.organizationId || !userId) {
        return of(false);
      }
      return combineLatest([
        deps.cipherService.ciphers$(userId),
        deps.taskService.pendingTasks$(userId),
      ]).pipe(
        map(([allCiphers, tasks]) => {
          const stored = allCiphers[cipher?.id as CipherId];
          // Show tasks only for Manage and Edit permissions
          if (!stored?.edit || !stored?.viewPassword) {
            return false;
          }
          return (
            tasks?.some(
              (task) =>
                task.cipherId === cipher?.id &&
                task.type === SecurityTaskType.UpdateAtRiskCredential,
            ) ?? false
          );
        }),
        catchError((error: unknown) => {
          deps.logService.error("Failed to retrieve change password tasks for cipher", error);
          return of(false);
        }),
      );
    }),
  );
}

/**
 * Whether the login password is at risk. Only evaluated for an editable, personal, non-deleted
 * login of a premium user (the user id is required for the check).
 */
export function passwordIsAtRisk$(
  deps: Pick<CipherViewDeps, "billingAccountService" | "cipherRiskService" | "logService">,
  userId$: UserId$,
  cipher: CipherView,
  hasAnonymousPremium: boolean,
): Observable<boolean> {
  const check = async (userId: UserId) => {
    try {
      const risk = await deps.cipherRiskService.computeCipherRiskForUser(
        cipher.id as CipherId,
        userId,
        true,
      );
      return isPasswordAtRisk(risk);
    } catch (error: unknown) {
      deps.logService.error("Failed to check if password is at risk", error);
      return false;
    }
  };
  return userId$.pipe(
    switchMap((userId) => {
      if (
        !cipher.hasLoginPassword ||
        !cipher.edit ||
        cipher.organizationId ||
        cipher.isDeleted ||
        !userId
      ) {
        return of(false);
      }
      const ifPremium = () => from(check(userId)).pipe(startWith(false));
      // `switchPremium$`: the anonymous fallback is unreachable here (userId is required).
      return deps.billingAccountService
        .hasPremiumFromAnySource$(userId)
        .pipe(switchMap((isPremium) => (isPremium ? ifPremium() : of(false))));
    }),
  );
}

export function showChangePasswordLink(state: {
  hideChangePasswordLink: boolean;
  hasLoginUri: boolean | undefined;
  hadPendingChangePasswordTask: boolean;
  passwordIsAtRisk: boolean;
  showAtRiskPasswordNotifications: boolean | undefined;
}): boolean {
  return Boolean(
    !state.hideChangePasswordLink &&
    state.hasLoginUri &&
    // A pending task comes from an organization and wins over the user's notification setting.
    (state.hadPendingChangePasswordTask ||
      (state.passwordIsAtRisk && state.showAtRiskPasswordNotifications)),
  );
}

// ---------------------------------------------------------------------------------------------
// Section helpers
// ---------------------------------------------------------------------------------------------

/** `ViewIdentitySectionsComponent.addressFields`. */
export function identityAddress(cipher: CipherView | null): string {
  if (!cipher?.identity) {
    return "";
  }
  const { address1, address2, address3, fullAddressPart2, country } = cipher.identity;
  return [address1, address2, address3, fullAddressPart2, country].filter(Boolean).join("\n");
}

export function identitySections(cipher: CipherView | null) {
  const identity = cipher?.identity ?? ({} as IdentityView);
  const address = identityAddress(cipher);
  return {
    address,
    addressRows: address.split("\n").length,
    personal: Boolean(identity.fullName || identity.username || identity.company),
    identification: Boolean(identity.ssn || identity.passportNumber || identity.licenseNumber),
    contact: Boolean(identity.email || identity.phone || address),
  };
}

/** `CustomFieldV2Component.getLinkedFieldsOptionsForCipher`. */
export function linkedFieldOptions(
  type: CipherType | undefined,
): Map<number, LinkedMetadata> | undefined {
  switch (type) {
    case CipherType.Login:
      return LoginView.prototype.linkedFieldOptions;
    case CipherType.Card:
      return CardView.prototype.linkedFieldOptions;
    case CipherType.Identity:
      return IdentityView.prototype.linkedFieldOptions;
    default:
      return undefined;
  }
}

export function linkedTypeKey(
  type: CipherType | undefined,
  linkedId: LinkedIdType | undefined,
): string | null {
  const meta = linkedId == null ? undefined : linkedFieldOptions(type)?.get(linkedId);
  return meta ? meta.i18nKey : null;
}

/** `CardDetailsComponent.setSectionTitle` (key and parameter). */
export function cardSectionTitle(brand: string | undefined | null): [string, string?] {
  return brand && brand !== "Other" ? ["cardBrandDetails", brand] : ["cardDetails"];
}

/**
 * Splits an ISO-like `YYYY-MM-DD` / `YYYY-MM` / `YYYY` string into a date and the `DatePipe`
 * format the passport and driver's license views use. `null` means "show the text as is".
 */
export function parseDocumentDate(
  dateStr: string,
  allowYearMonth: boolean,
): { date: Date; format: "longDate" | "MMMM y" } | null {
  const [year, month, day] = dateStr.split("-");
  if (year && month && day) {
    return { date: new Date(+year, +month - 1, +day), format: "longDate" };
  }
  if (allowYearMonth && year && month) {
    return { date: new Date(+year, +month - 1, 1), format: "MMMM y" };
  }
  return null;
}
