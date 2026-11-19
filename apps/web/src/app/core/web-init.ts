import { firstValueFrom } from "rxjs";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { AutomationDriver } from "@bitwarden/automation-driver";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { EventUploadService as EventUploadServiceAbstraction } from "@bitwarden/common/dirt/event-logs";
import { EventUploadService } from "@bitwarden/common/dirt/event-logs/services/event-upload.service";
import { SharedUnlockPeerService } from "@bitwarden/common/key-management/shared-unlock";
import { DefaultVaultTimeoutService } from "@bitwarden/common/key-management/vault-timeout";
import { I18nService as I18nServiceAbstraction } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SdkLoadService } from "@bitwarden/common/platform/abstractions/sdk/sdk-load.service";
import { IpcService } from "@bitwarden/common/platform/ipc";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { ContainerService } from "@bitwarden/common/platform/services/container.service";
import { MigrationRunner } from "@bitwarden/common/platform/services/migration-runner";
import { UserId } from "@bitwarden/common/types/guid";
import { TaskService } from "@bitwarden/common/vault/tasks";
import { KeyService as KeyServiceAbstraction } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { UnlockService } from "@bitwarden/unlock";

import { VersionService } from "../platform/version.service";

/** Everything the web start-up sequence touches. Plain objects, so Angular and React share it. */
export interface WebInitServices {
  win: Window;
  document: Document;
  serverNotificationsService: ServerNotificationsService;
  vaultTimeoutService: DefaultVaultTimeoutService;
  i18nService: I18nServiceAbstraction;
  eventUploadService: EventUploadServiceAbstraction;
  twoFactorService: TwoFactorService;
  keyService: KeyServiceAbstraction;
  themingService: AbstractThemingService;
  encryptService: EncryptService;
  unlockService: UnlockService;
  accountService: AccountService;
  tokenService: TokenService;
  versionService: VersionService;
  ipcService: IpcService;
  sdkLoadService: SdkLoadService;
  taskService: TaskService;
  migrationRunner: MigrationRunner;
  sharedUnlockPeerService: SharedUnlockPeerService;
  legacyCompatKeyService: LegacyCompatKeyService;
  organizationInviteService: OrganizationInviteService;
  logService: LogService;
  automationDriver: AutomationDriver;
}

/**
 * The web start-up steps, in order. `InitService` (Angular `APP_INITIALIZER`) and the React
 * `bootstrap()` both run this one function, so the two builds cannot drift apart.
 */
export async function runWebInit(s: WebInitServices): Promise<void> {
  await s.sdkLoadService.loadAndInit();
  await s.migrationRunner.run();

  const accounts = await firstValueFrom(s.accountService.accounts$);
  await s.tokenService.cleanupTokenStorage(Object.keys(accounts) as UserId[]);

  const activeAccount = await firstValueFrom(s.accountService.activeAccount$);
  if (activeAccount) {
    // If there is an active account, we must await the process of setting the user key in memory
    // if the auto user key is set to avoid race conditions of any code trying to access the user key from mem.
    // A failure here leaves the account locked rather than failing app initialization.
    try {
      await s.unlockService.unlockWithAutoUnlockKey(activeAccount.id);
    } catch (e) {
      s.logService.error("[InitService] Failed to auto-unlock user on startup", e);
    }
  }

  s.serverNotificationsService.startListening();
  await s.vaultTimeoutService.init(true);
  await s.i18nService.init();
  (s.eventUploadService as EventUploadService).init(true);
  s.twoFactorService.init();
  const htmlEl = s.win.document.documentElement;
  htmlEl.classList.add("locale_" + s.i18nService.translationLocale);
  s.themingService.applyThemeChangesTo(s.document);
  s.versionService.applyVersionToWindow();
  await s.ipcService.init();
  await s.sharedUnlockPeerService.start();
  s.taskService.listenForTaskNotifications();

  // Opportunistic sweep of any sealed open-org-invite secrets whose TTL has expired
  // (defense-in-depth for abandoned registration-crossing flows). Runs unconditionally
  // once per boot so seeded entries still get cleaned up
  // The sweep is a cheap no-op when the state is empty. Wrapped so a
  // sweep failure does not block app startup.
  try {
    await s.organizationInviteService.clearExpiredSealedOpenOrgInviteSecrets();
  } catch {
    // Non-fatal: entries linger until the next boot's sweep.
  }

  const containerService = new ContainerService(
    s.keyService,
    s.encryptService,
    s.legacyCompatKeyService,
  );
  containerService.attachToGlobal(s.win);
  s.automationDriver.attachToGlobal(s.win);
}
