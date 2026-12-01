// FIXME: Update this file to be type safe and remove this and next line
// @ts-strict-ignore
import { Injectable } from "@angular/core";
import { firstValueFrom } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { formatLocaleDate } from "@bitwarden/react-core";

@Injectable({
  providedIn: "root",
})
export class SecretsManagerPortingService {
  constructor(private i18nService: I18nService) {}

  async getFileName(prefix: string = null, extension = "json"): Promise<string> {
    const locale = await firstValueFrom(this.i18nService.locale$);
    const dateString = formatLocaleDate(new Date(), "yyyyMMddHHmmss", locale);
    return "bitwarden" + (prefix ? "_" + prefix : "") + "_export_" + dateString + "." + extension;
  }
}
