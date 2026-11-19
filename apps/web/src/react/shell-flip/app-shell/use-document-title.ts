import { useEffect } from "react";
import { useLocation } from "react-router";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { useRouteData, useService } from "@bitwarden/react-core";

/**
 * The tab title that `RouterService` set on every `NavigationEnd`: `<page> | <product>`, where the
 * product is "Bitwarden Web Vault", or "Bitwarden Secrets Manager" for `/sm/` URLs, and the page
 * comes from the matched route's `data.title` (raw) or `data.titleId` (a message key).
 */
export function useDocumentTitle(): void {
  const i18nService = useService(I18nService);
  const location = useLocation();
  const data = useRouteData() as { title?: string; titleId?: string } | undefined;
  const rawTitle = data?.title;
  const titleId = data?.titleId;

  useEffect(() => {
    // The Angular hash URL included the leading slash: `#/sm/...`.
    let title = location.pathname.includes("/sm/")
      ? i18nService.t("bitSecretsManager")
      : i18nService.t("bitWebVault");
    if (titleId != null || rawTitle != null) {
      const pageTitle = rawTitle != null ? rawTitle : i18nService.t(titleId!);
      if (pageTitle != null && pageTitle !== "") {
        title = pageTitle + " | " + title;
      }
    }
    document.title = title;
  }, [i18nService, location.pathname, rawTitle, titleId]);
}
