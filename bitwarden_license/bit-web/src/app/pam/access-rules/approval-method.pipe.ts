import { Pipe, PipeTransform, inject } from "@angular/core";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { AccessCondition, approvalMethod } from "..";

@Pipe({ name: "approvalMethod" })
export class ApprovalMethodPipe implements PipeTransform {
  private readonly i18nService = inject(I18nService);

  transform(conditions: AccessCondition[]): string {
    return approvalMethod(conditions, (key) => this.i18nService.t(key));
  }
}
