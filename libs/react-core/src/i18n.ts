import { useMemo } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { useService } from "./services";

/** The React counterpart of the `| i18n` pipe: `const { t } = useI18n(); t("masterPass")`. */
export function useI18n() {
  const i18nService = useService(I18nService);
  return useMemo(
    () => ({
      t: (id: string, p1?: string | number, p2?: string | number, p3?: string | number) =>
        i18nService.t(id, p1, p2, p3),
    }),
    [i18nService],
  );
}
