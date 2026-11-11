import { ReactNode } from "react";

import { Navigation, NavigationProvider } from "./navigation";
import { ServiceLocator } from "./service-locator";
import { ServicesProvider } from "./services";

/** Everything a React page needs from its host: services and navigation. */
export function ReactAppProviders({
  locator,
  navigation,
  children,
}: {
  locator: ServiceLocator;
  navigation: Navigation;
  children?: ReactNode;
}) {
  return (
    <ServicesProvider locator={locator}>
      <NavigationProvider navigation={navigation}>{children}</NavigationProvider>
    </ServicesProvider>
  );
}
