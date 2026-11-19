import { ComponentProps, ReactNode } from "react";

import { BitwardenLogo } from "@bitwarden/assets/svg";
import { Button, Svg } from "@bitwarden/react-components";
import { RouteParams, useI18n, useNavigate } from "@bitwarden/react-core";
import { useBaseAcceptFlow } from "@bitwarden/web-vault/react/auth/accept-invites";

/** Unit 27 uses the same BaseAccept flow port introduced by unit 18. */
export const useProviderAcceptFlow = useBaseAcceptFlow;

export function ProviderAcceptLoading({ className = "tw-mt-12" }: { className?: string }) {
  const { t } = useI18n();
  return (
    <div className={`${className} tw-flex tw-justify-center`}>
      <div>
        <Svg
          className="tw-w-72 tw-block tw-mb-4"
          content={BitwardenLogo}
          ariaLabel={t("appLogoLabel")}
        />
        <p className="tw-text-center">
          <i
            className="bwi bwi-spinner bwi-spin bwi-2x tw-text-muted"
            title={t("loading")}
            aria-hidden="true"
          />
          <span className="tw-sr-only">{t("loading")}</span>
        </p>
      </div>
    </div>
  );
}

export function ProviderRouterButton({
  to,
  queryParams,
  children,
  ...props
}: {
  to: string;
  queryParams?: RouteParams;
  children: ReactNode;
} & Omit<Extract<ComponentProps<typeof Button>, { as: "a" }>, "as" | "href">) {
  const navigate = useNavigate();
  const encodeQuery = (value: string) =>
    encodeURIComponent(value)
      .replace(/%40/g, "@")
      .replace(/%3A/gi, ":")
      .replace(/%24/g, "$")
      .replace(/%2C/gi, ",");
  const query = Object.entries(queryParams ?? {})
    .map(([key, value]) => `${encodeQuery(key)}=${encodeQuery(value)}`)
    .join("&");
  return (
    <Button
      {...props}
      as="a"
      href={`#${to}${query ? `?${query}` : ""}`}
      onClick={(event) => {
        event.preventDefault();
        void navigate(to, { queryParams });
      }}
    >
      {children}
    </Button>
  );
}
