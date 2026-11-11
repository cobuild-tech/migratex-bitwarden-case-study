import { useMemo } from "react";

import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { Header, HeaderProps } from "@bitwarden/react-components";
import { useObservable, useService } from "@bitwarden/react-core";

import { AccountMenuComponent } from "../app/layouts/header/account-menu.component";
import { ProductSwitcherComponent } from "../app/layouts/product-switcher/product-switcher.component";

import { AngularComponentHost } from "./angular-component-host";

/**
 * React port of the web `app-header` (`web-header.component.html`): `bit-header` with the
 * product switcher and account menu while VFO1 is off. Those two stay Angular, hosted, until the
 * layout shell is ported (u31). `bit-header` also picks its layout from the VFO1 flag.
 */
export function WebHeader({ children, ...props }: Omit<HeaderProps, "version">) {
  const config = useService(ConfigService);
  const vfo1Enabled$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const vfo1Enabled = useObservable(vfo1Enabled$, false);
  return (
    <Header {...props} version={vfo1Enabled ? "vfo1" : "default"}>
      {children}
      {!vfo1Enabled && (
        <>
          <AngularComponentHost component={ProductSwitcherComponent} />
          <AngularComponentHost component={AccountMenuComponent} />
        </>
      )}
    </Header>
  );
}
