import { CommonModule } from "@angular/common";
import { Component, OnDestroy } from "@angular/core";
import { takeUntilDestroyed, toSignal } from "@angular/core/rxjs-interop";
import { FormControl, FormGroup, ReactiveFormsModule } from "@angular/forms";

import { SendType } from "@bitwarden/common/tools/send/types/send-type";
import { ChipFilterComponent } from "@bitwarden/components";
import { I18nPipe } from "@bitwarden/ui-common";

import { SendListFiltersService } from "../services/send-list-filters.service";
import { SendPolicyService } from "../services/send-policy.service";

// FIXME(https://bitwarden.atlassian.net/browse/CL-764): Migrate to OnPush
// eslint-disable-next-line @angular-eslint/prefer-on-push-component-change-detection
@Component({
  selector: "app-send-list-filters",
  templateUrl: "./send-list-filters.component.html",
  imports: [CommonModule, I18nPipe, ChipFilterComponent, ReactiveFormsModule],
})
export class SendListFiltersComponent implements OnDestroy {
  /** The template's form, kept in step with the service's filter values in both directions. */
  protected filterForm = new FormGroup({
    sendType: new FormControl<SendType | null>(
      this.sendListFiltersService.filterForm.value.sendType,
    ),
  });
  protected sendTypes = this.sendListFiltersService.sendTypes;
  readonly allowedSendTypes = toSignal(this.sendPolicyService.allowedSendTypes$, {
    initialValue: [SendType.Text, SendType.File],
  });

  constructor(
    private sendListFiltersService: SendListFiltersService,
    private sendPolicyService: SendPolicyService,
  ) {
    this.filterForm.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.sendListFiltersService.filterForm.patchValue(value));
    this.sendListFiltersService.filterForm.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((value) => this.filterForm.patchValue(value, { emitEvent: false }));
  }

  ngOnDestroy(): void {
    this.sendListFiltersService.resetFilterForm();
  }
}
