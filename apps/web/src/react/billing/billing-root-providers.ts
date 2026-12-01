import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import {
  BillingAccountProfileStateService,
  OrganizationBillingServiceAbstraction,
} from "@bitwarden/common/billing/abstractions";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { GovModeService } from "@bitwarden/common/platform/abstractions/gov-mode.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { ToastService } from "@bitwarden/components/toast/toast.service";
// eslint-disable-next-line no-restricted-imports
import { EncryptService, LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { LogService as LoggingLogService } from "@bitwarden/logging";

import { AccountBillingClient } from "../../app/billing/clients/account-billing.client";
import { InvoicePreviewClient } from "../../app/billing/clients/invoice-preview.client";
import { PreviewInvoiceClient } from "../../app/billing/clients/preview-invoice.client";
import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";
import { SubscriptionPreviewClient } from "../../app/billing/clients/subscription-preview.client";
import { PremiumSubscriptionRoutingService } from "../../app/billing/individual/services/premium-subscription-routing.service";
import { PremiumOrgUpgradeService } from "../../app/billing/individual/upgrade/premium-org-upgrade-payment/services/premium-org-upgrade.service";
import { UpgradePaymentService } from "../../app/billing/individual/upgrade/upgrade-payment/services/upgrade-payment.service";
import { OrganizationSubscriptionDataService } from "../../app/billing/organizations/organization-subscription-data.service";
import { BillingNotificationService } from "../../app/billing/services/billing-notification.service";
import { BraintreeService } from "../../app/billing/services/braintree.service";
import { FreeFamiliesPolicyService } from "../../app/billing/services/free-families-policy.service";
import { InvoicePreviewService } from "../../app/billing/services/invoice-preview.service";
import { PlanCardService } from "../../app/billing/services/plan-card.service";
import { PricingSummaryService } from "../../app/billing/services/pricing-summary.service";
import { StripeService } from "../../app/billing/services/stripe.service";
import { SubscriptionDiscountService } from "../../app/billing/services/subscription-discount.service";
import { SubscriptionPreviewService } from "../../app/billing/services/subscription-preview.service";
import { TrialBillingStepService } from "../../app/billing/trial-initiation/trial-billing-step/trial-billing-step.service";
import type { ScopedClassProvider } from "../shell-flip/route-scopes/container-scope";

/**
 * Billing clients and services that Angular's root injector used to create on first use
 * (`providedIn: "root"`, or `BillingServicesModule`). The React billing pages and dialogs resolve
 * them with `useService`, so the container must own them. Constructor-injected classes list their
 * `deps`; `inject()` classes list none (they are built in an injection context).
 */
export const BILLING_ROOT_SERVICES: readonly ScopedClassProvider[] = [
  { provide: AccountBillingClient, useClass: AccountBillingClient, deps: [ApiService] },
  { provide: SubscriberBillingClient, useClass: SubscriberBillingClient, deps: [ApiService] },
  { provide: PreviewInvoiceClient, useClass: PreviewInvoiceClient, deps: [ApiService] },
  { provide: InvoicePreviewClient, useClass: InvoicePreviewClient },
  { provide: SubscriptionPreviewClient, useClass: SubscriptionPreviewClient },
  { provide: InvoicePreviewService, useClass: InvoicePreviewService },
  { provide: SubscriptionPreviewService, useClass: SubscriptionPreviewService },
  {
    provide: SubscriptionDiscountService,
    useClass: SubscriptionDiscountService,
    deps: [AccountBillingClient, ConfigService],
  },
  { provide: StripeService, useClass: StripeService, deps: [ApiService, LogService] },
  { provide: BraintreeService, useClass: BraintreeService, deps: [LogService] },
  { provide: PlanCardService, useClass: PlanCardService, deps: [ApiService] },
  { provide: PricingSummaryService, useClass: PricingSummaryService, deps: [] },
  {
    provide: BillingNotificationService,
    useClass: BillingNotificationService,
    deps: [LogService, ToastService],
  },
  {
    provide: FreeFamiliesPolicyService,
    useClass: FreeFamiliesPolicyService,
    deps: [PolicyService, OrganizationService, AccountService, GovModeService],
  },
  {
    provide: UpgradePaymentService,
    useClass: UpgradePaymentService,
    deps: [
      OrganizationBillingServiceAbstraction,
      AccountBillingClient,
      PreviewInvoiceClient,
      LoggingLogService,
      SyncService,
      OrganizationService,
      AccountService,
      SubscriberBillingClient,
    ],
  },
  {
    provide: PremiumOrgUpgradeService,
    useClass: PremiumOrgUpgradeService,
    deps: [
      AccountBillingClient,
      PreviewInvoiceClient,
      SubscriberBillingClient,
      LegacyCompatKeyService,
      I18nService,
      EncryptService,
      SyncService,
      ConfigService,
      InvoicePreviewService,
    ],
  },
  {
    provide: PremiumSubscriptionRoutingService,
    useClass: PremiumSubscriptionRoutingService,
    deps: [
      AccountService,
      BillingAccountProfileStateService,
      LogService,
      PlatformUtilsService,
      AccountBillingClient,
    ],
  },
  {
    provide: TrialBillingStepService,
    useClass: TrialBillingStepService,
    deps: [AccountService, ApiService, OrganizationBillingServiceAbstraction, PreviewInvoiceClient],
  },
  { provide: OrganizationSubscriptionDataService, useClass: OrganizationSubscriptionDataService },
];

