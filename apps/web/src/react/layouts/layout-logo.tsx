import { BitSvg, BitwardenShield } from "@bitwarden/assets/svg";
import { NavLogo, Svg } from "@bitwarden/react-components";
import { useI18n, useRouteHref } from "@bitwarden/react-core";

/**
 * `<bit-nav-logo [openIcon]="logo" route="." [label]="...">`: the product logo (open nav) or the
 * Bitwarden shield (collapsed), linking to the layout's own root.
 */
export function LayoutLogo({
  logo,
  labelKey,
  route,
}: {
  logo: BitSvg;
  labelKey: string;
  /** The layout route `.` resolves to: `/`, `/organizations/:id`, `/providers/:id`, `/sm/:id`. */
  route: string;
}) {
  const { t } = useI18n();
  const href = useRouteHref();
  return (
    <NavLogo
      label={t(labelKey)}
      href={href(route) ?? route}
      openLogo={<Svg content={logo} />}
      closedLogo={<Svg content={BitwardenShield} />}
    />
  );
}
