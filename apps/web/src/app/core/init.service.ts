import { Inject, Injectable, DOCUMENT } from "@angular/core";

import { AbstractThemingService } from "@bitwarden/angular/platform/services/theming/theming.service.abstraction";
import { WINDOW } from "@bitwarden/angular/services/injection-tokens";
import { AutomationDriver } from "@bitwarden/automation-driver";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { OrganizationInviteService } from "@bitwarden/common/auth/organization-invite";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { EventUploadService as EventUploadServiceAbstraction } from "@bitwarden/common/dirt/event-logs";
import { SharedUnlockPeerService } from "@bitwarden/common/key-management/shared-unlock";
import { DefaultVaultTimeoutService } from "@bitwarden/common/key-management/vault-timeout";
import { I18nService as I18nServiceAbstraction } from "@bitwarden/common/platform/abstractions/i18n.service";
import { SdkLoadService } from "@bitwarden/common/platform/abstractions/sdk/sdk-load.service";
import { IpcService } from "@bitwarden/common/platform/ipc";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { MigrationRunner } from "@bitwarden/common/platform/services/migration-runner";
import { TaskService } from "@bitwarden/common/vault/tasks";
import { KeyService as KeyServiceAbstraction } from "@bitwarden/key-management";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import { UnlockService } from "@bitwarden/unlock";

import { VersionService } from "../platform/version.service";

import { runWebInit } from "./web-init";

@Injectable()
export class InitService {
  constructor(
    @Inject(WINDOW) private win: Window,
    private serverNotificationsService: ServerNotificationsService,
    private vaultTimeoutService: DefaultVaultTimeoutService,
    private i18nService: I18nServiceAbstraction,
    private eventUploadService: EventUploadServiceAbstraction,
    private twoFactorService: TwoFactorService,
    private keyService: KeyServiceAbstraction,
    private themingService: AbstractThemingService,
    private encryptService: EncryptService,
    private unlockService: UnlockService,
    private accountService: AccountService,
    private tokenService: TokenService,
    private versionService: VersionService,
    private ipcService: IpcService,
    private sdkLoadService: SdkLoadService,
    private taskService: TaskService,
    private readonly migrationRunner: MigrationRunner,
    @Inject(DOCUMENT) private document: Document,
    private sharedUnlockPeerService: SharedUnlockPeerService,
    private legacyCompatKeyService: LegacyCompatKeyService,
    private organizationInviteService: OrganizationInviteService,
    private logService: LogService,
    private automationDriver: AutomationDriver,
  ) {}

  init() {
    return () =>
      runWebInit({
        win: this.win,
        document: this.document,
        serverNotificationsService: this.serverNotificationsService,
        vaultTimeoutService: this.vaultTimeoutService,
        i18nService: this.i18nService,
        eventUploadService: this.eventUploadService,
        twoFactorService: this.twoFactorService,
        keyService: this.keyService,
        themingService: this.themingService,
        encryptService: this.encryptService,
        unlockService: this.unlockService,
        accountService: this.accountService,
        tokenService: this.tokenService,
        versionService: this.versionService,
        ipcService: this.ipcService,
        sdkLoadService: this.sdkLoadService,
        taskService: this.taskService,
        migrationRunner: this.migrationRunner,
        sharedUnlockPeerService: this.sharedUnlockPeerService,
        legacyCompatKeyService: this.legacyCompatKeyService,
        organizationInviteService: this.organizationInviteService,
        logService: this.logService,
        automationDriver: this.automationDriver,
      });
  }
}
