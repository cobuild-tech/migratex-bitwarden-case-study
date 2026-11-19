import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { firstValueFrom, switchMap } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateProvider } from "@bitwarden/common/platform/state";
import { VaultMessages } from "@bitwarden/common/vault/enums/vault-messages.enum";
import { CipherViewLike } from "@bitwarden/common/vault/utils/cipher-view-like-utils";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { VaultOnboardingService as VaultOnboardingServiceAbstraction } from "../vault-onboarding/services/abstraction/vault-onboarding.service";
import {
  VaultOnboardingService,
  VaultOnboardingTasks,
} from "../vault-onboarding/services/vault-onboarding.service";

import { Onboarding, OnboardingTask } from "./onboarding";
import {
  ALL_TASKS_DONE,
  extensionUrlFor,
  hasPendingTasks,
  isNewAccount,
} from "./vault-onboarding-data";

export type VaultOnboardingProps = {
  /** `[ciphers]`; `undefined` while loading. */
  ciphers?: readonly CipherViewLike[];
  /**
   * Tests inject a stub. Angular provides the service on the component (not root), so the page
   * leaves it unset and the port builds its own from `StateProvider`.
   */
  service?: VaultOnboardingServiceAbstraction;
};

/** React port of `VaultOnboardingComponent` (`app-vault-onboarding`). */
export function VaultOnboarding({ ciphers, service }: VaultOnboardingProps) {
  const { t } = useI18n();
  const platformUtils = useService(PlatformUtilsService);
  const apiService = useService(ApiService);
  const accountService = useService(AccountService);
  const stateProvider = useService(StateProvider);
  const onboardingService = useMemo(
    () => service ?? new VaultOnboardingService(stateProvider),
    [service, stateProvider],
  );

  const tasks$ = useMemo(
    () =>
      accountService.activeAccount$.pipe(
        getUserId,
        switchMap((id) => onboardingService.vaultOnboardingState$(id)),
      ),
    [accountService, onboardingService],
  );
  const tasks = useObservable<VaultOnboardingTasks | null>(tasks$, null);

  const [show, setShow] = useState(false);
  const [newAccount, setNewAccount] = useState(false);
  const [initialized, setInitialized] = useState(false);
  // Event handlers read the latest value, as Angular's `showOnboarding()` signal does.
  const showRef = useRef(false);
  const ciphersRef = useRef(ciphers);
  ciphersRef.current = ciphers;

  const saveCompletedTasks = useCallback(
    async (next: VaultOnboardingTasks) => {
      const pending = hasPendingTasks(next);
      showRef.current = pending;
      setShow(pending);
      const userId = await firstValueFrom(accountService.activeAccount$.pipe(getUserId));
      await onboardingService.setVaultOnboardingTasks(userId, next);
    },
    [accountService, onboardingService],
  );

  // ngOnInit: setOnboardingTasks → checkCreationDate, then the extension check.
  useEffect(() => {
    let cancelled = false;
    let removeListener: (() => void) | undefined;

    const onMessage = async (event: MessageEvent) => {
      if (event.data?.command !== VaultMessages.HasBwInstalled || !showRef.current) {
        return;
      }
      const current = await firstValueFrom(tasks$);
      if (current == null || cancelled) {
        return;
      }
      await saveCompletedTasks({
        createAccount: current.createAccount,
        importData: current.importData,
        installExtension: true,
      });
    };

    void (async () => {
      const current = await firstValueFrom(tasks$);
      if (cancelled) {
        return;
      }
      if (current == null) {
        await saveCompletedTasks({
          createAccount: true,
          importData: (ciphersRef.current?.length ?? 0) > 0,
          installExtension: false,
        });
      } else {
        showRef.current = hasPendingTasks(current);
        setShow(showRef.current);
      }

      if (showRef.current) {
        const profile = await apiService.getProfile();
        if (cancelled) {
          return;
        }
        const fresh = isNewAccount(profile.creationDate);
        setNewAccount(fresh);
        if (!fresh) {
          await saveCompletedTasks(ALL_TASKS_DONE);
        }
      }

      if (cancelled) {
        return;
      }
      setInitialized(true);
      if (showRef.current) {
        const listener = (event: MessageEvent): void => void onMessage(event);
        window.addEventListener("message", listener);
        removeListener = () => window.removeEventListener("message", listener);
        window.postMessage({ command: VaultMessages.checkBwInstalled });
      }
    })();

    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, [tasks$, apiService, saveCompletedTasks]);

  // The `ciphers` effect: keep `importData` in sync while the checklist shows.
  useEffect(() => {
    if (!initialized || !show || ciphers === undefined) {
      return;
    }
    void (async () => {
      const current = await firstValueFrom(tasks$);
      if (current == null) {
        return;
      }
      await saveCompletedTasks({
        createAccount: true,
        importData: ciphers.length > 0,
        installExtension: current.installExtension,
      });
    })();
  }, [initialized, show, ciphers, tasks$, saveCompletedTasks]);

  if (!newAccount || !show || tasks == null) {
    return null;
  }

  return (
    <div className="tw-mb-6">
      <Onboarding
        title={t("getStartedWithYourVault")}
        subtitle={t("onboardingChecklistSubtitle")}
        startIcon="bwi-bitwarden-shield"
        completed={[tasks.createAccount, tasks.importData, tasks.installExtension]}
        onDismiss={() => void saveCompletedTasks(ALL_TASKS_DONE)}
      >
        <OnboardingTask
          title={t("onboardingCreateYourAccountTitle")}
          completed={tasks.createAccount}
          disabled
        />
        <OnboardingTask
          title={t("onboardingImportYourPasswordsTitle")}
          subtitle={t("onboardingImportDataSubtitle")}
          ctaText={t("onboardingImportCta")}
          ctaIcon="bwi-download"
          href="#/tools/import"
          completed={tasks.importData}
        />
        <OnboardingTask
          title={t("onboardingInstallTheBrowserExtensionTitle")}
          subtitle={t("onboardingInstallExtensionSubtitle")}
          ctaText={t("onboardingInstallExtensionCta")}
          ctaIcon="bwi-puzzle"
          onCtaClick={() => window.open(extensionUrlFor(platformUtils), "_blank")}
          completed={tasks.installExtension}
        />
      </Onboarding>
    </div>
  );
}
