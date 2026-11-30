import { Type } from "@angular/core";
import { Route } from "@angular/router";

type LegacyAngularRouteOptions = Omit<Route, "component"> & {
  angular?: Type<unknown>;
  reactId: string;
  react: unknown;
  reactProviders?: Route["providers"];
  reactComponentProviders?: unknown[];
};

/**
 * Keeps the legacy Angular configuration buildable during the short package-f/package-g gap.
 * The React build owns migrated routes now, so Angular only receives an explicit fallback.
 */
export function legacyAngularRoute({
  angular,
  reactId: _reactId,
  react: _react,
  reactProviders: _reactProviders,
  reactComponentProviders: _reactComponentProviders,
  ...route
}: LegacyAngularRouteOptions): Route[] {
  return angular == null ? [] : [{ ...route, component: angular }];
}

/** Migrated pages are no longer selected through a development flag in the Angular build. */
export function isMigratedRouteEnabled(_reactId: string): boolean {
  return false;
}
