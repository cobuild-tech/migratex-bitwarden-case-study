import { OrganizationUserApiService } from "@bitwarden/admin-console/common";
import { LogoutService } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization-api.service.abstraction";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { WebAuthnLoginPrfKeyServiceAbstraction } from "@bitwarden/common/auth/abstractions/webauthn/webauthn-login-prf-key.service.abstraction";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { RotateableKeySetService } from "@bitwarden/common/key-management/keys/services/abstractions/rotateable-key-set.service";
import { MasterPasswordServiceAbstraction } from "@bitwarden/common/key-management/master-password/abstractions/master-password.service.abstraction";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SdkService } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { SendService } from "@bitwarden/common/tools/send/services/send.service.abstraction";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService as AngularDialogService } from "@bitwarden/components/dialog/dialog.contract";
import { ToastService as AngularToastService } from "@bitwarden/components/toast/toast.service";
import { KdfConfigService, KeyService } from "@bitwarden/key-management";
import { DefaultUserCryptoDialogService } from "@bitwarden/key-management-ui/trust/default-user-crypto-dialog.service";
import {
  CryptoFunctionService,
  EncryptService,
  LegacyCompatKeyService,
} from "@bitwarden/legacy-crypto";
import { FlightRecorderLogRecorderService } from "@bitwarden/logging-angular/flight-recorder-log-recorder.service";
import { FlightRecorderService } from "@bitwarden/logging-angular/flight-recorder.service";
import {
  defaultDialogService,
  DialogService,
  ReactToastService,
  ToastService,
} from "@bitwarden/react-components";
import { ContainerProviderInput } from "@bitwarden/react-core";
import {
  UserCryptoDialogService,
  UserKeyRotationServiceAbstraction,
} from "@bitwarden/user-crypto-management";

import { OrganizationUserResetPasswordService } from "../../app/admin-console/organizations/members/services/organization-user-reset-password/organization-user-reset-password.service";
import { WebAuthnLoginAdminApiService } from "../../app/auth/core/services/webauthn-login/webauthn-login-admin-api.service";
import { WebauthnLoginAdminService } from "../../app/auth/core/services/webauthn-login/webauthn-login-admin.service";
import { EmergencyAccessApiService } from "../../app/auth/emergency-access/services/emergency-access-api.service";
import { EmergencyAccessService } from "../../app/auth/emergency-access/services/emergency-access.service";
import { UserKeyRotationApiService } from "../../app/key-management/key-rotation/user-key-rotation-api.service";
import { UserKeyRotationService } from "../../app/key-management/key-rotation/user-key-rotation.service";
import { VersionService } from "../../app/platform/version.service";

const toastService = new ReactToastService();

/**
 * React-shell providers that used to come from the headless Angular root injector. Keeping them
 * in one explicit list makes every constructor edge visible to the framework-free container.
 * The two CL aliases are temporary compatibility tokens for framework-neutral services whose
 * constructors still name the legacy CL abstractions; package g removes those web Angular files.
 */
export const reactContainerProviders: readonly ContainerProviderInput[] = [
  { provide: DialogService, useValue: defaultDialogService },
  { provide: ToastService, useValue: toastService },
  { provide: AngularDialogService, useExisting: DialogService },
  { provide: AngularToastService, useExisting: ToastService },
  { provide: FlightRecorderService, useClass: FlightRecorderService, deps: [] },
  {
    provide: FlightRecorderLogRecorderService,
    useClass: FlightRecorderLogRecorderService,
    deps: [],
  },
  {
    provide: UserCryptoDialogService,
    useClass: DefaultUserCryptoDialogService,
    deps: [AngularDialogService],
  },
  { provide: VersionService, useClass: VersionService, deps: [PlatformUtilsService, SdkService] },
  {
    provide: UserKeyRotationApiService,
    useClass: UserKeyRotationApiService,
    deps: [ApiService],
  },
  { provide: EmergencyAccessApiService, useClass: EmergencyAccessApiService, deps: [ApiService] },
  {
    provide: EmergencyAccessService,
    useClass: EmergencyAccessService,
    deps: [
      EmergencyAccessApiService,
      ApiService,
      KeyService,
      LegacyCompatKeyService,
      EncryptService,
      CipherService,
      LogService,
      MasterPasswordServiceAbstraction,
      SdkService,
      AccountService,
      ConfigService,
    ],
  },
  {
    provide: OrganizationUserResetPasswordService,
    useClass: OrganizationUserResetPasswordService,
    deps: [
      KeyService,
      EncryptService,
      OrganizationService,
      OrganizationUserApiService,
      OrganizationApiServiceAbstraction,
      I18nService,
      AccountService,
      MasterPasswordServiceAbstraction,
    ],
  },
  {
    provide: WebAuthnLoginAdminApiService,
    useClass: WebAuthnLoginAdminApiService,
    deps: [ApiService],
  },
  {
    provide: WebauthnLoginAdminService,
    useFactory: (
      apiService: WebAuthnLoginAdminApiService,
      userVerificationService: UserVerificationService,
      rotateableKeySetService: RotateableKeySetService,
      webAuthnLoginPrfKeyService: WebAuthnLoginPrfKeyServiceAbstraction,
      keyService: KeyService,
      logService: LogService,
    ) =>
      new WebauthnLoginAdminService(
        apiService,
        userVerificationService,
        rotateableKeySetService,
        webAuthnLoginPrfKeyService,
        keyService,
        undefined,
        logService,
      ),
    deps: [
      WebAuthnLoginAdminApiService,
      UserVerificationService,
      RotateableKeySetService,
      WebAuthnLoginPrfKeyServiceAbstraction,
      KeyService,
      LogService,
    ],
  },
  {
    provide: UserKeyRotationService,
    useClass: UserKeyRotationService,
    deps: [
      UserKeyRotationApiService,
      CipherService,
      FolderService,
      SendService,
      EmergencyAccessService,
      OrganizationUserResetPasswordService,
      DeviceTrustServiceAbstraction,
      KeyService,
      LegacyCompatKeyService,
      EncryptService,
      SyncService,
      WebauthnLoginAdminService,
      LogService,
      LogoutService,
      AngularToastService,
      I18nService,
      AngularDialogService,
      ConfigService,
      CryptoFunctionService,
      KdfConfigService,
      MasterPasswordServiceAbstraction,
      UserKeyRotationServiceAbstraction,
    ],
  },
];
