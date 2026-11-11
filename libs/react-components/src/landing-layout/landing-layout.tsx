import { ReactNode, useEffect, useMemo, useState } from "react";
import { of } from "rxjs";

import { ClientType } from "@bitwarden/common/enums";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { useObservable, useOptionalService } from "@bitwarden/react-core";

import { BaseCard } from "../card/card";
import { cx } from "../shared/cx";

export type LandingContentMaxWidth = "md" | "lg" | "xl" | "2xl" | "3xl" | "4xl";
export type ContentVerticalPadding = "compact" | "default";
export type FooterVerticalPadding = "compact" | "default";
export type HeroTextAlignment = "left" | "center";
const widths: Record<LandingContentMaxWidth, string> = {
  md: "tw-max-w-md",
  lg: "tw-max-w-lg",
  xl: "tw-max-w-xl",
  "2xl": "tw-max-w-2xl",
  "3xl": "tw-max-w-3xl",
  "4xl": "tw-max-w-4xl",
};

export function LandingLayout({
  header,
  footer,
  children,
  hideBackgroundIllustration = false,
  leftIllustration,
  rightIllustration,
  clientType = "web",
  className,
}: {
  header?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  hideBackgroundIllustration?: boolean;
  leftIllustration?: ReactNode;
  rightIllustration?: ReactNode;
  clientType?: "web" | "browser" | "desktop";
  className?: string;
}) {
  return (
    <bit-landing-layout className={className}>
      <div
        className={cx(
          "tw-relative tw-flex tw-size-full tw-mx-auto tw-flex-col",
          clientType === "web" ? "tw-min-h-screen" : "tw-min-h-full",
        )}
      >
        {header}
        <main className="tw-relative tw-flex tw-flex-1 tw-size-full tw-mx-auto tw-flex-col">
          {children}
        </main>
        {!hideBackgroundIllustration && (
          <>
            <div className="tw-hidden md:tw-block tw-absolute tw-bottom-0 tw-start-0 tw-z-[1] tw-opacity-[.11] tw-w-[35%] tw-max-w-[450px]">
              {leftIllustration}
            </div>
            <div className="tw-hidden md:tw-block tw-absolute tw-bottom-0 tw-end-0 tw-z-[1] tw-opacity-[.11] tw-w-[35%] tw-max-w-[450px]">
              {rightIllustration}
            </div>
          </>
        )}
        {footer}
      </div>
    </bit-landing-layout>
  );
}
export function LandingHeader({
  children,
  hideLogo = false,
  logo,
  homeHref = "/",
  appLogoLabel = "Bitwarden",
}: {
  children?: ReactNode;
  hideLogo?: boolean;
  logo?: ReactNode;
  homeHref?: string;
  appLogoLabel?: string;
}) {
  return (
    <bit-landing-header>
      <header className="tw-flex tw-w-full tw-bg-background-alt tw-px-5">
        {!hideLogo && (
          <a
            href={homeHref}
            aria-label={appLogoLabel}
            className="tw-w-32 tw-py-5 sm:tw-w-[200px] tw-self-center sm:tw-self-start tw-block"
          >
            {logo}
          </a>
        )}
        <div className="[&:has(*)]:tw-ms-auto [&:has(*)]:tw-py-5">{children}</div>
      </header>
    </bit-landing-header>
  );
}
export function LandingHero({
  icon,
  title,
  subtitle,
  textAlignment = "center",
}: {
  icon?: ReactNode;
  title?: string;
  subtitle?: string;
  textAlignment?: HeroTextAlignment;
}) {
  if (!icon && !title && !subtitle) return null;
  return (
    <bit-landing-hero>
      <div
        className={cx(
          "tw-mb-4 sm:tw-mb-6",
          textAlignment === "left" ? "tw-text-left" : "tw-text-center tw-mx-auto",
        )}
      >
        {icon && (
          <div className="tw-size-20 sm:tw-size-24 tw-mx-auto tw-content-center">{icon}</div>
        )}
        {title && (
          <>
            <h1 className="tw-mt-2 sm:tw-hidden">{title}</h1>
            <h1 className="tw-mt-2 tw-hidden sm:tw-block">{title}</h1>
          </>
        )}
        {subtitle && (
          <div className="tw-text-sm tw-mt-4 sm:tw-mt-0 sm:tw-text-base">{subtitle}</div>
        )}
      </div>
    </bit-landing-hero>
  );
}
export function LandingContent({
  children,
  hero,
  maxWidth = "md",
  verticalPadding = "default",
}: {
  children: ReactNode;
  hero?: ReactNode;
  maxWidth?: LandingContentMaxWidth;
  verticalPadding?: ContentVerticalPadding;
}) {
  return (
    <bit-landing-content className="tw-grow tw-flex tw-flex-col">
      <div
        className={cx(
          "tw-flex tw-flex-col tw-flex-1 tw-items-center tw-bg-background-alt tw-p-5 tw-text-main",
          verticalPadding === "compact" ? "tw-py-3" : "tw-pt-12",
        )}
      >
        <div className={cx("tw-flex tw-flex-col tw-w-full", widths[maxWidth])}>
          {hero}
          {children}
        </div>
      </div>
    </bit-landing-content>
  );
}
export function LandingCard({ children }: { children: ReactNode }) {
  return (
    <bit-landing-card>
      <BaseCard className="tw-z-[2] tw-relative !tw-rounded-2xl tw-mb-6 sm:tw-mb-10 tw-mx-auto tw-w-full tw-bg-transparent tw-border-none tw-shadow-none sm:tw-bg-background sm:tw-border sm:tw-shadow sm:tw-p-8">
        {children}
      </BaseCard>
    </bit-landing-card>
  );
}
export function LandingFooter({
  children,
  verticalPadding = "default",
}: {
  children: ReactNode;
  verticalPadding?: FooterVerticalPadding;
}) {
  return (
    <bit-landing-footer>
      <footer
        className={cx(
          "tw-bg-background-alt tw-text-center tw-px-5",
          verticalPadding === "compact" ? "tw-py-3" : "tw-pb-5 tw-pt-4 sm:tw-pt-6",
        )}
      >
        {children}
      </footer>
    </bit-landing-footer>
  );
}

export type AnonLayoutProps = {
  children: ReactNode;
  title?: string;
  subtitle?: string;
  icon?: ReactNode;
  headerActions?: ReactNode;
  secondary?: ReactNode;
  environmentSelector?: ReactNode;
  footerSecondary?: ReactNode;
  logo?: ReactNode;
  hideLogo?: boolean;
  hideFooter?: boolean;
  hideCardWrapper?: boolean;
  hideBackgroundIllustration?: boolean;
  hidePageIcon?: boolean;
  maxWidth?: LandingContentMaxWidth;
  contentVerticalPadding?: ContentVerticalPadding;
  footerVerticalPadding?: FooterVerticalPadding;
  heroTextAlignment?: HeroTextAlignment;
  secondaryContentLocation?: "main" | "footer";
  showReadonlyHostname?: boolean;
  hostname?: string;
  version?: string;
  year?: string;
  clientType?: "web" | "browser" | "desktop";
};
export function AnonLayout({
  children,
  title,
  subtitle,
  icon,
  headerActions,
  secondary,
  environmentSelector,
  footerSecondary,
  logo,
  hideLogo,
  hideFooter,
  hideCardWrapper,
  hideBackgroundIllustration,
  hidePageIcon,
  maxWidth = "md",
  contentVerticalPadding = "default",
  footerVerticalPadding = "default",
  heroTextAlignment = "center",
  secondaryContentLocation = "main",
  showReadonlyHostname,
  hostname,
  version,
  year = new Date().getFullYear().toString(),
  clientType,
}: AnonLayoutProps) {
  const environmentService = useOptionalService(EnvironmentService);
  const platformUtilsService = useOptionalService(PlatformUtilsService);
  const environment$ = useMemo(
    () => environmentService?.environment$ ?? of(null),
    [environmentService],
  );
  const environment = useObservable(environment$, null);
  const resolvedHostname = hostname ?? environment?.getHostname();
  const resolvedClientType = clientType ?? platformUtilsService?.getClientType() ?? ClientType.Web;
  const [detectedVersion, setDetectedVersion] = useState<string>();
  useEffect(() => {
    if (version != null || platformUtilsService == null) return;
    let current = true;
    void platformUtilsService.getApplicationVersion().then((value) => {
      if (current) setDetectedVersion(value);
    });
    return () => {
      current = false;
    };
  }, [platformUtilsService, version]);
  const resolvedVersion = version ?? detectedVersion;
  const showYearAndVersion = resolvedClientType === ClientType.Web;
  const footer = hideFooter ? undefined : (
    <LandingFooter verticalPadding={footerVerticalPadding}>
      <div className={secondaryContentLocation === "footer" ? "tw-grid tw-gap-6" : undefined}>
        {footerSecondary}
        {showReadonlyHostname ? (
          <div>{`Accessing ${resolvedHostname ?? ""}`}</div>
        ) : (
          environmentSelector
        )}
      </div>
      {showYearAndVersion && <div>© {year} Bitwarden Inc.</div>}
      {showYearAndVersion && resolvedVersion && <div>{resolvedVersion}</div>}
    </LandingFooter>
  );
  return (
    <auth-anon-layout className="tw-h-full">
      <LandingLayout
        clientType={resolvedClientType as "web" | "browser" | "desktop"}
        hideBackgroundIllustration={hideBackgroundIllustration}
        header={
          <LandingHeader hideLogo={hideLogo} logo={logo}>
            {headerActions}
          </LandingHeader>
        }
        footer={footer}
      >
        <LandingContent
          maxWidth={maxWidth}
          verticalPadding={contentVerticalPadding}
          hero={
            <LandingHero
              icon={hidePageIcon ? undefined : icon}
              title={title}
              subtitle={subtitle}
              textAlignment={heroTextAlignment}
            />
          }
        >
          {hideCardWrapper ? (
            <div className="tw-mb-6 sm:tw-mb-10">{children}</div>
          ) : (
            <LandingCard>{children}</LandingCard>
          )}
          {secondaryContentLocation === "main" && (
            <div className="tw-flex tw-flex-col tw-items-center">{secondary}</div>
          )}
        </LandingContent>
      </LandingLayout>
    </auth-anon-layout>
  );
}
