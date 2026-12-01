import { EncryptedMigrationsSchedulerService } from "@bitwarden/angular/key-management/encrypted-migration/encrypted-migrations-scheduler.service.abstraction";
import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { AutomationDriver } from "@bitwarden/automation-driver";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { EventUploadService } from "@bitwarden/common/dirt/event-logs";
import { SharedUnlockPeerService } from "@bitwarden/common/key-management/shared-unlock";
import { DefaultVaultTimeoutService } from "@bitwarden/common/key-management/vault-timeout";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SdkLoadService } from "@bitwarden/common/platform/abstractions/sdk/sdk-load.service";
import { IpcService } from "@bitwarden/common/platform/ipc";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { MigrationRunner } from "@bitwarden/common/platform/services/migration-runner";
import { TaskService } from "@bitwarden/common/vault/tasks";
import { KeyService } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { ServiceLocator } from "@bitwarden/react-core";
import { UnlockService } from "@bitwarden/unlock";
// eslint-disable-next-line no-restricted-imports
import { runWebInit } from "@bitwarden/web-vault/app/core/web-init";
import { VersionService } from "@bitwarden/web-vault/app/platform/version.service";

/** Tokens `bootstrap()` resolves, exported so a test can prove the container can build them. */
export const BOOTSTRAP_TOKENS = [
  EncryptedMigrationsSchedulerService,
  ServerNotificationsService,
  DefaultVaultTimeoutService,
  I18nService,
  EventUploadService,
  TwoFactorService,
  KeyService,
  AbstractThemingService,
  EncryptService,
  UnlockService,
  AccountService,
  TokenService,
  VersionService,
  IpcService,
  SdkLoadService,
  TaskService,
  MigrationRunner,
  SharedUnlockPeerService,
  LegacyCompatKeyService,
  OrganizationInviteService,
  LogService,
  AutomationDriver,
] as const;

/**
 * Replaces Angular's `APP_INITIALIZER` chain for the React build. It keeps that chain's order:
 * the shared module's initializer (build the encrypted-migrations scheduler, which listens for
 * the right moment on its own), then the web start-up steps (`runWebInit`).
 * Await it before the first render.
 */
export async function bootstrap(services: ServiceLocator): Promise<void> {
  services.get(EncryptedMigrationsSchedulerService);

  await runWebInit({
    win: window,
    document,
    serverNotificationsService: services.get(ServerNotificationsService),
    vaultTimeoutService: services.get(DefaultVaultTimeoutService),
    i18nService: services.get(I18nService),
    eventUploadService: services.get(EventUploadService),
    twoFactorService: services.get(TwoFactorService),
    keyService: services.get(KeyService),
    themingService: services.get(AbstractThemingService),
    encryptService: services.get(EncryptService),
    unlockService: services.get(UnlockService),
    accountService: services.get(AccountService),
    tokenService: services.get(TokenService),
    versionService: services.get(VersionService),
    ipcService: services.get(IpcService),
    sdkLoadService: services.get(SdkLoadService),
    taskService: services.get(TaskService),
    migrationRunner: services.get(MigrationRunner),
    sharedUnlockPeerService: services.get(SharedUnlockPeerService),
    legacyCompatKeyService: services.get(LegacyCompatKeyService),
    organizationInviteService: services.get(OrganizationInviteService),
    logService: services.get(LogService),
    automationDriver: services.get(AutomationDriver),
  });
}
