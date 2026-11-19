import { ReactNode, useCallback, useMemo } from "react";
import { defer, scan, startWith } from "rxjs";

import { AnonLayoutWrapperData, AnonLayoutWrapperDataService } from "@bitwarden/components";
import { AnonLayout, Svg } from "@bitwarden/react-components";
import { useI18n, useObservable, useRouteData, useService } from "@bitwarden/react-core";

import { AngularRouterOutlet } from "../angular-router-outlet";
import { EnvironmentSelectorPage } from "../shell-flip/leftover-pages";

import { resolveAnonLayout, Translatable } from "./anon-layout-data";

export type AnonLayoutWrapperProps = {
  /** The primary outlet. */
  children?: ReactNode;
  /** `outlet: "header-actions"`. */
  headerActions?: ReactNode;
  /** `outlet: "secondary"`. */
  secondary?: ReactNode;
  /**
   * `outlet: "environment-selector"`: the layout slot the route table fills from the named outlet
   * (9 routes). Without one, the shared React selector is shown, as on routes that declare none.
   */
  environmentSelector?: ReactNode;
};

/**
 * React port of `AnonLayoutWrapperComponent`: the anonymous layout with its title, subtitle, icon
 * and display options taken from the matched route's `data`, then from
 * `AnonLayoutWrapperDataService` pushes (which a navigation clears again).
 */
export function AnonLayoutWrapper({
  children = <AngularRouterOutlet />,
  headerActions,
  secondary,
  environmentSelector,
}: AnonLayoutWrapperProps) {
  const { t } = useI18n();
  const dataService = useService(AnonLayoutWrapperDataService);
  const routeData = useRouteData();

  // Service pushes accumulate over the route's data; a navigation (new route data) resubscribes,
  // which drops them. Subscribing also caches the route's payload so `resetToCachedRouteData()`
  // can restore it.
  const override = useObservable<Partial<AnonLayoutWrapperData>>(
    useMemo(
      () =>
        defer(() => {
          dataService.cacheRouteData(routeData as Partial<AnonLayoutWrapperData>);
          return dataService.anonLayoutWrapperData$();
        }).pipe(
          scan(
            (current: Partial<AnonLayoutWrapperData>, data) =>
              data
                ? {
                    ...current,
                    // Angular ignores undefined fields, so they keep an earlier override.
                    ...Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined)),
                  }
                : current,
            {},
          ),
          startWith({} as Partial<AnonLayoutWrapperData>),
        ),
      [dataService, routeData],
    ),
    {},
  );

  const translate = useCallback(
    (value: Translatable) =>
      typeof value === "string"
        ? value
        : (t as (key: string, ...params: (string | number)[]) => string)(
            value.key,
            ...(value.placeholders ?? []),
          ),
    [t],
  );
  const layout = useMemo(
    () => resolveAnonLayout(routeData, override, translate),
    [routeData, override, translate],
  );

  const secondaryContent = secondary;
  return (
    <AnonLayout
      title={layout.title ?? undefined}
      subtitle={layout.subtitle ?? undefined}
      icon={layout.icon ? <Svg content={layout.icon} /> : undefined}
      showReadonlyHostname={layout.showReadonlyHostname}
      maxWidth={layout.maxWidth}
      hideCardWrapper={layout.hideCardWrapper}
      hideBackgroundIllustration={layout.hideBackgroundIllustration}
      hidePageIcon={layout.hidePageIcon}
      contentVerticalPadding={layout.contentVerticalPadding}
      footerVerticalPadding={layout.footerVerticalPadding}
      heroTextAlignment={layout.heroTextAlignment}
      secondaryContentLocation={layout.secondaryContentLocation}
      headerActions={headerActions}
      secondary={layout.secondaryContentLocation === "footer" ? undefined : secondaryContent}
      footerSecondary={layout.secondaryContentLocation === "footer" ? secondaryContent : undefined}
      environmentSelector={environmentSelector ?? <EnvironmentSelectorPage />}
    >
      {children}
    </AnonLayout>
  );
}
