import { ReactNode, useEffect, useMemo, useState } from "react";
import { of } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getOptionalUserId } from "@bitwarden/common/auth/services/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { EmergencyAccessId } from "@bitwarden/common/types/guid";
import { ChangeLoginPasswordService } from "@bitwarden/common/vault/abstractions/change-login-password.service";
import { CipherRiskService } from "@bitwarden/common/vault/abstractions/cipher-risk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { VaultSettingsService } from "@bitwarden/common/vault/abstractions/vault-settings/vault-settings.service";
import { CipherView as CipherViewModel } from "@bitwarden/common/vault/models/view/cipher.view";
import { TaskService } from "@bitwarden/common/vault/tasks";
import { Callout, Typography } from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import {
  cardIsExpired,
  CipherViewDeps,
  folder$,
  hadPendingChangePasswordTask$,
  hasAutofill,
  hasBankAccount,
  hasCard,
  hasDriversLicense,
  hasLogin,
  hasPassport,
  hasSshKey,
  organization$,
  passwordIsAtRisk$,
  resolvedCollections$,
  showChangePasswordLink as computeShowChangePasswordLink,
} from "./cipher-view-data";
import {
  AdditionalOptionsView,
  AttachmentsView,
  AutofillOptionsView,
  BankAccountViewSection,
  CardDetailsView,
  CustomFieldsView,
  DriversLicenseViewSection,
  IdentitySectionsView,
  ItemDetails,
  ItemHistoryView,
  LoginCredentialsView,
  PassportViewSection,
  SshKeyViewSection,
} from "./cipher-view-sections";

export type CipherViewProps = {
  cipher: CipherViewModel;
  /** Required to fetch attachments for a cipher viewed through emergency access. */
  emergencyAccessId?: EmergencyAccessId;
  /** Used instead of the cipher's `collectionIds` lookup when non-empty. */
  collections?: CollectionView[];
  isAdminConsole?: boolean;
  /** Premium fallback for anonymous contexts without a user id. */
  hasAnonymousPremium?: boolean;
  hideChangePasswordLink?: boolean;
  hideItemHistory?: boolean;
  /**
   * `CIPHER_VIEW_BANNER`: a host banner above the details, given the cipher. The web provides no
   * banner today, so React hosts pass one explicitly when needed.
   */
  renderBanner?: (cipher: CipherViewModel) => ReactNode;
  /** The `[slot=button]` content, shown inside the item details card. */
  children?: ReactNode;
};

/** Everything `CipherViewComponent` derives from services, as React state. */
export function useCipherViewState({
  cipher,
  collections,
  hasAnonymousPremium = false,
  hideChangePasswordLink = false,
}: Pick<
  CipherViewProps,
  "cipher" | "collections" | "hasAnonymousPremium" | "hideChangePasswordLink"
>) {
  const accountService = useService(AccountService);
  const logService = useService(LogService);
  const changeLoginPasswordService = useService(ChangeLoginPasswordService);
  const vaultSettingsService = useService(VaultSettingsService);
  const deps: CipherViewDeps = {
    organizationService: useService(OrganizationService),
    collectionService: useService(CollectionService),
    folderService: useService(FolderService),
    cipherService: useService(CipherService),
    taskService: useService(TaskService),
    billingAccountService: useService(BillingAccountProfileStateService),
    cipherRiskService: useService(CipherRiskService),
    logService,
  };

  const userId$ = useMemo(() => getOptionalUserId(accountService.activeAccount$), [accountService]);
  const activeUserId = useObservable(userId$, null);

  const { organizationService, collectionService, folderService, cipherService, taskService } =
    deps;
  const { billingAccountService, cipherRiskService } = deps;
  const streams = useMemo(() => {
    const d = {
      organizationService,
      collectionService,
      folderService,
      cipherService,
      taskService,
      billingAccountService,
      cipherRiskService,
      logService,
    };
    return {
      collections$: resolvedCollections$(d, userId$, cipher, collections),
      organization$: organization$(d, userId$, cipher),
      folder$: folder$(d, userId$, cipher),
      pendingTask$: hadPendingChangePasswordTask$(d, userId$, cipher),
      atRisk$: passwordIsAtRisk$(d, userId$, cipher, hasAnonymousPremium),
    };
  }, [
    organizationService,
    collectionService,
    folderService,
    cipherService,
    taskService,
    billingAccountService,
    cipherRiskService,
    logService,
    userId$,
    cipher,
    collections,
    hasAnonymousPremium,
  ]);

  const resolvedCollections = useObservable(streams.collections$, undefined);
  const organization = useObservable(streams.organization$, undefined);
  const folder = useObservable(streams.folder$, undefined);
  const hadPendingChangePasswordTask = useObservable(streams.pendingTask$, false);
  const passwordIsAtRisk = useObservable(streams.atRisk$, false);
  const showAtRiskPasswordNotifications = useObservable(
    vaultSettingsService.showAtRiskPasswordNotifications$ ?? of(undefined),
    undefined,
  );

  const showChangePasswordLink = computeShowChangePasswordLink({
    hideChangePasswordLink,
    hasLoginUri: cipher?.login?.hasUris,
    hadPendingChangePasswordTask,
    passwordIsAtRisk,
    showAtRiskPasswordNotifications,
  });

  // `changePasswordUrl` resource: loaded only while the link shows.
  const [changePasswordLink, setChangePasswordLink] = useState<{
    cipher: CipherViewModel;
    url: string | undefined;
  } | null>(null);
  useEffect(() => {
    if (!showChangePasswordLink) {
      return;
    }
    let current = true;
    changeLoginPasswordService
      .getChangePasswordUrl(cipher)
      .then((url) => current && setChangePasswordLink({ cipher, url: url ?? undefined }))
      .catch((e: unknown) => {
        logService.error((e as Error)?.message);
        if (current) {
          setChangePasswordLink({ cipher, url: undefined });
        }
      });
    return () => {
      current = false;
    };
  }, [showChangePasswordLink, cipher, changeLoginPasswordService, logService]);

  return {
    activeUserId: activeUserId ?? null,
    resolvedCollections,
    organization,
    folder,
    hadPendingChangePasswordTask,
    passwordIsAtRisk,
    showChangePasswordLink,
    changePasswordLink:
      showChangePasswordLink && changePasswordLink?.cipher === cipher
        ? changePasswordLink.url
        : undefined,
  };
}

/** React port of `app-cipher-view`. */
export function CipherView(props: CipherViewProps) {
  const {
    cipher,
    emergencyAccessId,
    isAdminConsole = false,
    hasAnonymousPremium = false,
    hideItemHistory = false,
    renderBanner,
    children,
  } = props;
  const { t } = useI18n();
  const platformUtils = useService(PlatformUtilsService);
  const changeLoginPasswordService = useService(ChangeLoginPasswordService);
  const state = useCipherViewState(props);

  if (!cipher) {
    return null;
  }

  const launchChangePassword = async () => {
    const url = await changeLoginPasswordService.getChangePasswordUrl(cipher);
    if (url == null) {
      return;
    }
    platformUtils.launchUri(url);
  };

  return (
    <>
      {renderBanner?.(cipher)}
      {cardIsExpired(cipher) && (
        <Callout type="info" title={t("cardExpiredTitle")}>
          {t("cardExpiredMessage")}
        </Callout>
      )}
      {cipher.isDeleted && !cipher.edit && (
        <Typography as="p" variant="helper" className="tw-text-muted">
          {t("noEditPermissions")}
        </Typography>
      )}
      <ItemDetails
        cipher={cipher}
        organization={state.organization}
        collections={state.resolvedCollections}
        folder={state.folder}
        hideOwner={isAdminConsole}
      >
        {children}
      </ItemDetails>
      {hasLogin(cipher) && (
        <LoginCredentialsView
          cipher={cipher}
          activeUserId={state.activeUserId}
          showChangePasswordLink={state.showChangePasswordLink}
          changePasswordLink={state.changePasswordLink}
          onChangePassword={() => void launchChangePassword()}
          hasAnonymousPremium={hasAnonymousPremium}
        />
      )}
      {hasAutofill(cipher) && (
        <AutofillOptionsView loginUris={cipher.login.uris} cipherId={cipher.id} />
      )}
      {hasCard(cipher) && <CardDetailsView cipher={cipher} />}
      {cipher.identity && <IdentitySectionsView cipher={cipher} />}
      {hasSshKey(cipher) && <SshKeyViewSection sshKey={cipher.sshKey} />}
      {hasBankAccount(cipher) && <BankAccountViewSection cipher={cipher} />}
      {hasDriversLicense(cipher) && <DriversLicenseViewSection cipher={cipher} />}
      {hasPassport(cipher) && <PassportViewSection cipher={cipher} />}
      {cipher.notes && <AdditionalOptionsView notes={cipher.notes} />}
      {cipher.hasFields && <CustomFieldsView cipher={cipher} />}
      {cipher.hasAttachments && (
        <AttachmentsView
          cipher={cipher}
          emergencyAccessId={emergencyAccessId}
          admin={isAdminConsole}
        />
      )}
      {!hideItemHistory && <ItemHistoryView cipher={cipher} />}
    </>
  );
}
