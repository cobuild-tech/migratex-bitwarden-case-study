import { NgModule } from "@angular/core";

import { ReactDialogBridge } from "@bitwarden/angular/react-bridge";
import { DialogService } from "@bitwarden/components";
import { safeProvider } from "@bitwarden/ui-common";
import { UserCryptoDialogService } from "@bitwarden/user-crypto-management";

import { DefaultUserCryptoDialogService } from "./trust/default-user-crypto-dialog.service";

/**
 * Angular module that wires the Angular-dialog implementations of the
 * user-crypto-management abstractions. Import this module in an app's root
 * services module to get the dialog-based trust verification flow.
 */
@NgModule({
  imports: [],
  providers: [
    safeProvider({
      provide: UserCryptoDialogService,
      useFactory: (dialogService: DialogService, reactDialogBridge: ReactDialogBridge) =>
        new DefaultUserCryptoDialogService(dialogService, reactDialogBridge),
      deps: [DialogService, ReactDialogBridge],
    }),
  ],
  exports: [],
})
export class KeyManagementUiModule {}
