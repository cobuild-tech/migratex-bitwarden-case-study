import { CurrencyPipe, DatePipe } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";

import { TypographyModule } from "@bitwarden/components";
import { CartSummaryComponent, Maybe } from "@bitwarden/pricing";
import {
  BitwardenSubscription,
  SubscriptionPreview,
  SubscriptionStatuses,
} from "@bitwarden/subscription";
import { I18nPipe } from "@bitwarden/ui-common";

/**
 * Bridge-only adapter for the React `SubscriptionCard`. It renders the shared Angular
 * `billing-cart-summary` (org billing still uses it, so it is ported in u21) with the
 * `#cartSummaryHeader` template of `SubscriptionCardComponent`, which React cannot supply as a
 * `TemplateRef`. Remove it when `CartSummaryComponent` has a React port.
 */
@Component({
  selector: "app-subscription-cart-summary",
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CartSummaryComponent, CurrencyPipe, DatePipe, I18nPipe, TypographyModule],
  template: `
    <billing-cart-summary [cart]="subscription().cart" [header]="cartSummaryHeader" />
    <ng-template #cartSummaryHeader let-amountDue="amountDue">
      <h2
        bitTypography="h5"
        class="!tw-m-0"
        id="cart-summary-header-custom"
        data-test-id="cart-summary-header-custom"
      >
        @let status = subscription().status;
        @switch (status) {
          @case ("incomplete") {
            {{ "yourSubscriptionWillBeSuspendedOn" | i18n }}
            <span class="tw-font-bold">{{ suspension() | date: dateFormat }}</span>
          }
          @case ("incomplete_expired") {
            {{ "yourSubscriptionWasSuspendedOn" | i18n }}
            <span class="tw-font-bold">{{ suspension() | date: dateFormat }}</span>
          }
          @case ("trialing") {
            @if (cancelAt(); as cancelAt) {
              {{ "yourSubscriptionWillBeCanceledOn" | i18n }}
              <span class="tw-font-bold">{{ cancelAt | date: dateFormat }}</span>
            } @else {
              {{ "yourNextChargeIsFor" | i18n }}
              <span class="tw-font-bold">{{ amountDue | currency: "USD" : "symbol" }} USD</span>
              {{ "dueOn" | i18n }}
              <span class="tw-font-bold">{{ nextCharge() | date: dateFormat }}</span>
            }
          }
          @case ("active") {
            @if (cancelAt(); as cancelAt) {
              {{ "yourSubscriptionWillBeCanceledOn" | i18n }}
              <span class="tw-font-bold">{{ cancelAt | date: dateFormat }}</span>
            } @else {
              {{ "yourNextChargeIsFor" | i18n }}
              <span class="tw-font-bold">{{ amountDue | currency: "USD" : "symbol" }} USD</span>
              {{ "dueOn" | i18n }}
              <span class="tw-font-bold">{{ nextCharge() | date: dateFormat }}</span>
            }
          }
          @case ("past_due") {
            @if (suspension(); as suspension) {
              {{ "yourSubscriptionWillBeSuspendedOn" | i18n }}
              <span class="tw-font-bold">{{ suspension | date: dateFormat }}</span>
            } @else {
              {{ "subscriptionPastDueWillPauseSoon" | i18n }}
            }
          }
          @case ("canceled") {
            {{ "yourSubscriptionWasCanceledOn" | i18n }}
            <span class="tw-font-bold">{{ canceled() | date: dateFormat }}</span>
          }
          @case ("unpaid") {
            @if (suspension(); as suspension) {
              {{ "yourSubscriptionWasSuspendedOn" | i18n }}
              <span class="tw-font-bold">{{ suspension | date: dateFormat }}</span>
            } @else {
              {{ "subscriptionPastDuePaused" | i18n }}
            }
          }
        }
      </h2>
    </ng-template>
  `,
})
export class SubscriptionCartSummaryComponent {
  protected readonly dateFormat = "MMMM d, y";

  readonly subscription = input.required<BitwardenSubscription | SubscriptionPreview>();

  readonly cancelAt = computed<Maybe<Date>>(() => {
    const subscription = this.subscription();
    if (
      subscription.status === SubscriptionStatuses.Trialing ||
      subscription.status === SubscriptionStatuses.Active
    ) {
      return subscription.cancelAt;
    }
  });

  readonly canceled = computed<Maybe<Date>>(() => {
    const subscription = this.subscription();
    if (subscription.status === SubscriptionStatuses.Canceled) {
      return subscription.canceled;
    }
  });

  readonly nextCharge = computed<Maybe<Date>>(() => {
    const subscription = this.subscription();
    if (
      subscription.status === SubscriptionStatuses.Trialing ||
      subscription.status === SubscriptionStatuses.Active
    ) {
      return subscription.nextCharge;
    }
  });

  readonly suspension = computed<Maybe<Date>>(() => {
    const subscription = this.subscription();
    if (
      subscription.status === SubscriptionStatuses.Incomplete ||
      subscription.status === SubscriptionStatuses.IncompleteExpired ||
      subscription.status === SubscriptionStatuses.PastDue ||
      subscription.status === SubscriptionStatuses.Unpaid
    ) {
      return subscription.suspension;
    }
  });
}
