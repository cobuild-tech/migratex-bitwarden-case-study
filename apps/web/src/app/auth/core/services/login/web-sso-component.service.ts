import { Injectable } from "@angular/core";

import { DefaultSsoComponentService } from "@bitwarden/auth/angular/sso/default-sso-component.service";
import { SsoComponentService } from "@bitwarden/auth/angular/sso/sso-component.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

/**
 * This service is used to handle the SSO login process for the web client.
 */
@Injectable()
export class WebSsoComponentService
  extends DefaultSsoComponentService
  implements SsoComponentService
{
  constructor(private i18nService: I18nService) {
    super();
  }

  setDocumentCookies() {
    document.cookie = `ssoHandOffMessage=${this.i18nService.t("ssoHandOff")};SameSite=strict`;
  }
}
