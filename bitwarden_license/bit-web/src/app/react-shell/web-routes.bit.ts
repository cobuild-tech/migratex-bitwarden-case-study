import type { RouteTreeNode } from "@bitwarden/react-core";

/**
 * The commercial (OSS plus licensed modules) web route inventory. This is the source of truth for the React router: edit it by
 * hand to add, move or guard a route. Layout and page values are ids resolved through the layout
 * and page registries; guard `family` values are ids resolved by the route security runtime.
 * It was generated once (u32 package g) from the former Angular route-tree dump.
 */
export const WEB_ROUTES_BIT: readonly RouteTreeNode[] = [
  {
    path: "providers",
    canActivate: [{ family: "deepLinkGuard" }],
    lazy: true,
    children: [
      {
        path: "",
        layout: "UserLayoutComponent",
        canActivate: [{ family: "authGuard" }],
        children: [
          {
            path: "",
            reactId: "providers",
            page: "ProvidersPage",
            data: { titleId: "providers" },
            canActivate: [{ family: "authGuard" }],
          },
        ],
      },
      {
        path: "",
        layout: "FrontendLayoutComponent",
        children: [
          {
            path: "setup-provider",
            reactId: "provider-setup-provider",
            page: "SetupProviderPage",
            data: { titleId: "setupProvider" },
          },
          {
            path: "setup-business-unit",
            reactId: "provider-setup-business-unit",
            page: "SetupBusinessUnitPage",
            data: { titleId: "setupProvider" },
          },
        ],
      },
      {
        path: "",
        layout: "AnonLayoutWrapperComponent",
        children: [
          {
            path: "accept-provider",
            reactId: "provider-accept",
            page: "AcceptProviderPage",
            data: { pageTitle: { key: "joinProvider" }, titleId: "acceptProvider" },
          },
        ],
      },
      {
        path: "",
        canActivate: [{ family: "authGuard" }],
        children: [
          { path: "setup", reactId: "provider-setup", page: "ProviderSetupPage", data: {} },
          {
            path: ":providerId",
            layout: "ProvidersLayoutComponent",
            canActivate: [{ family: "providerPermissionsGuard" }],
            children: [
              { path: "", pathMatch: "full", redirectTo: "clients" },
              {
                path: "clients",
                reactId: "provider-clients",
                page: "ManageClientsPage",
                data: { titleId: "clients" },
              },
              {
                path: "manage",
                children: [
                  { path: "", pathMatch: "full", redirectTo: "members" },
                  {
                    path: "members",
                    reactId: "provider-members",
                    page: "ProviderMembersPage",
                    data: { titleId: "members" },
                    canActivate: [
                      {
                        family: "providerPermissionsGuard",
                        args: ["(provider) => provider.canManageUsers"],
                      },
                    ],
                  },
                  {
                    path: "events",
                    reactId: "provider-events",
                    page: "ProviderEventsPage",
                    data: { titleId: "eventLogs" },
                    canActivate: [
                      {
                        family: "providerPermissionsGuard",
                        args: ["(provider) => provider.canAccessEventLogs"],
                      },
                    ],
                  },
                ],
              },
              {
                path: "billing",
                canActivate: [
                  {
                    family: "providerPermissionsGuard",
                    args: ["(provider) => provider.isProviderAdmin"],
                  },
                ],
                children: [
                  { path: "", pathMatch: "full", redirectTo: "subscription" },
                  {
                    path: "subscription",
                    reactId: "provider-subscription",
                    page: "ProviderSubscriptionPage",
                    data: { titleId: "subscription" },
                  },
                  {
                    path: "payment-details",
                    reactId: "provider-payment-details",
                    page: "ProviderPaymentDetailsPage",
                    data: { titleId: "paymentDetails" },
                  },
                  {
                    path: "history",
                    reactId: "provider-billing-history",
                    page: "ProviderBillingHistoryPage",
                    data: { titleId: "billingHistory" },
                  },
                ],
              },
              {
                path: "settings",
                children: [
                  { path: "", pathMatch: "full", redirectTo: "account" },
                  {
                    path: "account",
                    reactId: "provider-account",
                    page: "ProviderAccountPage",
                    data: { titleId: "myProvider" },
                    canActivate: [
                      {
                        family: "providerPermissionsGuard",
                        args: ["(provider) => provider.isProviderAdmin"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "sm",
    canActivate: [{ family: "deepLinkGuard" }],
    lazy: true,
    children: [
      {
        path: "",
        children: [
          {
            path: "",
            pathMatch: "full",
            canActivate: [{ family: "authGuard" }, { family: "canActivateSM" }],
          },
          {
            path: ":organizationId",
            layout: "LayoutComponent",
            canActivate: [{ family: "authGuard" }],
            children: [
              { path: "", outlet: "sidebar", layout: "NavigationComponent" },
              {
                path: "",
                canActivate: [{ family: "organizationEnabledGuard" }],
                children: [
                  {
                    path: "secrets",
                    data: { titleId: "secrets" },
                    lazy: true,
                    children: [{ path: "", reactId: "sm-secrets", page: "SecretsPage", data: {} }],
                  },
                  {
                    path: "projects",
                    data: { titleId: "projects" },
                    lazy: true,
                    children: [
                      {
                        path: "",
                        pathMatch: "full",
                        reactId: "sm-projects",
                        page: "ProjectsPage",
                        data: {},
                      },
                      {
                        path: ":projectId",
                        reactId: "sm-projects",
                        page: "ProjectShellPage",
                        data: {},
                        children: [
                          { path: "", pathMatch: "full", redirectTo: "secrets" },
                          {
                            path: "secrets",
                            reactId: "sm-projects",
                            page: "ProjectSecretsPage",
                            data: {},
                            canActivate: [{ family: "projectAccessGuard" }],
                          },
                          {
                            path: "people",
                            reactId: "sm-projects",
                            page: "ProjectPeoplePage",
                            data: {},
                          },
                          {
                            path: "machine-accounts",
                            reactId: "sm-projects",
                            page: "ProjectServiceAccountsPage",
                            data: {},
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "machine-accounts",
                    data: { titleId: "machineAccounts" },
                    lazy: true,
                    children: [
                      {
                        path: "",
                        pathMatch: "full",
                        reactId: "sm-service-accounts",
                        page: "ServiceAccountsPage",
                        data: {},
                      },
                      {
                        path: ":serviceAccountId",
                        reactId: "sm-service-accounts",
                        page: "ServiceAccountShellPage",
                        data: {},
                        canActivate: [{ family: "serviceAccountAccessGuard" }],
                        children: [
                          { path: "", pathMatch: "full", redirectTo: "projects" },
                          {
                            path: "access",
                            reactId: "sm-service-accounts",
                            page: "AccessTokensPage",
                            data: {},
                          },
                          {
                            path: "people",
                            reactId: "sm-service-accounts",
                            page: "ServiceAccountPeoplePage",
                            data: {},
                          },
                          {
                            path: "projects",
                            reactId: "sm-service-accounts",
                            page: "ServiceAccountProjectsPage",
                            data: {},
                          },
                          {
                            path: "events",
                            reactId: "sm-service-accounts",
                            page: "ServiceAccountEventsPage",
                            data: {},
                          },
                          {
                            path: "config",
                            reactId: "sm-service-accounts",
                            page: "ServiceAccountConfigPage",
                            data: {},
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "integrations",
                    data: { titleId: "integrations" },
                    lazy: true,
                    children: [
                      {
                        path: "",
                        reactId: "sm-integrations",
                        page: "SecretsManagerIntegrationsPage",
                        data: {},
                        children: [
                          { path: "", pathMatch: "full", redirectTo: "integrations" },
                          {
                            path: "integrations",
                            reactId: "sm-integrations",
                            page: "SmIntegrationsPage",
                            data: {
                              integrationType: "integration",
                              descriptionKey: "integrationsDesc",
                              tooltipKey: "smIntegrationTooltip",
                              ariaKey: "smIntegrationCardAriaLabel",
                            },
                          },
                          {
                            path: "sdks",
                            reactId: "sm-integrations",
                            page: "SmSdksPage",
                            data: {
                              integrationType: "sdk",
                              descriptionKey: "sdksDesc",
                              tooltipKey: "smSdkTooltip",
                              ariaKey: "smSdkAriaLabel",
                            },
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "trash",
                    data: { titleId: "trash" },
                    lazy: true,
                    children: [{ path: "", reactId: "sm-trash", page: "TrashPage", data: {} }],
                  },
                  {
                    path: "settings",
                    lazy: true,
                    children: [
                      {
                        path: "import",
                        reactId: "sm-settings",
                        page: "SecretsManagerImportPage",
                        data: { titleId: "importNoun" },
                        canActivate: [
                          {
                            family: "organizationPermissionsGuard",
                            args: ["(org) => org.isAdmin"],
                          },
                        ],
                      },
                      {
                        path: "export",
                        reactId: "sm-settings",
                        page: "SecretsManagerExportPage",
                        data: { titleId: "exportNoun" },
                        canActivate: [
                          {
                            family: "organizationPermissionsGuard",
                            args: ["(org) => org.isAdmin"],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "",
                    pathMatch: "full",
                    lazy: true,
                    children: [
                      { path: "", reactId: "sm-overview", page: "OverviewPage", data: {} },
                    ],
                  },
                ],
              },
              {
                path: "organization-suspended",
                reactId: "sm-organization-suspended",
                page: "OrgSuspendedPage",
                data: {},
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "verify-recover-delete-provider",
    layout: "AnonLayoutWrapperComponent",
    canActivate: [{ family: "unauthGuardFn" }],
    children: [
      {
        path: "",
        reactId: "provider-verify-recover-delete",
        page: "VerifyRecoverDeleteProviderPage",
        data: { titleId: "deleteAccount" },
      },
    ],
  },
  { path: "register", pathMatch: "full", redirectTo: "signup" },
  { path: "trial", pathMatch: "full", redirectTo: "signup" },
  {
    path: "",
    layout: "FrontendLayoutComponent",
    data: { doNotSaveUrl: true },
    children: [
      { path: "", pathMatch: "full", canActivate: [{ family: "redirectGuard" }] },
      { path: "verify-email", reactId: "verify-email", page: "VerifyEmailTokenPage", data: {} },
      {
        path: "accept-organization",
        reactId: "accept-org-direct",
        page: "AcceptOrgDirectInvitePage",
        data: { titleId: "joinOrganization", doNotSaveUrl: false },
        canActivate: [{ family: "deepLinkGuard" }],
      },
      {
        path: "accept-families-for-enterprise",
        reactId: "accept-families",
        page: "AcceptFamilySponsorshipPage",
        data: { titleId: "acceptFamilySponsorship", doNotSaveUrl: false },
        canActivate: [{ family: "deepLinkGuard" }],
      },
      { path: "recover", pathMatch: "full", redirectTo: "recover-2fa" },
      {
        path: "verify-recover-delete-org",
        reactId: "verify-recover-delete-org",
        page: "VerifyRecoverDeleteOrgPage",
        data: { titleId: "deleteOrganization" },
        canActivate: [{ family: "unauthGuardFn" }],
      },
    ],
  },
  {
    path: "",
    layout: "AnonLayoutWrapperComponent",
    children: [
      {
        path: "login-with-passkey",
        data: {
          pageIcon: { $icon: "SecurityKeyIcon" },
          titleId: "logInWithPasskey",
          pageTitle: { key: "logInWithPasskey" },
          pageSubtitle: { key: "readingPasskeyLoadingInfo" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "login-with-passkey", page: "LoginWithPasskeyPage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "signup",
        data: {
          pageIcon: { $icon: "RegistrationUserAddIcon" },
          pageTitle: { key: "createAccount" },
          titleId: "createAccount",
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "signup", page: "RegistrationStartPage", data: {} },
          {
            path: "",
            outlet: "secondary",
            reactId: "signup",
            page: "RegistrationStartSecondaryPage",
            data: { loginRoute: "/login" },
          },
        ],
      },
      {
        path: "finish-signup",
        data: { pageIcon: { $icon: "LockIcon" }, titleId: "setAStrongPassword" },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "finish-signup", page: "RegistrationFinishPage", data: {} },
        ],
      },
      {
        path: "join/:organizationId/:inviteLinkCode",
        reactId: "accept-org-open",
        page: "AcceptOrgOpenInvitePage",
        data: { titleId: "joinOrganization", doNotSaveUrl: false },
        canActivate: [{ family: "deepLinkGuard" }],
      },
      {
        path: "organization-invite-link-invalid",
        reactId: "invite-link-invalid",
        page: "InviteLinkInvalidPage",
        data: {},
        canActivate: [{ family: "unauthGuardFn" }],
      },
      {
        path: "sso-login-failed",
        reactId: "sso-login-failed",
        page: "SsoLoginFailedPage",
        data: {},
        canActivate: [{ family: "unauthGuardFn" }],
      },
      {
        path: "login",
        data: {
          pageTitle: { key: "loginPageEmailEntryScreenTitle" },
          pageIcon: { $icon: "VaultIcon" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "login", page: "LoginPage", data: {} },
          { path: "", outlet: "secondary", reactId: "login", page: "LoginSecondaryPage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "login-with-device",
        data: {
          pageIcon: { $icon: "DevicesIcon" },
          pageTitle: { key: "logInRequestSent" },
          pageSubtitle: { key: "aNotificationWasSentToYourDevice" },
          titleId: "loginInitiated",
        },
        children: [
          {
            path: "",
            reactId: "login-with-device",
            page: "LoginWithDevicePage",
            data: {
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "LoginViaAuthRequestCacheService",
                    trail: "//login-with-device/.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "LoginViaAuthRequestCacheService",
                    trail: "//login-with-device/.reactComponentProviders[0].useClass",
                  },
                },
              ],
            },
          },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "admin-approval-requested",
        data: {
          pageIcon: { $icon: "DevicesIcon" },
          pageTitle: { key: "adminApprovalRequested" },
          pageSubtitle: { key: "adminApprovalRequestSentToAdmins" },
          titleId: "adminApprovalRequested",
        },
        children: [
          {
            path: "",
            reactId: "admin-approval-requested",
            page: "AdminApprovalRequestedPage",
            data: {
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "LoginViaAuthRequestCacheService",
                    trail: "//admin-approval-requested/.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "LoginViaAuthRequestCacheService",
                    trail: "//admin-approval-requested/.reactComponentProviders[0].useClass",
                  },
                },
              ],
            },
          },
        ],
      },
      {
        path: "hint",
        data: {
          pageTitle: { key: "requestPasswordHint" },
          pageSubtitle: { key: "enterYourAccountEmailAddressAndYourPasswordHintWillBeSentToYou" },
          pageIcon: { $icon: "UserLockIcon" },
          state: "hint",
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "password-hint", page: "PasswordHintPage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "login-initiated",
        data: { pageIcon: { $icon: "DevicesIcon" } },
        canActivate: [{ family: "tdeDecryptionRequiredGuard" }],
        children: [
          { path: "", reactId: "login-initiated", page: "LoginDecryptionOptionsPage", data: {} },
        ],
      },
      {
        path: "send/:sendId/:key",
        data: {
          pageTitle: { key: "viewSend" },
          showReadonlyHostname: true,
          pageIcon: { $icon: "ActiveSendIcon" },
        },
        children: [
          { path: "", reactId: "send-access", page: "SendAccessPage", data: {} },
          {
            path: "",
            outlet: "secondary",
            reactId: "send-access",
            page: "SendAccessExplainerPage",
            data: {},
          },
        ],
      },
      {
        path: "set-initial-password",
        reactId: "set-initial-password",
        page: "SetInitialPasswordPage",
        data: { maxWidth: "lg", pageIcon: { $icon: "LockIcon" } },
        canActivate: [{ family: "authGuard" }],
      },
      {
        path: "signup-link-expired",
        data: { pageIcon: { $icon: "ExpiredIcon" }, pageTitle: { key: "expiredLink" } },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          {
            path: "",
            reactId: "signup-link-expired",
            page: "SignupLinkExpiredPage",
            data: { loginRoute: "/login" },
          },
        ],
      },
      {
        path: "sso",
        data: {
          pageTitle: { key: "singleSignOn" },
          titleId: "enterpriseSingleSignOn",
          pageSubtitle: { key: "singleSignOnEnterOrgIdentifierText" },
          pageIcon: { $icon: "SsoKeyIcon" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "sso", page: "SsoPage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "2fa",
        reactId: "2fa",
        page: "TwoFactorAuthPage",
        data: {
          pageTitle: { key: "verifyYourIdentity" },
          pageIcon: null,
          reactComponentProviders: [
            {
              provide: {
                $ref: "TwoFactorAuthComponentCacheService",
                trail: "//2fa.reactComponentProviders[0].provide",
              },
              useClass: {
                $ref: "TwoFactorAuthComponentCacheService",
                trail: "//2fa.reactComponentProviders[0].useClass",
              },
            },
            {
              provide: {
                $ref: "TwoFactorAuthEmailComponentCacheService",
                trail: "//2fa.reactComponentProviders[1].provide",
              },
              useClass: {
                $ref: "TwoFactorAuthEmailComponentCacheService",
                trail: "//2fa.reactComponentProviders[1].useClass",
              },
            },
          ],
        },
        canActivate: [{ family: "unauthGuardFn" }, { family: "TwoFactorAuthGuard" }],
        children: [
          { path: "", layout: "TwoFactorAuthComponent" },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "lock",
        data: {
          pageTitle: { key: "yourVaultIsLockedV2" },
          pageIcon: { $icon: "LockIcon" },
          showReadonlyHostname: true,
        },
        canActivate: [{ family: "lockGuard" }],
        children: [{ path: "", reactId: "lock", page: "LockPage", data: {} }],
      },
      {
        path: "authentication-timeout",
        data: {
          pageIcon: { $icon: "ExpiredIcon" },
          pageTitle: { key: "authenticationTimeout" },
          titleId: "authenticationTimeout",
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          {
            path: "",
            reactId: "authentication-timeout",
            page: "AuthenticationTimeoutPage",
            data: {},
          },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "recover-2fa",
        data: {
          pageTitle: { key: "recoverAccountTwoStep" },
          titleId: "recoverAccountTwoStep",
          pageIcon: { $icon: "TwoFactorAuthAuthenticatorIcon" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "recover-2fa", page: "RecoverTwoFactorPage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "device-verification",
        data: {
          pageIcon: { $icon: "EmailCodeSentIcon" },
          pageTitle: { key: "verifyYourIdentity" },
          pageSubtitle: { key: "weDontRecognizeThisDevice" },
        },
        canActivate: [{ family: "unauthGuardFn" }, { family: "activeAuthGuard" }],
        children: [
          {
            path: "",
            reactId: "new-device-verification",
            page: "NewDeviceVerificationPage",
            data: {},
          },
        ],
      },
      {
        path: "accept-emergency",
        data: {
          pageTitle: { key: "emergencyAccess" },
          titleId: "acceptEmergency",
          doNotSaveUrl: false,
          pageIcon: { $icon: "VaultIcon" },
        },
        canActivate: [{ family: "deepLinkGuard" }],
        children: [
          {
            path: "",
            reactId: "accept-emergency",
            page: "AcceptEmergencyPage",
            data: {},
            providers: 1,
          },
        ],
      },
      {
        path: "recover-delete",
        data: {
          pageTitle: { key: "deleteAccount" },
          titleId: "deleteAccount",
          pageIcon: { $icon: "AccountWarning" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "recover-delete", page: "RecoverDeletePage", data: {} },
          {
            path: "",
            outlet: "environment-selector",
            reactId: "environment-selector",
            page: "EnvironmentSelectorPage",
            data: {},
          },
        ],
      },
      {
        path: "verify-recover-delete",
        data: {
          pageTitle: { key: "deleteAccount" },
          titleId: "deleteAccount",
          pageIcon: { $icon: "AccountWarning" },
        },
        canActivate: [{ family: "unauthGuardFn" }],
        children: [
          { path: "", reactId: "verify-recover-delete", page: "VerifyRecoverDeletePage", data: {} },
        ],
      },
      {
        path: "remove-password",
        reactId: "remove-password",
        page: "RemovePasswordPage",
        data: {
          pageTitle: { key: "verifyYourOrganization" },
          titleId: "verifyYourOrganization",
          pageIcon: { $icon: "LockIcon" },
        },
        canActivate: [{ family: "authGuard" }],
      },
      {
        path: "confirm-key-connector-domain",
        reactId: "confirm-key-connector-domain",
        page: "ConfirmKeyConnectorDomainPage",
        data: {
          pageTitle: { key: "verifyYourOrganization" },
          titleId: "verifyYourOrganization",
          pageIcon: { $icon: "DomainIcon" },
        },
      },
      {
        path: "trial-initiation",
        reactId: "trial-initiation",
        page: "CompleteTrialInitiationPage",
        data: { maxWidth: "3xl", pageIcon: { $icon: "BusinessWelcome" } },
        canActivate: [{ family: "unauthGuardFn" }],
        resolve: { pageTitle: { family: "freeTrialTextResolver" } },
      },
      {
        path: "secrets-manager-trial-initiation",
        reactId: "trial-initiation",
        page: "CompleteTrialInitiationPage",
        data: { maxWidth: "3xl", pageIcon: { $icon: "BusinessWelcome" } },
        canActivate: [{ family: "unauthGuardFn" }],
        resolve: { pageTitle: { family: "freeTrialTextResolver" } },
      },
      {
        path: "browser-extension-prompt",
        data: { pageIcon: { $icon: "BrowserExtensionIcon" } },
        children: [
          {
            path: "",
            reactId: "browser-extension-prompt",
            page: "BrowserExtensionPromptPage",
            data: {},
          },
          {
            path: "",
            outlet: "secondary",
            reactId: "browser-extension-prompt",
            page: "BrowserExtensionPromptInstallPage",
            data: {},
          },
        ],
      },
      {
        path: "premium/checkout/success",
        data: { titleId: "paymentSuccessful", pageIcon: null, doNotSaveUrl: true, maxWidth: "lg" },
        children: [
          {
            path: "",
            reactId: "premium-checkout-success",
            page: "PremiumCheckoutSuccessPage",
            data: {},
          },
        ],
      },
      {
        path: "change-password",
        reactId: "change-password",
        page: "ChangePasswordPage",
        data: { pageIcon: { $icon: "LockIcon" } },
        canActivate: [{ family: "authGuard" }],
      },
      {
        path: "setup-extension",
        data: { hideCardWrapper: true, pageIcon: null, maxWidth: "4xl" },
        children: [{ path: "", reactId: "setup-extension", page: "SetupExtensionPage", data: {} }],
      },
    ],
  },
  {
    path: "",
    layout: "UserLayoutComponent",
    canActivate: [{ family: "deepLinkGuard" }, { family: "authGuard" }],
    children: [
      {
        path: "vault",
        canActivate: [
          { family: "premiumInterestRedirectGuard" },
          { family: "setupExtensionRedirectGuard" },
        ],
        lazy: true,
        children: [
          {
            path: "",
            reactId: "vault-next",
            page: "VaultNextPage",
            data: {
              titleId: "vaults",
              vaultFilterScope: true,
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/.reactComponentProviders[0].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/.reactComponentProviders[1].provide",
                  },
                  useClass: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/.reactComponentProviders[1].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/.reactComponentProviders[2].provide",
                  },
                  useClass: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/.reactComponentProviders[2].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultItemsTransferService",
                    trail: "//vault/.reactComponentProviders[3].provide",
                  },
                  useClass: {
                    $ref: "DefaultVaultItemsTransferService",
                    trail: "//vault/.reactComponentProviders[3].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/.reactComponentProviders[4].provide",
                  },
                  useClass: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/.reactComponentProviders[4].useClass",
                  },
                },
                {
                  provide: { _desc: "ASSIGN_COLLECTIONS_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "AssignCollectionsWebDialogAdapter",
                    trail: "//vault/.reactComponentProviders[5].useClass",
                  },
                },
                {
                  provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "BulkDeleteDialogWebAdapter",
                    trail: "//vault/.reactComponentProviders[6].useClass",
                  },
                },
              ],
            },
            canActivate: [
              { family: "vaultFilterLegacyRedirectGuard" },
              { family: "vaultFilterRestoreGuard" },
            ],
            canMatch: [{ family: "canMatch$" }],
          },
          {
            path: "",
            reactId: "vault",
            page: "VaultPage",
            data: {
              titleId: "vaults",
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "RoutedVaultFilterService",
                    trail: "//vault/.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "RoutedVaultFilterService",
                    trail: "//vault/.reactComponentProviders[0].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "RoutedVaultFilterBridgeService",
                    trail: "//vault/.reactComponentProviders[1].provide",
                  },
                  useClass: {
                    $ref: "RoutedVaultFilterBridgeService",
                    trail: "//vault/.reactComponentProviders[1].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/.reactComponentProviders[2].provide",
                  },
                  useClass: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/.reactComponentProviders[2].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/.reactComponentProviders[3].provide",
                  },
                  useClass: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/.reactComponentProviders[3].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultItemsTransferService",
                    trail: "//vault/.reactComponentProviders[4].provide",
                  },
                  useClass: {
                    $ref: "DefaultVaultItemsTransferService",
                    trail: "//vault/.reactComponentProviders[4].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/.reactComponentProviders[5].provide",
                  },
                  useClass: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/.reactComponentProviders[5].useClass",
                  },
                },
                {
                  provide: { _desc: "ASSIGN_COLLECTIONS_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "AssignCollectionsWebDialogAdapter",
                    trail: "//vault/.reactComponentProviders[6].useClass",
                  },
                },
                {
                  provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "BulkDeleteDialogWebAdapter",
                    trail: "//vault/.reactComponentProviders[7].useClass",
                  },
                },
              ],
            },
            canActivate: [{ family: "vaultFilterLegacyRedirectGuard" }],
          },
          {
            path: ":vaultId",
            reactId: "vault-next",
            page: "VaultNextPage",
            data: {
              titleId: "vaults",
              vaultFilterScope: true,
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/:vaultId.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/:vaultId.reactComponentProviders[0].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/:vaultId.reactComponentProviders[1].provide",
                  },
                  useClass: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/:vaultId.reactComponentProviders[1].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/:vaultId.reactComponentProviders[2].provide",
                  },
                  useClass: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/:vaultId.reactComponentProviders[2].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultItemsTransferService",
                    trail: "//vault/:vaultId.reactComponentProviders[3].provide",
                  },
                  useClass: {
                    $ref: "DefaultVaultItemsTransferService",
                    trail: "//vault/:vaultId.reactComponentProviders[3].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/:vaultId.reactComponentProviders[4].provide",
                  },
                  useClass: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/:vaultId.reactComponentProviders[4].useClass",
                  },
                },
                {
                  provide: { _desc: "ASSIGN_COLLECTIONS_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "AssignCollectionsWebDialogAdapter",
                    trail: "//vault/:vaultId.reactComponentProviders[5].useClass",
                  },
                },
                {
                  provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "BulkDeleteDialogWebAdapter",
                    trail: "//vault/:vaultId.reactComponentProviders[6].useClass",
                  },
                },
              ],
            },
            canActivate: [
              { family: "canAccessFeature", args: ["vfo1-foundation", true, "/vault", false] },
              { family: "vaultScopeGuard" },
              { family: "vaultFilterRestoreGuard" },
            ],
          },
          {
            path: ":vaultId/my-items",
            reactId: "vault-next",
            page: "VaultNextPage",
            data: {
              collectionId: "my-items",
              titleId: "vaults",
              vaultFilterScope: true,
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "DefaultCipherFormConfigService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[0].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[1].provide",
                  },
                  useClass: {
                    $ref: "WebVaultItemActionsService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[1].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[2].provide",
                  },
                  useClass: {
                    $ref: "WebVaultPromptService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[2].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultItemsTransferService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[3].provide",
                  },
                  useClass: {
                    $ref: "DefaultVaultItemsTransferService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[3].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[4].provide",
                  },
                  useClass: {
                    $ref: "VaultBatchBarService",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[4].useClass",
                  },
                },
                {
                  provide: { _desc: "ASSIGN_COLLECTIONS_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "AssignCollectionsWebDialogAdapter",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[5].useClass",
                  },
                },
                {
                  provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "BulkDeleteDialogWebAdapter",
                    trail: "//vault/:vaultId/my-items.reactComponentProviders[6].useClass",
                  },
                },
              ],
            },
            canActivate: [
              { family: "canAccessFeature", args: ["vfo1-foundation", true, "/vault", false] },
              { family: "vaultScopeGuard" },
              { family: "vaultFilterRestoreGuard" },
            ],
          },
          {
            path: ":vaultId/shared-folders",
            reactId: "shared-folders",
            page: "SharedFoldersPage",
            data: { titleId: "sharedFolders" },
            canActivate: [
              { family: "canAccessFeature", args: ["vfo1-foundation", true, "/vault", false] },
              { family: "organizationVaultGuard" },
              { family: "vaultScopeGuard" },
            ],
          },
          {
            path: ":vaultId/shared-folders/:collectionId",
            reactId: "vault-next",
            page: "VaultNextPage",
            data: {
              titleId: "vaults",
              vaultFilterScope: true,
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "DefaultCipherFormConfigService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[0].provide",
                  },
                  useClass: {
                    $ref: "DefaultCipherFormConfigService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[0].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultItemActionsService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[1].provide",
                  },
                  useClass: {
                    $ref: "WebVaultItemActionsService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[1].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "WebVaultPromptService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[2].provide",
                  },
                  useClass: {
                    $ref: "WebVaultPromptService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[2].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultItemsTransferService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[3].provide",
                  },
                  useClass: {
                    $ref: "DefaultVaultItemsTransferService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[3].useClass",
                  },
                },
                {
                  provide: {
                    $ref: "VaultBatchBarService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[4].provide",
                  },
                  useClass: {
                    $ref: "VaultBatchBarService",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[4].useClass",
                  },
                },
                {
                  provide: { _desc: "ASSIGN_COLLECTIONS_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "AssignCollectionsWebDialogAdapter",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[5].useClass",
                  },
                },
                {
                  provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                  useClass: {
                    $ref: "BulkDeleteDialogWebAdapter",
                    trail:
                      "//vault/:vaultId/shared-folders/:collectionId.reactComponentProviders[6].useClass",
                  },
                },
              ],
            },
            canActivate: [
              { family: "canAccessFeature", args: ["vfo1-foundation", true, "/vault", false] },
              { family: "vaultScopeGuard" },
              { family: "vaultFilterRestoreGuard" },
            ],
          },
        ],
      },
      {
        path: "sends",
        reactId: "sends",
        page: "SendsPage",
        data: { titleId: "send" },
        canActivate: [
          {
            family: "organizationPolicyGuard",
            args: [
              "(userId, policyService, configService) => configService .getFeatureFlag$(feature_flag_enum_1.FeatureFlag.SendControls) .pipe((0, rxjs_1.switchMap)((sendControlsEnabled) => sendControlsEnabled ? policyService .policiesByType$(enums_1.PolicyType.SendControls, userId) .pipe((0, rxjs_1.map)((policies) => !(policies === null || policies === void 0 ? void 0 : policies.some((p) => { var _a; return ((_a = p.data) === null || _a === void 0 ? void 0 : _a.disableSend) === true; })))) : policyService .policyAppliesToUser$(enums_1.PolicyType.DisableSend, userId) .pipe((0, rxjs_1.map)((policyApplies) => !policyApplies))))",
            ],
          },
        ],
        canDeactivate: [{ family: "unsavedSendEditsGuard" }],
        providers: 2,
      },
      {
        path: "folders",
        reactId: "my-folders",
        page: "MyFoldersPage",
        data: { titleId: "myFolders" },
        canActivate: [{ family: "canAccessFeature", args: ["vfo1-foundation", true, "/vault"] }],
      },
      {
        path: "sm-landing",
        reactId: "sm-landing",
        page: "SmLandingPage",
        data: { titleId: "moreProductsFromBitwarden" },
      },
      {
        path: "request-sm-access",
        reactId: "request-sm-access",
        page: "RequestSmAccessPage",
        data: { titleId: "requestAccessToSecretsManager" },
      },
      {
        path: "create-organization",
        reactId: "create-organization",
        page: "CreateOrganizationPage",
        data: { titleId: "newOrganization" },
        canActivate: [{ family: "addPlanRedirectGuard" }],
      },
      {
        path: "settings",
        children: [
          { path: "", pathMatch: "full", redirectTo: "account" },
          {
            path: "account",
            reactId: "account",
            page: "AccountPage",
            data: { titleId: "myAccount" },
          },
          {
            path: "appearance",
            reactId: "appearance",
            page: "AppearancePage",
            data: { titleId: "appearance" },
          },
          {
            path: "security",
            lazy: true,
            children: [
              {
                path: "",
                reactId: "security",
                page: "SecurityPage",
                data: { titleId: "security" },
                children: [
                  { path: "", pathMatch: "full", redirectTo: "session-timeout" },
                  {
                    path: "session-timeout",
                    reactId: "session-timeout",
                    page: "SessionTimeoutPage",
                    data: { titleId: "sessionTimeoutHeader" },
                  },
                  {
                    path: "password",
                    reactId: "password",
                    page: "PasswordSettingsPage",
                    data: { titleId: "masterPassword" },
                  },
                  {
                    path: "two-factor",
                    reactId: "two-factor",
                    page: "TwoFactorSetupPage",
                    data: { titleId: "twoStepLogin" },
                  },
                  {
                    path: "security-keys",
                    reactId: "security-keys",
                    page: "SecurityKeysPage",
                    data: { titleId: "keys" },
                  },
                  {
                    path: "device-management",
                    layout: "DeviceManagementComponent",
                    data: { titleId: "devices" },
                  },
                ],
              },
            ],
          },
          {
            path: "data-recovery",
            reactId: "data-recovery",
            page: "DataRecoveryPage",
            data: { titleId: "troubleshooting" },
          },
          {
            path: "domain-rules",
            reactId: "domain-rules",
            page: "DomainRulesPage",
            data: { titleId: "domainRules" },
          },
          {
            path: "add-plan",
            reactId: "create-organization",
            page: "AddPlanPage",
            data: { titleId: "addPlan" },
          },
          {
            path: "subscription",
            lazy: true,
            children: [
              {
                path: "",
                reactId: "subscription-shell",
                page: "SubscriptionShellPage",
                data: { titleId: "subscription" },
                children: [
                  { path: "", pathMatch: "full", redirectTo: "user-subscription" },
                  {
                    path: "user-subscription",
                    reactId: "self-hosted-subscription",
                    page: "SelfHostedAccountSubscriptionPage",
                    data: { titleId: "premiumMembership" },
                    canActivate: [{ family: "hasPremiumPersonallyGuard" }],
                    canMatch: [{ family: "isSelfHosted" }],
                  },
                  {
                    path: "user-subscription",
                    reactId: "cloud-subscription",
                    page: "CloudHostedAccountSubscriptionPage",
                    data: { titleId: "premiumMembership" },
                  },
                  {
                    path: "premium",
                    reactId: "self-hosted-premium",
                    page: "SelfHostedPremiumPage",
                    data: { titleId: "goPremium" },
                    canMatch: [{ family: "isSelfHosted" }],
                  },
                  {
                    path: "premium",
                    reactId: "cloud-premium",
                    page: "CloudHostedPremiumPage",
                    data: { titleId: "goPremium" },
                  },
                  {
                    path: "payment-details",
                    reactId: "payment-details",
                    page: "AccountPaymentDetailsPage",
                    data: { titleId: "paymentDetails" },
                  },
                  {
                    path: "billing-history",
                    reactId: "billing-history",
                    page: "BillingHistoryViewPage",
                    data: { titleId: "billingHistory" },
                  },
                ],
              },
            ],
          },
          {
            path: "emergency-access",
            children: [
              {
                path: "",
                reactId: "emergency-access",
                page: "EmergencyAccessPage",
                data: { titleId: "emergencyAccess" },
                canActivate: [
                  {
                    family: "organizationPolicyGuard",
                    args: [
                      "function canAccessEmergencyAccess(userId, policyService) { return policyService .policyAppliesToUser$(enums_1.PolicyType.AutomaticUserConfirmation, userId) .pipe((0, rxjs_1.map)((policyAppliesToUser) => !policyAppliesToUser)); }",
                    ],
                  },
                ],
              },
              {
                path: ":id",
                reactId: "emergency-access",
                page: "EmergencyAccessViewPage",
                data: {
                  titleId: "emergencyAccess",
                  reactComponentProviders: [
                    {
                      provide: {
                        $ref: "CipherFormConfigService",
                        trail: "//settings/emergency-access/:id.reactComponentProviders[0].provide",
                      },
                      useClass: {
                        $ref: "DefaultCipherFormConfigService",
                        trail:
                          "//settings/emergency-access/:id.reactComponentProviders[0].useClass",
                      },
                      deps: [],
                    },
                  ],
                },
                canActivate: [
                  {
                    family: "organizationPolicyGuard",
                    args: [
                      "function canAccessEmergencyAccess(userId, policyService) { return policyService .policyAppliesToUser$(enums_1.PolicyType.AutomaticUserConfirmation, userId) .pipe((0, rxjs_1.map)((policyAppliesToUser) => !policyAppliesToUser)); }",
                    ],
                  },
                ],
              },
            ],
          },
          {
            path: "sponsored-families",
            reactId: "sponsored-families",
            page: "SponsoredFamiliesPage",
            data: { titleId: "sponsoredFamilies" },
          },
          {
            path: "export",
            reactId: "vault-export",
            page: "ExportPage",
            data: { titleId: "exportNoun" },
            canActivate: [{ family: "canAccessFeature", args: ["vfo1-foundation"] }],
          },
        ],
      },
      {
        path: "tools",
        canActivate: [{ family: "authGuard" }],
        children: [
          { path: "", pathMatch: "full", redirectTo: "generator" },
          {
            path: "import/:importType",
            reactId: "import",
            page: "ImportControlsPage",
            data: { titleId: "importNoun" },
            canActivate: [{ family: "canActivateImportType", args: ["/tools/import"] }],
            canMatch: [
              {
                family: "anonymous",
                source:
                  "() => (0, core_1.inject)(config_service_1.ConfigService) .getFeatureFlag$(feature_flag_enum_1.FeatureFlag.ImportUpgrade) .pipe((0, rxjs_1.map)((flagValue) => flagValue === true))",
              },
            ],
            providers: 7,
          },
          {
            path: "import",
            reactId: "import",
            page: "ImportSourcePage",
            data: { titleId: "importNoun" },
            canMatch: [
              {
                family: "anonymous",
                source:
                  "() => (0, core_1.inject)(config_service_1.ConfigService) .getFeatureFlag$(feature_flag_enum_1.FeatureFlag.ImportUpgrade) .pipe((0, rxjs_1.map)((flagValue) => flagValue === true))",
              },
            ],
          },
          {
            path: "import",
            reactId: "import",
            page: "LegacyImportPage",
            data: { titleId: "importNoun" },
            providers: 6,
          },
          {
            path: "export",
            reactId: "vault-export",
            page: "ExportPage",
            data: { titleId: "exportNoun" },
            canActivate: [{ family: "vfo1ConditionalRedirect" }],
          },
          {
            path: "generator",
            reactId: "generator",
            page: "GeneratorPage",
            data: { titleId: "generator" },
          },
        ],
      },
      {
        path: "reports/breach-report",
        reactId: "reports",
        page: "BreachReportPage",
        data: { titleId: "dataBreachReport" },
        providers: 4,
      },
      {
        path: "reports/reused-passwords-report",
        reactId: "reports",
        page: "ReusedPasswordsReportPage",
        data: { titleId: "reusedPasswordsReport" },
        canActivate: [{ family: "hasPremiumGuard" }],
        providers: 4,
      },
      {
        path: "reports/weak-passwords-report",
        reactId: "reports",
        page: "WeakPasswordsReportPage",
        data: { titleId: "weakPasswordsReport" },
        canActivate: [{ family: "hasPremiumGuard" }],
        providers: 4,
      },
      {
        path: "reports/exposed-passwords-report",
        reactId: "reports",
        page: "ExposedPasswordsReportPage",
        data: { titleId: "exposedPasswordsReport" },
        canActivate: [{ family: "hasPremiumGuard" }],
        providers: 4,
      },
      {
        path: "reports/unsecured-websites-report",
        reactId: "reports",
        page: "UnsecuredWebsitesReportPage",
        data: { titleId: "unsecuredWebsitesReport" },
        canActivate: [{ family: "hasPremiumGuard" }],
        providers: 4,
      },
      {
        path: "reports/inactive-two-factor-report",
        reactId: "reports",
        page: "InactiveTwoFactorReportPage",
        data: { titleId: "inactive2faReport" },
        canActivate: [{ family: "hasPremiumGuard" }],
        providers: 4,
      },
      {
        path: "reports/passkey-report",
        reactId: "reports",
        page: "PasskeyReportPage",
        data: { titleId: "passkeyLoginReport" },
        canActivate: [
          { family: "hasPremiumGuard" },
          {
            family: "canAccessFeature",
            args: ["inno-passkey-directory-report", true, "/reports", false],
          },
        ],
        providers: 4,
      },
      {
        path: "reports",
        pathMatch: "full",
        reactId: "reports",
        page: "PersonalReportsHomePage",
        data: { titleId: "reports" },
        providers: 4,
      },
      {
        path: "reports",
        lazy: true,
        children: [
          {
            path: "",
            layout: "ReportsLayoutComponent",
            canActivate: [{ family: "authGuard" }],
            children: [
              {
                path: "",
                pathMatch: "full",
                layout: "ReportsHomeComponent",
                data: { titleId: "reports", homepage: true },
              },
              {
                path: "breach-report",
                layout: "BreachReportComponent",
                data: { titleId: "dataBreachReport" },
              },
              {
                path: "reused-passwords-report",
                layout: "ReusedPasswordsReportComponent",
                data: { titleId: "reusedPasswordsReport" },
                canActivate: [{ family: "hasPremiumGuard" }],
              },
              {
                path: "unsecured-websites-report",
                layout: "UnsecuredWebsitesReportComponent",
                data: { titleId: "unsecuredWebsitesReport" },
                canActivate: [{ family: "hasPremiumGuard" }],
              },
              {
                path: "weak-passwords-report",
                layout: "WeakPasswordsReportComponent",
                data: { titleId: "weakPasswordsReport" },
                canActivate: [{ family: "hasPremiumGuard" }],
              },
              {
                path: "exposed-passwords-report",
                layout: "ExposedPasswordsReportComponent",
                data: { titleId: "exposedPasswordsReport" },
                canActivate: [{ family: "hasPremiumGuard" }],
              },
              {
                path: "inactive-two-factor-report",
                layout: "InactiveTwoFactorReportComponent",
                data: { titleId: "inactive2faReport" },
                canActivate: [{ family: "hasPremiumGuard" }],
              },
              {
                path: "passkey-report",
                layout: "PasskeyReportComponent",
                data: { titleId: "passkeyLoginReport" },
                canActivate: [
                  { family: "hasPremiumGuard" },
                  {
                    family: "canAccessFeature",
                    args: ["inno-passkey-directory-report", true, "/reports", false],
                  },
                ],
              },
            ],
          },
        ],
      },
      {
        path: "setup/families-for-enterprise",
        reactId: "families-for-enterprise-setup",
        page: "FamiliesForEnterpriseSetupPage",
        data: {},
        resolve: { title: { family: "sponsoredFamiliesTitleResolver" } },
      },
    ],
  },
  {
    path: "organizations",
    lazy: true,
    children: [
      {
        path: ":organizationId",
        layout: "OrganizationLayoutComponent",
        canActivate: [
          { family: "deepLinkGuard" },
          { family: "authGuard" },
          {
            family: "organizationPermissionsGuard",
            args: [
              "function canAccessOrgAdmin(org) { // Admin console can only be accessed by Owners for disabled organizations if (!org.enabled && !org.isOwner) { return false; } return (canAccessMembersTab(org) || canAccessGroupsTab(org) || canAccessReportingTab(org) || canAccessBillingTab(org) || canAccessSettingsTab(org) || canAccessVaultTab(org) || canAccessAccessRulesTab(org) || canAccessRotationTab(org)); }",
            ],
          },
        ],
        children: [
          {
            path: "",
            pathMatch: "full",
            canActivate: [
              {
                family: "organizationRedirectGuard",
                args: [
                  'function getOrganizationRoute(organization) { if ((0, organization_service_abstraction_1.canAccessVaultTab)(organization)) { return "vault"; } if ((0, organization_service_abstraction_1.canAccessMembersTab)(organization)) { return "members"; } if ((0, organization_service_abstraction_1.canAccessGroupsTab)(organization)) { return "groups"; } if ((0, organization_service_abstraction_1.canAccessReportingTab)(organization)) { return "reporting"; } if ((0, organization_service_abstraction_1.canAccessSettingsTab)(organization)) { return "settings"; } // Unprovided in OSS-only builds, which mount no PAM pages. Annotated because `inject` infers // `unknown` from a SafeInjectionToken. const pamRoute = (0, core_1.inject)(pam_org_admin_route_token_1.PAM_ORG_ADMIN_ROUTE, { optional: true }); if (pamRoute != null && ((0, organization_service_abstraction_1.canAccessAccessRulesTab)(organization) || (0, organization_service_abstraction_1.canAccessRotationTab)(organization))) { return pamRoute; } return undefined; }',
                ],
              },
            ],
          },
          {
            path: "vault",
            lazy: true,
            children: [
              {
                path: "",
                reactId: "organization-vault",
                page: "OrgVaultPage",
                data: {
                  titleId: "vaults",
                  reactComponentProviders: [
                    {
                      provide: {
                        $ref: "RoutedVaultFilterService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[0].provide",
                      },
                      useClass: {
                        $ref: "RoutedVaultFilterService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[0].useClass",
                      },
                    },
                    {
                      provide: {
                        $ref: "RoutedVaultFilterBridgeService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[1].provide",
                      },
                      useClass: {
                        $ref: "RoutedVaultFilterBridgeService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[1].useClass",
                      },
                    },
                    {
                      provide: {
                        $ref: "CipherFormConfigService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[2].provide",
                      },
                      useClass: {
                        $ref: "AdminConsoleCipherFormConfigService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[2].useClass",
                      },
                    },
                    {
                      provide: {
                        $ref: "VaultCollectionService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[3].provide",
                      },
                      useClass: {
                        $ref: "DefaultVaultCollectionService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[3].useClass",
                      },
                    },
                    {
                      provide: {
                        $ref: "VaultBatchBarService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[4].provide",
                      },
                      useClass: {
                        $ref: "VaultBatchBarService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[4].useClass",
                      },
                    },
                    {
                      provide: {
                        $ref: "VaultFilterService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[5].provide",
                      },
                      useClass: {
                        $ref: "VaultFilterService",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[5].useClass",
                      },
                    },
                    {
                      provide: {
                        _desc: "ASSIGN_COLLECTIONS_DIALOG",
                        ngMetadataName: "InjectionToken",
                      },
                      useClass: {
                        $ref: "AssignCollectionsWebDialogAdapter",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[6].useClass",
                      },
                    },
                    {
                      provide: { _desc: "BULK_DELETE_DIALOG", ngMetadataName: "InjectionToken" },
                      useClass: {
                        $ref: "BulkDeleteDialogWebAdapter",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[7].useClass",
                      },
                    },
                    {
                      provide: {
                        _desc: "BULK_EDIT_COLLECTION_ACCESS_DIALOG",
                        ngMetadataName: "InjectionToken",
                      },
                      useClass: {
                        $ref: "BulkEditCollectionAccessWebDialogAdapter",
                        trail:
                          "/organizations/:organizationId/vault/.reactComponentProviders[8].useClass",
                      },
                    },
                  ],
                },
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: ["function canAccessVaultTab(org) { return org.canViewAllCollections; }"],
                  },
                ],
              },
            ],
          },
          {
            path: "settings",
            lazy: true,
            children: [
              {
                path: "",
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: [
                      "function canAccessSettingsTab(org) { return (org.isOwner || org.canManagePolicies || org.canManageSso || org.canManageScim || org.canAccessImport || org.canAccessExport || org.canManageDeviceApprovals); }",
                    ],
                  },
                ],
                children: [
                  {
                    path: "",
                    pathMatch: "full",
                    canActivate: [
                      {
                        family: "organizationRedirectGuard",
                        args: [
                          'function getSettingsRoute(organization) { if (organization.isOwner) { return "account"; } if (organization.canManagePolicies) { return "policies"; } if (organization.canAccessImport) { return ["tools", "import"]; } if (organization.canManageSso) { return "sso"; } if (organization.canManageScim) { return "scim"; } if (organization.canManageDeviceApprovals) { return "device-approvals"; } return "/"; }',
                        ],
                      },
                    ],
                  },
                  {
                    path: "account",
                    reactId: "organization-account",
                    page: "OrganizationAccountPage",
                    data: { titleId: "organizationInfo" },
                    canActivate: [
                      { family: "organizationPermissionsGuard", args: ["(o) => o.isOwner"] },
                    ],
                  },
                  {
                    path: "two-factor",
                    reactId: "organization-two-factor",
                    page: "OrganizationTwoFactorSetupPage",
                    data: { titleId: "twoStepLogin" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(o) => o.use2fa && o.isOwner"],
                      },
                    ],
                  },
                  {
                    path: "policies",
                    reactId: "organization-policies",
                    page: "PoliciesPage",
                    data: { titleId: "policies" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(org) => org.canManagePolicies"],
                      },
                    ],
                    canDeactivate: [{ family: "PoliciesDeactivateGuard" }],
                  },
                  {
                    path: "tools",
                    children: [
                      {
                        path: "import",
                        reactId: "import",
                        page: "OrganizationImportSourcePage",
                        data: { titleId: "importNoun" },
                        canActivate: [
                          {
                            family: "organizationPermissionsGuard",
                            args: ["(org) => org.canAccessImport"],
                          },
                        ],
                        canMatch: [
                          {
                            family: "anonymous",
                            source:
                              "() => (0, core_1.inject)(config_service_1.ConfigService) .getFeatureFlag$(feature_flag_enum_1.FeatureFlag.ImportUpgrade) .pipe((0, rxjs_1.map)((flagValue) => flagValue === true))",
                          },
                        ],
                      },
                      {
                        path: "import",
                        reactId: "import",
                        page: "LegacyOrganizationImportPage",
                        data: { titleId: "importNoun" },
                        canActivate: [
                          {
                            family: "organizationPermissionsGuard",
                            args: ["(org) => org.canAccessImport"],
                          },
                        ],
                        providers: 7,
                      },
                      {
                        path: "export",
                        reactId: "vault-export",
                        page: "OrganizationExportPage",
                        data: { titleId: "exportNoun" },
                        canActivate: [
                          {
                            family: "organizationPermissionsGuard",
                            args: ["(org) => org.canAccessExport"],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            path: "members",
            lazy: true,
            children: [
              {
                path: "",
                reactId: "organization-members",
                page: "MembersPage",
                data: { titleId: "members" },
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: [
                      "function canAccessMembersTab(org) { return org.canManageUsers || org.canManageUsersPassword; }",
                    ],
                  },
                ],
                providers: 2,
              },
              {
                path: "sponsored-families",
                layout: "FreeBitwardenFamiliesComponent",
                data: { titleId: "sponsoredFamilies" },
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: [
                      "function canAccessMembersTab(org) { return org.canManageUsers || org.canManageUsersPassword; }",
                    ],
                  },
                  { family: "canAccessSponsoredFamilies" },
                ],
              },
            ],
          },
          {
            path: "groups",
            reactId: "organization-groups",
            page: "GroupsPage",
            data: { titleId: "groups" },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: ["function canAccessGroupsTab(org) { return org.canManageGroups; }"],
              },
            ],
          },
          {
            path: "reporting",
            lazy: true,
            children: [
              {
                path: "",
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: [
                      "function canAccessReportingTab(org) { return org.canAccessReports || org.canAccessEventLogs; }",
                    ],
                  },
                ],
                children: [
                  {
                    path: "",
                    pathMatch: "full",
                    canActivate: [
                      {
                        family: "organizationRedirectGuard",
                        args: [
                          'function getReportRoute(organization) { if (organization.canAccessEventLogs) { return "events"; } if (organization.canAccessReports) { return "reports"; } return undefined; }',
                        ],
                      },
                    ],
                  },
                  {
                    path: "reports/exposed-passwords-report",
                    reactId: "reports",
                    page: "OrganizationReportPage",
                    wraps: {
                      page: "ExposedPasswordsReportPage",
                      logTag: "ExposedPasswordsOrganizationReport",
                    },
                    data: {
                      titleId: "exposedPasswordsReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/exposed-passwords-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                    ],
                  },
                  {
                    path: "reports/inactive-two-factor-report",
                    reactId: "reports",
                    page: "OrganizationReportPage",
                    wraps: {
                      page: "InactiveTwoFactorReportPage",
                      logTag: "InactiveTwoFactorOrganizationReport",
                    },
                    data: {
                      titleId: "inactive2faReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/inactive-two-factor-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                    ],
                  },
                  {
                    path: "reports/reused-passwords-report",
                    reactId: "reports",
                    page: "OrganizationReportPage",
                    wraps: {
                      page: "ReusedPasswordsReportPage",
                      logTag: "ReusedPasswordsOrganizationReport",
                    },
                    data: {
                      titleId: "reusedPasswordsReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/reused-passwords-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                    ],
                  },
                  {
                    path: "reports/unsecured-websites-report",
                    reactId: "reports",
                    page: "OrganizationReportPage",
                    wraps: {
                      page: "UnsecuredWebsitesReportPage",
                      logTag: "UnsecuredWebsitesOrganizationReport",
                    },
                    data: {
                      titleId: "unsecuredWebsitesReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/unsecured-websites-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                    ],
                  },
                  {
                    path: "reports/weak-passwords-report",
                    reactId: "reports",
                    page: "OrganizationReportPage",
                    wraps: { page: "WeakPasswordsReportPage", logTag: "WeakPasswordsReport" },
                    data: {
                      titleId: "weakPasswordsReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/weak-passwords-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                    ],
                  },
                  {
                    path: "reports/passkey-report",
                    reactId: "reports",
                    page: "OrganizationPasskeyReportPage",
                    data: {
                      titleId: "passkeyLoginReport",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports/passkey-report.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [
                      { family: "organizationPermissionsGuard" },
                      { family: "isPaidOrgGuard" },
                      {
                        family: "canAccessFeature",
                        args: ["inno-passkey-directory-report", true, "../reports", false],
                      },
                    ],
                  },
                  {
                    path: "reports",
                    pathMatch: "full",
                    reactId: "reports",
                    page: "OrganizationReportsHomePage",
                    data: {
                      titleId: "reports",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "CipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[1].provide",
                          },
                          useClass: {
                            $ref: "AdminConsoleCipherFormConfigService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[1].useClass",
                          },
                          deps: [],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[2].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[2].useClass",
                          },
                          deps: [
                            {
                              $ref: "ActivatedRoute",
                              trail:
                                "/organizations/:organizationId/reporting//reports.reactComponentProviders[2].deps[0]",
                            },
                          ],
                        },
                        {
                          provide: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[3].provide",
                          },
                          useClass: {
                            $ref: "RoutedVaultFilterBridgeService",
                            trail:
                              "/organizations/:organizationId/reporting//reports.reactComponentProviders[3].useClass",
                          },
                          deps: [
                            {
                              $ref: "_Router",
                              trail:
                                "/organizations/:organizationId/reporting//reports.reactComponentProviders[3].deps[0]",
                            },
                            {
                              $ref: "RoutedVaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports.reactComponentProviders[3].deps[1]",
                            },
                            {
                              $ref: "VaultFilterService",
                              trail:
                                "/organizations/:organizationId/reporting//reports.reactComponentProviders[3].deps[2]",
                            },
                          ],
                        },
                      ],
                    },
                    canActivate: [{ family: "organizationPermissionsGuard" }],
                  },
                  {
                    path: "reports",
                    layout: "ReportsHomeComponent",
                    data: { titleId: "reports" },
                    canActivate: [{ family: "organizationPermissionsGuard" }],
                    children: [
                      {
                        path: "exposed-passwords-report",
                        layout: "ExposedPasswordsReportComponent",
                        data: { titleId: "exposedPasswordsReport" },
                        canActivate: [{ family: "isPaidOrgGuard" }],
                      },
                      {
                        path: "inactive-two-factor-report",
                        layout: "InactiveTwoFactorReportComponent",
                        data: { titleId: "inactive2faReport" },
                        canActivate: [{ family: "isPaidOrgGuard" }],
                      },
                      {
                        path: "reused-passwords-report",
                        layout: "ReusedPasswordsReportComponent",
                        data: { titleId: "reusedPasswordsReport" },
                        canActivate: [{ family: "isPaidOrgGuard" }],
                      },
                      {
                        path: "unsecured-websites-report",
                        layout: "UnsecuredWebsitesReportComponent",
                        data: { titleId: "unsecuredWebsitesReport" },
                        canActivate: [{ family: "isPaidOrgGuard" }],
                      },
                      {
                        path: "weak-passwords-report",
                        layout: "WeakPasswordsReportComponent",
                        data: { titleId: "weakPasswordsReport" },
                        canActivate: [{ family: "isPaidOrgGuard" }],
                      },
                      {
                        path: "passkey-report",
                        layout: "OrgPasskeyReportComponent",
                        data: { titleId: "passkeyLoginReport" },
                        canActivate: [
                          { family: "isPaidOrgGuard" },
                          {
                            family: "canAccessFeature",
                            args: ["inno-passkey-directory-report", true, "../reports", false],
                          },
                        ],
                      },
                    ],
                  },
                  {
                    path: "events",
                    reactId: "reports",
                    page: "OrganizationEventsPage",
                    data: { titleId: "eventLogs" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(org) => org.canAccessEventLogs || org.isOwner"],
                      },
                    ],
                  },
                  {
                    path: "events",
                    layout: "EventsComponent",
                    data: { titleId: "eventLogs" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(org) => org.canAccessEventLogs || org.isOwner"],
                      },
                    ],
                  },
                ],
              },
            ],
          },
          {
            path: "billing",
            lazy: true,
            children: [
              {
                path: "",
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: ["function canAccessBillingTab(org) { return org.isOwner; }"],
                  },
                ],
                children: [
                  { path: "", pathMatch: "full", redirectTo: "subscription" },
                  {
                    path: "subscription",
                    reactId: "organization-cloud-subscription",
                    page: "OrganizationCloudSubscriptionPage",
                    data: { titleId: "subscription" },
                  },
                  {
                    path: "payment-details",
                    reactId: "organization-payment-details",
                    page: "OrganizationPaymentDetailsPage",
                    data: { titleId: "paymentDetails" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(org) => org.canEditPaymentMethods"],
                      },
                      { family: "organizationIsUnmanaged" },
                    ],
                  },
                  {
                    path: "history",
                    reactId: "organization-billing-history",
                    page: "OrganizationBillingHistoryPage",
                    data: { titleId: "billingHistory" },
                    canActivate: [
                      {
                        family: "organizationPermissionsGuard",
                        args: ["(org) => org.canViewBillingHistory"],
                      },
                      { family: "organizationIsUnmanaged" },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  {
    path: "organizations/:organizationId",
    layout: "OrganizationLayoutComponent",
    canActivate: [
      { family: "deepLinkGuard" },
      { family: "authGuard" },
      { family: "organizationPermissionsGuard" },
    ],
    children: [
      {
        path: "settings",
        canActivate: [
          {
            family: "organizationPermissionsGuard",
            args: [
              "function canAccessSettingsTab(org) { return (org.isOwner || org.canManagePolicies || org.canManageSso || org.canManageScim || org.canAccessImport || org.canAccessExport || org.canManageDeviceApprovals); }",
            ],
          },
        ],
        children: [
          {
            path: "domain-verification",
            reactId: "organization-domain-verification",
            page: "DomainVerificationPage",
            data: { titleId: "claimedDomains" },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: ["(org) => org.canManageDomainVerification"],
              },
            ],
          },
          {
            path: "sso",
            reactId: "organization-sso",
            page: "SsoManagePage",
            data: { titleId: "singleSignOn" },
            canActivate: [
              { family: "organizationPermissionsGuard", args: ["(org) => org.canManageSso"] },
            ],
          },
          {
            path: "scim",
            reactId: "organization-scim",
            page: "ScimPage",
            data: { titleId: "scimV2" },
            canActivate: [
              { family: "organizationPermissionsGuard", args: ["(org) => org.canManageScim"] },
            ],
          },
          {
            path: "device-approvals",
            reactId: "organization-device-approvals",
            page: "DeviceApprovalsPage",
            data: {
              titleId: "deviceApprovals",
              reactComponentProviders: [
                {
                  provide: {
                    $ref: "OrganizationAuthRequestApiService",
                    trail:
                      "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[0].provide",
                  },
                  deps: [
                    {
                      $ref: "ApiService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[0].deps[0]",
                    },
                  ],
                },
                {
                  provide: {
                    $ref: "OrganizationAuthRequestService",
                    trail:
                      "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].provide",
                  },
                  deps: [
                    {
                      $ref: "OrganizationAuthRequestApiService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[0]",
                    },
                    {
                      $ref: "KeyService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[1]",
                    },
                    {
                      $ref: "LegacyCompatKeyService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[2]",
                    },
                    {
                      $ref: "EncryptService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[3]",
                    },
                    {
                      $ref: "OrganizationUserApiService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[4]",
                    },
                    {
                      $ref: "AccountService",
                      trail:
                        "/organizations/:organizationId/settings/device-approvals.reactComponentProviders[1].deps[5]",
                    },
                  ],
                },
              ],
            },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: ["(org) => org.canManageDeviceApprovals"],
              },
            ],
          },
        ],
      },
      {
        path: "reporting/reports",
        canActivate: [
          { family: "authGuard" },
          { family: "organizationPermissionsGuard", args: ["(org) => org.canAccessReports"] },
        ],
        children: [
          {
            path: "member-access-report",
            reactId: "organization-member-access-report",
            page: "MemberAccessReportPage",
            data: { titleId: "memberAccessReport" },
            canActivate: [{ family: "isEnterpriseOrgGuard" }],
          },
        ],
      },
      {
        path: "access-intelligence",
        canActivate: [
          {
            family: "organizationPermissionsGuard",
            args: [
              "function canAccessAccessIntelligence(org) { return org.canUseAccessIntelligence && org.canAccessReports; }",
            ],
          },
        ],
        lazy: true,
        children: [
          {
            path: "",
            reactId: "access-intelligence-v2",
            page: "AccessIntelligencePage",
            data: { titleId: "accessIntelligence" },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: [
                  "function canAccessAccessIntelligence(org) { return org.canUseAccessIntelligence && org.canAccessReports; }",
                ],
              },
            ],
            canMatch: [{ family: "canMatch$" }],
            providers: 12,
          },
          {
            path: "",
            reactId: "access-intelligence-v1",
            page: "RiskInsightsPage",
            data: { titleId: "accessIntelligence" },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: [
                  "function canAccessAccessIntelligence(org) { return org.canUseAccessIntelligence && org.canAccessReports; }",
                ],
              },
            ],
            providers: 11,
          },
          { path: "risk-insights", pathMatch: "full", redirectTo: "" },
        ],
      },
      {
        path: "integrations",
        canActivate: [
          { family: "organizationPermissionsGuard", args: ["(org) => org.canAccessIntegrations"] },
        ],
        lazy: true,
        children: [
          {
            path: "",
            reactId: "organization-integrations",
            page: "AdminConsoleIntegrationsPage",
            data: { titleId: "integrations" },
            canActivate: [
              {
                family: "organizationPermissionsGuard",
                args: ["(org) => org.canAccessIntegrations"],
              },
            ],
            resolve: { integrations: { family: "OrganizationIntegrationsResolver" } },
            providers: 1,
            children: [
              { path: "", pathMatch: "full", redirectTo: "single-sign-on" },
              {
                path: "single-sign-on",
                reactId: "organization-integrations",
                page: "SingleSignOnPage",
                data: {},
              },
              {
                path: "user-provisioning",
                reactId: "organization-integrations",
                page: "UserProvisioningPage",
                data: {},
              },
              {
                path: "event-management",
                reactId: "organization-integrations",
                page: "EventManagementPage",
                data: {},
              },
              {
                path: "device-management",
                reactId: "organization-integrations",
                page: "DeviceManagementPage",
                data: {},
              },
            ],
          },
        ],
      },
      {
        path: "pam",
        lazy: true,
        children: [
          {
            path: "",
            canActivate: [{ family: "canAccessFeature", args: ["pm-37044-pam-v-0"] }],
            children: [
              { path: "", pathMatch: "full", redirectTo: "access-rules" },
              {
                path: "access-rules",
                canActivate: [
                  {
                    family: "organizationPermissionsGuard",
                    args: ["(org) => org.canManageAccessRules"],
                  },
                ],
                children: [
                  {
                    path: "",
                    reactId: "organization-pam-access-rules",
                    page: "AccessRulesPage",
                    data: {
                      titleId: "pamAccessRules",
                      reactComponentProviders: [
                        {
                          provide: {
                            $ref: "AccessRulesService",
                            trail:
                              "/organizations/:organizationId/pam//access-rules/.reactComponentProviders[0].provide",
                          },
                          useClass: {
                            $ref: "AccessRulesService",
                            trail:
                              "/organizations/:organizationId/pam//access-rules/.reactComponentProviders[0].useClass",
                          },
                          deps: [],
                        },
                      ],
                    },
                  },
                  {
                    path: "new",
                    reactId: "organization-pam-access-rule-edit",
                    page: "AccessRuleEditPage",
                    data: { titleId: "pamAccessRuleCreateTitle" },
                    canDeactivate: [{ family: "unsavedChangesDialogGuard" }],
                  },
                  {
                    path: ":accessRuleId",
                    reactId: "organization-pam-access-rule-edit",
                    page: "AccessRuleEditPage",
                    data: { titleId: "pamAccessRuleEditTitle" },
                    canDeactivate: [{ family: "unsavedChangesDialogGuard" }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ],
  },
  { path: "**", redirectTo: "" },
];
