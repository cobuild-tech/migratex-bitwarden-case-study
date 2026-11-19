import { ReactNode, useEffect, useState } from "react";

import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Typography } from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { AngularRouterOutlet } from "../angular-router-outlet";
import { EnvironmentSelectorPage } from "../shell-flip/leftover-pages";

import { useBodyClass } from "./layout-hooks";

/**
 * React port of `FrontendLayoutComponent`: the page outlet over a footer with the environment
 * selector, the copyright year and the app version. Adds the `layout_frontend` body class while
 * mounted.
 *
 * The footer's `<environment-selector>` is the component, not the named outlet: the named
 * `environment-selector` routes belong to the anonymous layout (see `AnonLayoutWrapper`).
 */
export function FrontendLayout({ children = <AngularRouterOutlet /> }: { children?: ReactNode }) {
  const platformUtils = useService(PlatformUtilsService);
  const [version, setVersion] = useState<string>();
  const year = new Date().getFullYear().toString();
  useBodyClass("layout_frontend", true);

  useEffect(() => {
    let current = true;
    void platformUtils.getApplicationVersion().then((value) => {
      if (current) {
        setVersion(value);
      }
    });
    return () => {
      current = false;
    };
  }, [platformUtils]);

  return (
    <>
      {children}
      <footer className="tw-text-center tw-my-12">
        <EnvironmentSelectorPage />
        <Typography variant="body2" as="div">
          &copy; {year} Bitwarden Inc.
        </Typography>
        <Typography variant="body2" as="div">
          {version}
        </Typography>
      </footer>
    </>
  );
}
