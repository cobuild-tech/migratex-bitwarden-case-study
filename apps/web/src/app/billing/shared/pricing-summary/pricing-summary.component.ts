import { Component, Input } from "@angular/core";

import { PlanInterval } from "@bitwarden/common/billing/enums";

import { PricingSummaryData } from "./pricing-summary.types";

export type { PricingSummaryData };


// FIXME(https://bitwarden.atlassian.net/browse/CL-764): Migrate to OnPush
// eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
@Component({
  selector: "app-pricing-summary",
  templateUrl: "./pricing-summary.component.html",
  standalone: false,
})
export class PricingSummaryComponent {
  // FIXME(https://bitwarden.atlassian.net/browse/CL-903): Migrate to Signals
  // eslint-disable-next-line @angular-eslint/prefer-signals
  @Input() summaryData!: PricingSummaryData;
  planIntervals = PlanInterval;

  toggleTotalOpened(): void {
    if (this.summaryData) {
      this.summaryData.totalOpened = !this.summaryData.totalOpened;
    }
  }
}
