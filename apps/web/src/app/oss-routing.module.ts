import { importProvidersFrom, inject, NgModule } from "@angular/core";
import { Route, Router, RouterModule, Routes } from "@angular/router";
import { map, switchMap } from "rxjs";

import { organizationPolicyGuard } from "@bitwarden/angular/admin-console/guards";
import { AuthenticationTimeoutComponent } from "@bitwarden/angular/auth/components/authentication-timeout.component";
import { AuthRoute } from "@bitwarden/angular/auth/constants";
import {
  authGuard,
  lockGuard,
  redirectGuard,
  tdeDecryptionRequiredGuard,
  unauthGuardFn,
  activeAuthGuard,
} from "@bitwarden/angular/auth/guards";
import { LoginViaWebAuthnComponent } from "@bitwarden/angular/auth/login-via-webauthn/login-via-webauthn.component";
import { ChangePasswordComponent } from "@bitwarden/angular/auth/password-management/change-password";
import { SetInitialPasswordComponent } from "@bitwarden/angular/auth/password-management/set-initial-password/set-initial-password.component";
import { canAccessFeature } from "@bitwarden/angular/platform/guard/feature-flag.guard";
import { isReactRouteEnabled, reactRoute } from "@bitwarden/angular/react-bridge";
import {
  DevicesIcon,
  RegistrationUserAddIcon,
  ExpiredIcon,
  EmailCodeSentIcon,
  SecurityKeyIcon,
  UserLockIcon,
  VaultIcon,
  SsoKeyIcon,
  LockIcon,
  BrowserExtensionIcon,
  ActiveSendIcon,
  TwoFactorAuthAuthenticatorIcon,
  AccountWarning,
  BusinessWelcome,
  DomainIcon,
} from "@bitwarden/assets/svg";
import {
  PasswordHintComponent,
  RegistrationFinishComponent,
  RegistrationStartComponent,
  RegistrationStartSecondaryComponent,
  RegistrationStartSecondaryComponentData,
  RegistrationLinkExpiredComponent,
  LoginComponent,
  LoginSecondaryContentComponent,
  LoginViaAuthRequestComponent,
  SsoComponent,
  LoginDecryptionOptionsComponent,
  LoginViaAuthRequestCacheService,
  TwoFactorAuthComponent,
  TwoFactorAuthComponentCacheService,
  TwoFactorAuthEmailComponentCacheService,
  TwoFactorAuthGuard,
  NewDeviceVerificationComponent,
} from "@bitwarden/auth/angular";
import { canAccessEmergencyAccess } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { AnonLayoutWrapperComponent, AnonLayoutWrapperData } from "@bitwarden/components";
import {
  DefaultImportMetadataService,
  DefaultImportUpgradeMetadataService,
  ImportMetadataServiceAbstraction,
  ImportUpgradeMetadataServiceAbstraction,
} from "@bitwarden/importer-core";
import {
  canActivateImportType,
  ImportUpgradeProviders,
  ImporterProviders,
  SYSTEM_SERVICE_PROVIDER,
} from "@bitwarden/importer-ui";
import { LockComponent, RemovePasswordComponent } from "@bitwarden/key-management-ui";
import { DefaultSendFormConfigService, SendFormModule } from "@bitwarden/send-ui";
import { safeProvider } from "@bitwarden/ui-common";
import { CipherFormConfigService, DefaultCipherFormConfigService } from "@bitwarden/vault";
import { premiumInterestRedirectGuard } from "@bitwarden/web-vault/app/vault/guards/premium-interest-redirect/premium-interest-redirect.guard";

import {
  AcceptEmergencyPage,
  AcceptFamilySponsorshipPage,
  AcceptOrgDirectInvitePage,
  AcceptOrgOpenInvitePage,
} from "../react/auth/accept-invites";
import { AuthenticationTimeoutPage } from "../react/auth/authentication-timeout";
import { ChangePasswordPage } from "../react/auth/change-password";
import { ConfirmKeyConnectorDomainPage } from "../react/auth/confirm-key-connector-domain";
import { LockPage } from "../react/auth/lock";
import { LoginPage, LoginSecondaryPage } from "../react/auth/login";
import { LoginDecryptionOptionsPage } from "../react/auth/login-decryption-options";
import {
  AdminApprovalRequestedPage,
  LoginWithDevicePage,
} from "../react/auth/login-via-auth-request";
import { LoginWithPasskeyPage } from "../react/auth/login-with-passkey";
import { NewDeviceVerificationPage } from "../react/auth/new-device-verification";
import { RecoverTwoFactorPage } from "../react/auth/recover-two-factor";
import { RegistrationFinishPage } from "../react/auth/registration-finish";
import {
  InviteLinkInvalidPage,
  PasswordHintPage,
  RecoverDeletePage,
  SignupLinkExpiredPage,
  VerifyEmailTokenPage,
  VerifyRecoverDeleteOrgPage,
  VerifyRecoverDeletePage,
} from "../react/auth/registration-info-pages";
import {
  RegistrationStartPage,
  RegistrationStartSecondaryPage,
} from "../react/auth/registration-start";
import { RemovePasswordPage } from "../react/auth/remove-password";
import { SetInitialPasswordPage } from "../react/auth/set-initial-password";
import { SsoPage } from "../react/auth/sso";
import { SsoLoginFailedPage } from "../react/auth/sso-login-failed";
import { TwoFactorAuthPage } from "../react/auth/two-factor-auth";
import { CompleteTrialInitiationPage } from "../react/billing/complete-trial-initiation";
import { AddPlanPage, CreateOrganizationPage } from "../react/billing/create-organization";
import { BridgeCheckPage } from "../react/bridge-check-page";
import {
  ImportControlsPage,
  ImportSourcePage,
  LegacyImportPage,
} from "../react/importer/import-pages";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { BreachReportPage } from "../react/reports/breach-report";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { PasskeyReportPage } from "../react/reports/passkey-report";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report routes.
import {
  ExposedPasswordsReportPage,
  InactiveTwoFactorReportPage,
  ReusedPasswordsReportPage,
  UnsecuredWebsitesReportPage,
  WeakPasswordsReportPage,
} from "../react/reports/personal-cipher-reports";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route providers.
import { personalReportProviders } from "../react/reports/report-providers";
// eslint-disable-next-line no-restricted-imports -- Unit 15 React report route.
import { PersonalReportsHomePage } from "../react/reports/reports-home";
import { AccountPage } from "../react/settings/account";
import { DataRecoveryPage } from "../react/settings/data-recovery";
import { EmergencyAccessPage, EmergencyAccessViewPage } from "../react/settings/emergency-access";
import { SponsoredFamiliesPage } from "../react/settings/sponsored-families";
import {
  AppearancePage,
  BrowserExtensionPromptInstallPage,
  BrowserExtensionPromptPage,
  DomainRulesPage,
  PremiumCheckoutSuccessPage,
  SetupExtensionPage,
  SmLandingPage,
} from "../react/static-pages/static-pages";
import { ExportPage } from "../react/tools/export-page";
import { SendAccessExplainerPage, SendAccessPage } from "../react/tools/send-access";
import { GeneratorPage, SendsPage } from "../react/tools/tools-pages";
import { flagEnabled, Flags } from "../utils/flags";

import { VerifyRecoverDeleteOrgComponent } from "./admin-console/organizations/manage/verify-recover-delete-org.component";
import { AcceptFamilySponsorshipComponent } from "./admin-console/organizations/sponsorships/accept-family-sponsorship.component";
import { FamiliesForEnterpriseSetupComponent } from "./admin-console/organizations/sponsorships/families-for-enterprise-setup.component";
import { sponsoredFamiliesTitleResolver } from "./admin-console/organizations/sponsorships/sponsored-families-title.resolver";
import { addPlanRedirectGuard } from "./admin-console/settings/add-plan-redirect.guard";
import { CreateOrganizationComponent } from "./admin-console/settings/create-organization.component";
import { AuthWebRoute, AuthWebRouteSegment } from "./auth/constants/auth-web-route.constant";
import { AcceptEmergencyComponent } from "./auth/emergency-access/accept/accept-emergency.component";
import { EmergencyAccessModule } from "./auth/emergency-access/emergency-access.module";
import { deepLinkGuard } from "./auth/guards/deep-link/deep-link.guard";
import { AcceptOrgDirectInviteComponent } from "./auth/organization-invite/accept-org-direct-invite.component";
import { AcceptOrgOpenInviteComponent } from "./auth/organization-invite/accept-org-open-invite.component";
import { OpenOrgInviteLinkInvalidComponent } from "./auth/organization-invite/open-org-invite-link-invalid.component";
import { RecoverDeleteComponent } from "./auth/recover-delete.component";
import { RecoverTwoFactorComponent } from "./auth/recover-two-factor.component";
import { AccountComponent } from "./auth/settings/account/account.component";
import { EmergencyAccessComponent } from "./auth/settings/emergency-access/emergency-access.component";
import { EmergencyAccessViewComponent } from "./auth/settings/emergency-access/view/emergency-access-view.component";
import { SecurityRoutingModule } from "./auth/settings/security/security-routing.module";
import { SsoLoginFailedComponent } from "./auth/sso/sso-login-failed.component";
import { VerifyEmailTokenComponent } from "./auth/verify-email-token.component";
import { VerifyRecoverDeleteComponent } from "./auth/verify-recover-delete.component";
import { hasPremiumGuard } from "./billing/guards/has-premium.guard";
import { PremiumCheckoutSuccessComponent } from "./billing/individual/premium-checkout/premium-checkout-success.component";
import { SponsoredFamiliesComponent } from "./billing/settings/sponsored-families.component";
import { CompleteTrialInitiationComponent } from "./billing/trial-initiation/complete-trial-initiation/complete-trial-initiation.component";
import { freeTrialTextResolver } from "./billing/trial-initiation/complete-trial-initiation/resolver/free-trial-text.resolver";
import { EnvironmentSelectorComponent } from "./components/environment-selector/environment-selector.component";
import { RouteDataProperties } from "./core";
import { ReportsModule } from "./dirt/reports";
import { DataRecoveryComponent } from "./key-management/data-recovery/data-recovery.component";
import { ConfirmKeyConnectorDomainComponent } from "./key-management/key-connector/confirm-key-connector-domain.component";
import { FrontendLayoutComponent } from "./layouts/frontend-layout.component";
import { UserLayoutComponent } from "./layouts/user-layout.component";
import { RequestSMAccessComponent } from "./secrets-manager/secrets-manager-landing/request-sm-access.component";
import { SMLandingComponent } from "./secrets-manager/secrets-manager-landing/sm-landing.component";
import { AppearanceComponent } from "./settings/appearance.component";
import { DomainRulesComponent } from "./settings/domain-rules.component";
import { CredentialGeneratorComponent } from "./tools/credential-generator/credential-generator.component";
import { unsavedSendEditsGuard } from "./tools/guards/unsaved-send-edits.guard";
import { ImportShellWebComponent } from "./tools/import/import-shell-web.component";
import { ImportWebComponent } from "./tools/import/import-web.component";
import { AccessComponent, SendAccessExplainerComponent } from "./tools/send/send-access";
import { SendComponent } from "./tools/send/send.component";
import { ExportWebComponent } from "./tools/vault-export/export-web.component";
import { BrowserExtensionPromptInstallComponent } from "./vault/components/browser-extension-prompt/browser-extension-prompt-install.component";
import { BrowserExtensionPromptComponent } from "./vault/components/browser-extension-prompt/browser-extension-prompt.component";
import { SetupExtensionComponent } from "./vault/components/setup-extension/setup-extension.component";
import { setupExtensionRedirectGuard } from "./vault/guards/setup-extension-redirect.guard";
import { VaultModule } from "./vault/individual-vault/vault.module";
import { MyFoldersComponent } from "./vault/my-folders/my-folders.component";

const routes: Routes = [
  // These need to be placed at the top of the list prior to the root
  // so that the redirectGuard does not interrupt the navigation.
  {
    path: "register",
    redirectTo: AuthRoute.SignUp,
    pathMatch: "full",
  },
  {
    path: "trial",
    redirectTo: AuthRoute.SignUp,
    pathMatch: "full",
  },
  // Dev-only check for the Angular → React bridge (.migration/units/u02-bridge.md).
  ...reactRoute({ path: "react-bridge-check", reactId: "bridge-check", react: BridgeCheckPage }),
  {
    path: "",
    component: FrontendLayoutComponent,
    data: { doNotSaveUrl: true } satisfies RouteDataProperties,
    children: [
      {
        path: "",
        pathMatch: "full",
        children: [], // Children lets us have an empty component.
        canActivate: [redirectGuard()], // Redirects either to vault, login, or lock page.
      },
      ...reactRoute({
        path: "verify-email",
        reactId: "verify-email",
        react: VerifyEmailTokenPage,
        angular: VerifyEmailTokenComponent,
      }),
      ...reactRoute({
        path: AuthWebRoute.AcceptOrgDirectInvite,
        reactId: "accept-org-direct",
        react: AcceptOrgDirectInvitePage,
        angular: AcceptOrgDirectInviteComponent,
        canActivate: [deepLinkGuard()],
        data: { titleId: "joinOrganization", doNotSaveUrl: false } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "accept-families-for-enterprise",
        reactId: "accept-families",
        react: AcceptFamilySponsorshipPage,
        angular: AcceptFamilySponsorshipComponent,
        canActivate: [deepLinkGuard()],
        data: {
          titleId: "acceptFamilySponsorship",
          doNotSaveUrl: false,
        } satisfies RouteDataProperties,
      }),
      { path: "recover", pathMatch: "full", redirectTo: AuthWebRoute.RecoverTwoFactor },
      ...reactRoute({
        path: "verify-recover-delete-org",
        reactId: "verify-recover-delete-org",
        react: VerifyRecoverDeleteOrgPage,
        angular: VerifyRecoverDeleteOrgComponent,
        canActivate: [unauthGuardFn()],
        data: { titleId: "deleteOrganization" },
      }),
    ],
  },
  {
    path: "",
    component: AnonLayoutWrapperComponent,
    children: [
      {
        path: AuthRoute.LoginWithPasskey,
        canActivate: [unauthGuardFn()],
        data: {
          pageIcon: SecurityKeyIcon,
          titleId: "logInWithPasskey",
          pageTitle: {
            key: "logInWithPasskey",
          },
          pageSubtitle: {
            key: "readingPasskeyLoadingInfo",
          },
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "login-with-passkey",
            react: LoginWithPasskeyPage,
            angular: LoginViaWebAuthnComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      {
        path: AuthRoute.SignUp,
        canActivate: [unauthGuardFn()],
        data: {
          pageIcon: RegistrationUserAddIcon,
          pageTitle: {
            key: "createAccount",
          },
          titleId: "createAccount",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "signup",
            react: RegistrationStartPage,
            angular: RegistrationStartComponent,
          }),
          ...reactRoute({
            path: "",
            reactId: "signup",
            react: RegistrationStartSecondaryPage,
            angular: RegistrationStartSecondaryComponent,
            outlet: "secondary",
            data: {
              loginRoute: "/login",
            } satisfies RegistrationStartSecondaryComponentData,
          }),
        ],
      },
      {
        path: AuthRoute.FinishSignUp,
        canActivate: [unauthGuardFn()],
        data: {
          pageIcon: LockIcon,
          titleId: "setAStrongPassword",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "finish-signup",
            react: RegistrationFinishPage,
            angular: RegistrationFinishComponent,
          }),
        ],
      },
      ...reactRoute({
        // Open organization invite link landing. The component handles both
        // authenticated and unauthenticated users so no unauthGuardFn here.
        // `deepLinkGuard` persists the URL so SSO + JIT flows can replay it after auth.
        path: "join/:organizationId/:inviteLinkCode",
        reactId: "accept-org-open",
        react: AcceptOrgOpenInvitePage,
        angular: AcceptOrgOpenInviteComponent,
        canActivate: [deepLinkGuard()],
        data: { titleId: "joinOrganization", doNotSaveUrl: false } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        // Consolidated error view for the pre-auth open org invite link domain check
        // when the server returns 404. Reached via `router.navigate` from
        // `LoginComponent` / `RegistrationStartComponent`; component reads
        // `orgName` + `returnTo` query params to configure the anon-layout title
        // and the CTA.
        path: "organization-invite-link-invalid",
        reactId: "invite-link-invalid",
        react: InviteLinkInvalidPage,
        angular: OpenOrgInviteLinkInvalidComponent,
        canActivate: [unauthGuardFn()],
      }),
      ...reactRoute({
        // Terminal page for SSO-login failure states. Variant is selected via
        // a `kind` query param; chrome + body-copy mapping lives in
        // `getSsoLoginFailedUi`.
        path: "sso-login-failed",
        reactId: "sso-login-failed",
        react: SsoLoginFailedPage,
        angular: SsoLoginFailedComponent,
        canActivate: [unauthGuardFn()],
      }),
      {
        path: AuthRoute.Login,
        canActivate: [unauthGuardFn()],
        data: {
          pageTitle: {
            key: "loginPageEmailEntryScreenTitle",
          },
          pageIcon: VaultIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "login",
            react: LoginPage,
            angular: LoginComponent,
          }),
          ...reactRoute({
            path: "",
            reactId: "login",
            react: LoginSecondaryPage,
            angular: LoginSecondaryContentComponent,
            outlet: "secondary",
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      {
        path: AuthRoute.LoginWithDevice,
        data: {
          pageIcon: DevicesIcon,
          pageTitle: {
            key: "logInRequestSent",
          },
          pageSubtitle: {
            key: "aNotificationWasSentToYourDevice",
          },
          titleId: "loginInitiated",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "login-with-device",
            react: LoginWithDevicePage,
            angular: LoginViaAuthRequestComponent,
            reactComponentProviders: [
              {
                provide: LoginViaAuthRequestCacheService,
                useClass: LoginViaAuthRequestCacheService,
              },
            ],
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      {
        path: AuthRoute.AdminApprovalRequested,
        data: {
          pageIcon: DevicesIcon,
          pageTitle: {
            key: "adminApprovalRequested",
          },
          pageSubtitle: {
            key: "adminApprovalRequestSentToAdmins",
          },
          titleId: "adminApprovalRequested",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "admin-approval-requested",
            react: AdminApprovalRequestedPage,
            angular: LoginViaAuthRequestComponent,
            reactComponentProviders: [
              {
                provide: LoginViaAuthRequestCacheService,
                useClass: LoginViaAuthRequestCacheService,
              },
            ],
          }),
        ],
      },
      {
        path: AuthRoute.PasswordHint,
        canActivate: [unauthGuardFn()],
        data: {
          pageTitle: {
            key: "requestPasswordHint",
          },
          pageSubtitle: {
            key: "enterYourAccountEmailAddressAndYourPasswordHintWillBeSentToYou",
          },
          pageIcon: UserLockIcon,
          state: "hint",
        },
        children: [
          ...reactRoute({
            path: "",
            reactId: "password-hint",
            react: PasswordHintPage,
            angular: PasswordHintComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      {
        path: AuthRoute.LoginInitiated,
        canActivate: [tdeDecryptionRequiredGuard()],
        data: {
          pageIcon: DevicesIcon,
        },
        children: [
          ...reactRoute({
            path: "",
            reactId: "login-initiated",
            react: LoginDecryptionOptionsPage,
            angular: LoginDecryptionOptionsComponent,
          }),
        ],
      },
      {
        path: "send/:sendId/:key",
        data: {
          pageTitle: {
            key: "viewSend",
          },
          showReadonlyHostname: true,
          pageIcon: ActiveSendIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "send-access",
            react: SendAccessPage,
            angular: AccessComponent,
          }),
          ...reactRoute({
            path: "",
            outlet: "secondary",
            reactId: "send-access",
            react: SendAccessExplainerPage,
            angular: SendAccessExplainerComponent,
          }),
        ],
      },
      ...reactRoute({
        path: AuthRoute.SetInitialPassword,
        reactId: "set-initial-password",
        react: SetInitialPasswordPage,
        angular: SetInitialPasswordComponent,
        canActivate: [authGuard],
        data: {
          maxWidth: "lg",
          pageIcon: LockIcon,
        } satisfies AnonLayoutWrapperData,
      }),
      {
        path: AuthWebRoute.SignUpLinkExpired,
        canActivate: [unauthGuardFn()],
        data: {
          pageIcon: ExpiredIcon,
          pageTitle: {
            key: "expiredLink",
          },
        } satisfies AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "signup-link-expired",
            react: SignupLinkExpiredPage,
            angular: RegistrationLinkExpiredComponent,
            data: {
              loginRoute: `/${AuthRoute.Login}`,
            } satisfies RegistrationStartSecondaryComponentData,
          }),
        ],
      },
      {
        path: AuthRoute.Sso,
        canActivate: [unauthGuardFn()],
        data: {
          pageTitle: {
            key: "singleSignOn",
          },
          titleId: "enterpriseSingleSignOn",
          pageSubtitle: {
            key: "singleSignOnEnterOrgIdentifierText",
          },
          pageIcon: SsoKeyIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "sso",
            react: SsoPage,
            angular: SsoComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      ...reactRoute({
        path: AuthRoute.TwoFactor,
        reactId: "2fa",
        react: TwoFactorAuthPage,
        angular: TwoFactorAuthComponent,
        // `TwoFactorAuthComponent` provides its cache; the email child provides its own. Both are
        // keyed view caches, so one route-scoped instance of each matches the Angular state.
        reactComponentProviders: [
          {
            provide: TwoFactorAuthComponentCacheService,
            useClass: TwoFactorAuthComponentCacheService,
          },
          {
            provide: TwoFactorAuthEmailComponentCacheService,
            useClass: TwoFactorAuthEmailComponentCacheService,
          },
        ],
        canActivate: [unauthGuardFn(), TwoFactorAuthGuard],
        // Unchanged from Angular: the page has no outlets, so these children never render.
        children: [
          {
            path: "",
            component: TwoFactorAuthComponent,
          },
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
        data: {
          pageTitle: {
            key: "verifyYourIdentity",
          },
          // `TwoFactorAuthComponent` manually sets its icon based on the 2fa type
          pageIcon: null,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      }),
      {
        path: "lock",
        canActivate: [lockGuard()],
        children: [
          ...reactRoute({
            path: "",
            reactId: "lock",
            react: LockPage,
            angular: LockComponent,
          }),
        ],
        data: {
          pageTitle: {
            key: "yourVaultIsLockedV2",
          },
          pageIcon: LockIcon,
          showReadonlyHostname: true,
        } satisfies AnonLayoutWrapperData,
      },
      {
        path: AuthRoute.AuthenticationTimeout,
        canActivate: [unauthGuardFn()],
        children: [
          ...reactRoute({
            path: "",
            reactId: "authentication-timeout",
            react: AuthenticationTimeoutPage,
            angular: AuthenticationTimeoutComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
        data: {
          pageIcon: ExpiredIcon,
          pageTitle: {
            key: "authenticationTimeout",
          },
          titleId: "authenticationTimeout",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      },
      {
        path: AuthWebRoute.RecoverTwoFactor,
        canActivate: [unauthGuardFn()],
        children: [
          ...reactRoute({
            path: "",
            reactId: "recover-2fa",
            react: RecoverTwoFactorPage,
            angular: RecoverTwoFactorComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
        data: {
          pageTitle: {
            key: "recoverAccountTwoStep",
          },
          titleId: "recoverAccountTwoStep",
          pageIcon: TwoFactorAuthAuthenticatorIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      },
      {
        path: AuthRoute.NewDeviceVerification,
        canActivate: [unauthGuardFn(), activeAuthGuard()],
        children: [
          ...reactRoute({
            path: "",
            reactId: "new-device-verification",
            react: NewDeviceVerificationPage,
            angular: NewDeviceVerificationComponent,
          }),
        ],
        data: {
          pageIcon: EmailCodeSentIcon,
          pageTitle: {
            key: "verifyYourIdentity",
          },
          pageSubtitle: {
            key: "weDontRecognizeThisDevice",
          },
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      },
      {
        path: AuthWebRoute.AcceptEmergencyAccessInvite,
        canActivate: [deepLinkGuard()],
        data: {
          pageTitle: {
            key: "emergencyAccess",
          },
          titleId: "acceptEmergency",
          doNotSaveUrl: false,
          pageIcon: VaultIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "accept-emergency",
            react: AcceptEmergencyPage,
            angular: AcceptEmergencyComponent,
            reactProviders: [importProvidersFrom(EmergencyAccessModule)],
          }),
        ],
      },
      {
        path: AuthWebRoute.RecoverDeleteAccount,
        canActivate: [unauthGuardFn()],
        data: {
          pageTitle: {
            key: "deleteAccount",
          },
          titleId: "deleteAccount",
          pageIcon: AccountWarning,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "recover-delete",
            react: RecoverDeletePage,
            angular: RecoverDeleteComponent,
          }),
          {
            path: "",
            component: EnvironmentSelectorComponent,
            outlet: "environment-selector",
          },
        ],
      },
      {
        path: AuthWebRoute.VerifyRecoverDeleteAccount,
        canActivate: [unauthGuardFn()],
        data: {
          pageTitle: {
            key: "deleteAccount",
          },
          titleId: "deleteAccount",
          pageIcon: AccountWarning,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "verify-recover-delete",
            react: VerifyRecoverDeletePage,
            angular: VerifyRecoverDeleteComponent,
          }),
        ],
      },
      ...reactRoute({
        path: "remove-password",
        reactId: "remove-password",
        react: RemovePasswordPage,
        angular: RemovePasswordComponent,
        canActivate: [authGuard],
        data: {
          pageTitle: {
            key: "verifyYourOrganization",
          },
          titleId: "verifyYourOrganization",
          pageIcon: LockIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      }),
      ...reactRoute({
        path: "confirm-key-connector-domain",
        reactId: "confirm-key-connector-domain",
        react: ConfirmKeyConnectorDomainPage,
        angular: ConfirmKeyConnectorDomainComponent,
        canActivate: [],
        data: {
          pageTitle: {
            key: "verifyYourOrganization",
          },
          titleId: "verifyYourOrganization",
          pageIcon: DomainIcon,
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
      }),
      ...reactRoute({
        path: "trial-initiation",
        reactId: "trial-initiation",
        react: CompleteTrialInitiationPage,
        angular: CompleteTrialInitiationComponent,
        canActivate: [unauthGuardFn()],
        resolve: {
          pageTitle: freeTrialTextResolver,
        },
        data: {
          maxWidth: "3xl",
          pageIcon: BusinessWelcome,
        } satisfies AnonLayoutWrapperData,
      }),
      ...reactRoute({
        path: "secrets-manager-trial-initiation",
        reactId: "trial-initiation",
        react: CompleteTrialInitiationPage,
        angular: CompleteTrialInitiationComponent,
        canActivate: [unauthGuardFn()],
        resolve: {
          pageTitle: freeTrialTextResolver,
        },
        data: {
          maxWidth: "3xl",
          pageIcon: BusinessWelcome,
        } satisfies AnonLayoutWrapperData,
      }),
      {
        path: "browser-extension-prompt",
        data: {
          pageIcon: BrowserExtensionIcon,
        } satisfies AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "browser-extension-prompt",
            react: BrowserExtensionPromptPage,
            angular: BrowserExtensionPromptComponent,
          }),
          ...reactRoute({
            path: "",
            outlet: "secondary",
            reactId: "browser-extension-prompt",
            react: BrowserExtensionPromptInstallPage,
            angular: BrowserExtensionPromptInstallComponent,
          }),
        ],
      },
      {
        path: "premium/checkout/success",
        data: {
          titleId: "paymentSuccessful",
          pageIcon: null,
          doNotSaveUrl: true,
          maxWidth: "lg",
        } satisfies RouteDataProperties & AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "premium-checkout-success",
            react: PremiumCheckoutSuccessPage,
            angular: PremiumCheckoutSuccessComponent,
          }),
        ],
      },
      ...reactRoute({
        path: AuthRoute.ChangePassword,
        reactId: "change-password",
        react: ChangePasswordPage,
        angular: ChangePasswordComponent,
        canActivate: [authGuard],
        data: {
          pageIcon: LockIcon,
        } satisfies AnonLayoutWrapperData,
      }),
      {
        path: "setup-extension",
        data: {
          hideCardWrapper: true,
          pageIcon: null,
          maxWidth: "4xl",
        } satisfies AnonLayoutWrapperData,
        children: [
          ...reactRoute({
            path: "",
            reactId: "setup-extension",
            react: SetupExtensionPage,
            angular: SetupExtensionComponent,
          }),
        ],
      },
    ],
  },
  {
    path: "",
    component: UserLayoutComponent,
    canActivate: [deepLinkGuard(), authGuard],
    children: [
      {
        path: "vault",
        canActivate: [premiumInterestRedirectGuard, setupExtensionRedirectGuard],
        loadChildren: () => VaultModule,
      },
      ...reactRoute({
        path: "sends",
        reactId: "sends",
        react: SendsPage,
        angular: SendComponent,
        data: { titleId: "send" } satisfies RouteDataProperties,
        canActivate: [
          organizationPolicyGuard((userId, policyService, configService) =>
            configService
              .getFeatureFlag$(FeatureFlag.SendControls)
              .pipe(
                switchMap((sendControlsEnabled) =>
                  sendControlsEnabled
                    ? policyService
                        .policiesByType$(PolicyType.SendControls, userId)
                        .pipe(
                          map((policies) => !policies?.some((p) => p.data?.disableSend === true)),
                        )
                    : policyService
                        .policyAppliesToUser$(PolicyType.DisableSend, userId)
                        .pipe(map((policyApplies) => !policyApplies)),
                ),
              ),
          ),
        ],
        canDeactivate: [unsavedSendEditsGuard],
        providers: [DefaultSendFormConfigService],
        // SendComponent gets SendFormService from `imports: [SendFormModule]`.
        reactProviders: [importProvidersFrom(SendFormModule)],
      }),
      {
        path: "folders",
        component: MyFoldersComponent,
        canActivate: [canAccessFeature(FeatureFlag.VFO1Foundation, true, "/vault")],
        data: { titleId: "myFolders" } satisfies RouteDataProperties,
      },
      ...reactRoute({
        path: "sm-landing",
        reactId: "sm-landing",
        react: SmLandingPage,
        angular: SMLandingComponent,
        data: { titleId: "moreProductsFromBitwarden" },
      }),
      {
        path: "request-sm-access",
        component: RequestSMAccessComponent,
        data: { titleId: "requestAccessToSecretsManager" },
      },
      ...reactRoute({
        path: "create-organization",
        reactId: "create-organization",
        react: CreateOrganizationPage,
        angular: CreateOrganizationComponent,
        canActivate: [addPlanRedirectGuard],
        data: { titleId: "newOrganization" } satisfies RouteDataProperties,
      }),
      {
        path: "settings",
        children: [
          { path: "", pathMatch: "full", redirectTo: AuthWebRouteSegment.Account },
          ...reactRoute({
            path: AuthWebRouteSegment.Account,
            reactId: "account",
            react: AccountPage,
            angular: AccountComponent,
            data: { titleId: "myAccount" } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "appearance",
            reactId: "appearance",
            react: AppearancePage,
            angular: AppearanceComponent,
            data: { titleId: "appearance" } satisfies RouteDataProperties,
          }),
          {
            path: "security",
            loadChildren: () => SecurityRoutingModule,
          },
          ...reactRoute({
            path: "data-recovery",
            reactId: "data-recovery",
            react: DataRecoveryPage,
            angular: DataRecoveryComponent,
            data: { titleId: "troubleshooting" } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "domain-rules",
            reactId: "domain-rules",
            react: DomainRulesPage,
            angular: DomainRulesComponent,
            data: { titleId: "domainRules" } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "add-plan",
            reactId: "create-organization",
            react: AddPlanPage,
            angular: CreateOrganizationComponent,
            data: { titleId: "addPlan" } satisfies RouteDataProperties,
          }),
          {
            path: "subscription",
            loadChildren: () =>
              import("./billing/individual/individual-billing.module").then(
                (m) => m.IndividualBillingModule,
              ),
          },
          {
            path: AuthWebRouteSegment.EmergencyAccess,
            children: [
              ...reactRoute({
                path: "",
                reactId: "emergency-access",
                react: EmergencyAccessPage,
                angular: EmergencyAccessComponent,
                canActivate: [organizationPolicyGuard(canAccessEmergencyAccess)],
                data: { titleId: "emergencyAccess" } satisfies RouteDataProperties,
              }),
              ...reactRoute({
                path: ":id",
                reactId: "emergency-access",
                react: EmergencyAccessViewPage,
                angular: EmergencyAccessViewComponent,
                // The Angular component's own provider, for `app-cipher-view` in the view dialog.
                reactComponentProviders: [
                  {
                    provide: CipherFormConfigService,
                    useClass: DefaultCipherFormConfigService,
                    deps: [],
                  },
                ],
                canActivate: [organizationPolicyGuard(canAccessEmergencyAccess)],
                data: { titleId: "emergencyAccess" } satisfies RouteDataProperties,
              }),
            ],
          },
          ...reactRoute({
            path: "sponsored-families",
            reactId: "sponsored-families",
            react: SponsoredFamiliesPage,
            angular: SponsoredFamiliesComponent,
            data: { titleId: "sponsoredFamilies" } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "export",
            reactId: "vault-export",
            react: ExportPage,
            angular: ExportWebComponent,
            canActivate: [canAccessFeature(FeatureFlag.VFO1Foundation)],
            data: {
              titleId: "exportNoun",
            } satisfies RouteDataProperties,
          }),
        ],
      },
      {
        path: "tools",
        canActivate: [authGuard],
        children: [
          { path: "", pathMatch: "full", redirectTo: "generator" },
          ...(isReactRouteEnabled("import")
            ? [
                ...reactRoute({
                  path: "import/:importType",
                  reactId: "import",
                  react: ImportControlsPage,
                  canMatch: [
                    () =>
                      inject(ConfigService)
                        .getFeatureFlag$(FeatureFlag.ImportUpgrade)
                        .pipe(map((flagValue) => flagValue === true)),
                  ],
                  canActivate: [canActivateImportType("/tools/import")],
                  reactProviders: [
                    ...ImportUpgradeProviders,
                    safeProvider({
                      provide: ImportUpgradeMetadataServiceAbstraction,
                      useClass: DefaultImportUpgradeMetadataService,
                      deps: [SYSTEM_SERVICE_PROVIDER],
                    }),
                  ],
                  data: { titleId: "importNoun" } satisfies RouteDataProperties,
                }),
                ...reactRoute({
                  path: "import",
                  reactId: "import",
                  react: ImportSourcePage,
                  canMatch: [
                    () =>
                      inject(ConfigService)
                        .getFeatureFlag$(FeatureFlag.ImportUpgrade)
                        .pipe(map((flagValue) => flagValue === true)),
                  ],
                  data: { titleId: "importNoun" } satisfies RouteDataProperties,
                }),
              ]
            : [
                {
                  path: "import",
                  canMatch: [
                    () =>
                      inject(ConfigService)
                        .getFeatureFlag$(FeatureFlag.ImportUpgrade)
                        .pipe(map((flagValue) => flagValue === true)),
                  ],
                  component: ImportShellWebComponent,
                  data: { titleId: "importNoun" } satisfies RouteDataProperties,
                  children: [
                    {
                      path: "",
                      pathMatch: "full" as const,
                      loadComponent: () =>
                        import("./tools/import/import-source-select-web.component").then(
                          (mod) => mod.ImportSourceSelectWebComponent,
                        ),
                      data: { titleId: "importNoun" } satisfies RouteDataProperties,
                    },
                    {
                      path: ":importType",
                      canActivate: [canActivateImportType("/tools/import")],
                      loadComponent: () =>
                        import("./tools/import/import-controls-web.component").then(
                          (mod) => mod.ImportControlsWebComponent,
                        ),
                      data: { titleId: "importNoun" } satisfies RouteDataProperties,
                    },
                  ],
                },
              ]),
          ...reactRoute({
            path: "import",
            reactId: "import",
            react: LegacyImportPage,
            angular: ImportWebComponent,
            reactProviders: [
              ...ImporterProviders,
              safeProvider({
                provide: ImportMetadataServiceAbstraction,
                useClass: DefaultImportMetadataService,
                deps: [SYSTEM_SERVICE_PROVIDER],
              }),
            ],
            data: { titleId: "importNoun" } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "export",
            reactId: "vault-export",
            react: ExportPage,
            angular: ExportWebComponent,
            canActivate: [vfo1ConditionalRedirect],
            data: {
              titleId: "exportNoun",
            } satisfies RouteDataProperties,
          }),
          ...reactRoute({
            path: "generator",
            reactId: "generator",
            react: GeneratorPage,
            angular: CredentialGeneratorComponent,
            data: { titleId: "generator" } satisfies RouteDataProperties,
          }),
        ],
      },
      ...reactRoute({
        path: "reports/breach-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: BreachReportPage,
        data: { titleId: "dataBreachReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/reused-passwords-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: ReusedPasswordsReportPage,
        canActivate: [hasPremiumGuard()],
        data: { titleId: "reusedPasswordsReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/weak-passwords-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: WeakPasswordsReportPage,
        canActivate: [hasPremiumGuard()],
        data: { titleId: "weakPasswordsReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/exposed-passwords-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: ExposedPasswordsReportPage,
        canActivate: [hasPremiumGuard()],
        data: { titleId: "exposedPasswordsReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/unsecured-websites-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: UnsecuredWebsitesReportPage,
        canActivate: [hasPremiumGuard()],
        data: { titleId: "unsecuredWebsitesReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/inactive-two-factor-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: InactiveTwoFactorReportPage,
        canActivate: [hasPremiumGuard()],
        data: { titleId: "inactive2faReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports/passkey-report",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: PasskeyReportPage,
        canActivate: [
          hasPremiumGuard(),
          canAccessFeature(FeatureFlag.PasskeyLoginReport, true, "/reports", false),
        ],
        data: { titleId: "passkeyLoginReport" } satisfies RouteDataProperties,
      }),
      ...reactRoute({
        path: "reports",
        pathMatch: "full",
        reactId: "reports",
        reactProviders: personalReportProviders,
        react: PersonalReportsHomePage,
        data: { titleId: "reports" } satisfies RouteDataProperties,
      }),
      {
        path: "reports",
        loadChildren: () => ReportsModule,
      },
      {
        path: "setup/families-for-enterprise",
        component: FamiliesForEnterpriseSetupComponent,
        // Tab title is VFO1-gated: the legacy page keeps the default title until the switch.
        resolve: { title: sponsoredFamiliesTitleResolver },
      },
    ],
  },
  {
    path: "organizations",
    loadChildren: () =>
      import("./admin-console/organizations/organization.module").then((m) => m.OrganizationModule),
  },
];

function vfo1ConditionalRedirect() {
  const configService = inject(ConfigService);
  const router = inject(Router);
  return configService
    .getFeatureFlag$(FeatureFlag.VFO1Foundation)
    .pipe(map((isEnabled) => (isEnabled ? router.parseUrl("/settings/export") : true)));
}

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      useHash: true,
      paramsInheritanceStrategy: "always",
      // enableTracing: true,
    }),
  ],
  exports: [RouterModule],
})
export class OssRoutingModule {}

export function buildFlaggedRoute(flagName: keyof Flags, route: Route): Route {
  return flagEnabled(flagName)
    ? route
    : {
        path: route.path,
        redirectTo: "/",
      };
}
