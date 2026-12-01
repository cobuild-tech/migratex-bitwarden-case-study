import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { EncryptedMigrator } from "@bitwarden/common/key-management/encrypted-migrator/encrypted-migrator.abstraction";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { AppRouter } from "@bitwarden/common/platform/navigation";
import { SyncService } from "@bitwarden/common/platform/sync";
import { DialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ToastService } from "@bitwarden/components/toast/toast.service";
import { StateProvider } from "@bitwarden/state";

import { DefaultEncryptedMigrationsSchedulerService } from "../key-management/encrypted-migration/encrypted-migrations-scheduler.service";
import { EncryptedMigrationsSchedulerService } from "../key-management/encrypted-migration/encrypted-migrations-scheduler.service.abstraction";
import { safeProvider, SafeProvider } from "../platform/utils/safe-provider";

export const encryptedMigrationsSchedulerProvider: SafeProvider = safeProvider({
  provide: EncryptedMigrationsSchedulerService,
  useClass: DefaultEncryptedMigrationsSchedulerService,
  deps: [
    SyncService,
    AccountService,
    StateProvider,
    EncryptedMigrator,
    AuthService,
    LogService,
    DialogService,
    ToastService,
    I18nService,
    AppRouter,
  ],
});
