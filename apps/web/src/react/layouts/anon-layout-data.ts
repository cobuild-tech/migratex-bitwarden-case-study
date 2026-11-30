import { ANON_LAYOUT_DEFAULTS } from "@bitwarden/components/anon-layout/anon-layout-defaults";
import type { AnonLayoutWrapperData } from "@bitwarden/components";

export type Translatable = string | { key: string; placeholders?: (string | number)[] };

export type ResolvedAnonLayout = {
  title: string | null;
  subtitle: string | null;
  icon: AnonLayoutWrapperData["pageIcon"];
} & Required<
  Pick<
    AnonLayoutWrapperData,
    | "showReadonlyHostname"
    | "maxWidth"
    | "hideCardWrapper"
    | "hideBackgroundIllustration"
    | "hidePageIcon"
    | "contentVerticalPadding"
    | "footerVerticalPadding"
    | "heroTextAlignment"
    | "secondaryContentLocation"
  >
>;

const SETTINGS = [
  "showReadonlyHostname",
  "maxWidth",
  "hideCardWrapper",
  "hideBackgroundIllustration",
  "hidePageIcon",
  "contentVerticalPadding",
  "footerVerticalPadding",
  "heroTextAlignment",
  "secondaryContentLocation",
] as const;

/**
 * The page state of `AnonLayoutWrapperComponent`: the route's data (reset on every navigation),
 * then fields pushed through `AnonLayoutWrapperDataService`. Title, subtitle and icon are only set
 * where the route or the service declares them; every other field falls back to
 * `ANON_LAYOUT_DEFAULTS`. A `null` from the service clears a title, subtitle or icon.
 */
export function resolveAnonLayout(
  routeData: Readonly<Record<string, unknown>>,
  override: Partial<AnonLayoutWrapperData>,
  translate: (value: Translatable) => string,
): ResolvedAnonLayout {
  const route = routeData as Partial<AnonLayoutWrapperData>;
  const text = (value: Translatable | null | undefined): string | null =>
    value == null ? null : translate(value);

  const resolved = {
    title: text(
      (override.pageTitle !== undefined ? override.pageTitle : route.pageTitle) as Translatable,
    ),
    subtitle: text(
      (override.pageSubtitle !== undefined
        ? override.pageSubtitle
        : route.pageSubtitle) as Translatable,
    ),
    icon: override.pageIcon !== undefined ? override.pageIcon : (route.pageIcon ?? null),
  } as ResolvedAnonLayout;

  for (const key of SETTINGS) {
    (resolved as Record<string, unknown>)[key] =
      override[key] ?? route[key] ?? ANON_LAYOUT_DEFAULTS[key];
  }
  return resolved;
}
