import { firstValueFrom } from "rxjs";

import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationCommands } from "@bitwarden/react-core";
import { LockService, LockSource } from "@bitwarden/unlock";

/** What `AppComponent`'s broadcaster switch reads from a message; every field is optional. */
export interface AppMessage {
  command: string;
  redirect?: boolean;
  successfully?: boolean;
  organizationId?: string;
  enabled?: boolean;
  limitCollectionCreation?: boolean;
  limitCollectionDeletion?: boolean;
  // `showToast` carries the deprecated `PlatformUtilsService` toast shape.
  [key: string]: unknown;
}

export interface AppMessageDeps {
  navigate: (commands: NavigationCommands) => Promise<boolean>;
  logOut: (redirect?: boolean) => Promise<void>;
  accountService: AccountService;
  lockService: LockService;
  configService: ConfigService;
  dialogService: DialogService;
  platformUtilsService: PlatformUtilsService;
  toastService: ToastService;
  organizationService: InternalOrganizationServiceAbstraction;
}

/**
 * The broadcaster message switch from `AppComponent`, case for case. Deprecated there ("do not use
 * the AppComponent to send events between services"), kept here because senders still exist.
 */
export async function handleAppMessage(message: AppMessage, deps: AppMessageDeps): Promise<void> {
  switch (message.command) {
    case "authBlocked":
      // Fire and forget, as the Angular `router.navigate` call was.
      void deps.navigate(["/"]);
      break;
    case "logout":
      // `message.logoutReason` isn't consumed: the process reload clears any toast.
      await deps.logOut(message.redirect);
      break;
    case "lockVault": {
      const userId = await firstValueFrom(deps.accountService.activeAccount$.pipe(getUserId));
      await deps.lockService.lock(userId, LockSource.Manual);
      break;
    }
    case "lockedUrl":
    case "syncStarted":
      break;
    case "syncCompleted":
      if (message.successfully) {
        await deps.configService.ensureConfigFetched();
      }
      break;
    case "upgradeOrganization": {
      const upgradeConfirmed = await deps.dialogService.openSimpleDialog({
        title: { key: "upgradeOrganization" },
        content: { key: "upgradeOrganizationDesc" },
        acceptButtonText: { key: "upgradeOrganization" },
        type: "info",
      });
      if (upgradeConfirmed) {
        void deps.navigate(["organizations", message.organizationId!, "billing", "subscription"]);
      }
      break;
    }
    case "emailVerificationRequired": {
      const emailVerificationConfirmed = await deps.dialogService.openSimpleDialog({
        title: { key: "emailVerificationRequired" },
        content: { key: "emailVerificationRequiredDesc" },
        acceptButtonText: { key: "learnMore" },
        type: "info",
      });
      if (emailVerificationConfirmed) {
        deps.platformUtilsService.launchUri("https://bitwarden.com/help/create-bitwarden-account/");
      }
      break;
    }
    case "showToast":
      deps.toastService._showToast(message as unknown as Parameters<ToastService["_showToast"]>[0]);
      break;
    case "convertAccountToKeyConnector":
      void deps.navigate(["/remove-password"]);
      break;
    case "syncOrganizationStatusChanged": {
      const { organizationId, enabled } = message;
      await upsertOrganization(deps, organizationId!, (org) => ({ ...org, enabled: enabled! }));
      break;
    }
    case "syncOrganizationCollectionSettingChanged": {
      const { organizationId, limitCollectionCreation, limitCollectionDeletion } = message;
      await upsertOrganization(deps, organizationId!, (org) => ({
        ...org,
        limitCollectionCreation: limitCollectionCreation!,
        limitCollectionDeletion: limitCollectionDeletion!,
      }));
      break;
    }
    default:
      break;
  }
}

/** Looks the organization up for the active user; does nothing when it is not there. */
async function upsertOrganization(
  deps: AppMessageDeps,
  organizationId: string,
  update: <T extends object>(organization: T) => T,
): Promise<void> {
  const userId = await firstValueFrom(getUserId(deps.accountService.activeAccount$));
  const organizations = await firstValueFrom(deps.organizationService.organizations$(userId));
  const organization = organizations.find((org) => org.id === organizationId);
  if (organization) {
    await deps.organizationService.upsert(update(organization), userId);
  }
}
