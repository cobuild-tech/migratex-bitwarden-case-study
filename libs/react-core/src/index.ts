export type { ServiceLocator, ServiceToken } from "./service-locator";
export { ServiceContainer } from "./service-container";
export type { ContainerProvider, ContainerProviderInput } from "./service-container";
export {
  RouteScope,
  ServicesProvider,
  useOptionalService,
  useService,
  useServiceLocator,
} from "./services";
export { useLayoutObservable, useObservable } from "./use-observable";
export { useI18n } from "./i18n";
export type {
  IsActiveOptions,
  Navigation,
  NavigationRouteData,
  NavigateOptions,
  NavigationCommands,
  RouteParams,
} from "./navigation";
export {
  NavigationProvider,
  useActiveFlags,
  useCurrentUrl,
  useIsActive,
  useNavigate,
  useParams,
  useQueryParams,
  useRouteData,
  useRouteHref,
} from "./navigation";
export { ReactRouterNavigationProvider } from "./react-router-navigation";
export { ReactAppProviders } from "./react-app-providers";
export * from "./formatting";
export { formatLocaleCurrency, formatLocaleDate } from "./locale-format";
export type { LocaleDateInput } from "./locale-format";
export * from "./anon-layout-wrapper-data";
export {
  createWebHashRouter,
  createWebRouteTable,
  ENVIRONMENT_SELECTOR_OUTLET,
  MATCH_VARIANT_KEY,
  MatchGroupRoute,
  resolveRedirectTarget,
  webRouteDataStrategy,
} from "./route-table";
export {
  guardArgumentId,
  islandPageId,
  layoutPageId,
  MATCH_GROUP_PAGE_ID,
  routeGuardId,
  routeTreeToSources,
  WEB_LAYOUTS,
  wrappedPageId,
} from "./route-tree";
export type { GuardDescription, RouteTreeNode, RouteTreeOptions } from "./route-tree";
export { createGuardedRouteLoader, GuardRejectedError, useCanDeactivate } from "./route-loaders";
export type {
  CanDeactivate,
  WebGuard,
  WebGuardContext,
  WebGuardResult,
  WebResolver,
  WebRouteRuntime,
} from "./route-loaders";
export type {
  EnvironmentSelectorSlot,
  RouteData,
  RoutePageModule,
  WebRouteHandle,
  WebRouteObject,
  WebRouteSource,
  WebRouteVariant,
} from "./route-table";
