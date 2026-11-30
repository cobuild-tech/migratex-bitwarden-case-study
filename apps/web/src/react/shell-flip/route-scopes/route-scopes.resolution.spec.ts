import { ServiceContainer } from "@bitwarden/react-core";

import { ROOT_INJECTABLE_SERVICE_PROVIDERS } from "../root-injectable-services";
import { ROUTER_BOUND_ROOT_SERVICE_PROVIDERS } from "../router-seams/router-bound-root-services";

import { createTestWebServices, unresolvedTokens } from "./scope-resolution.test-utils";

import { WEB_ROUTE_SCOPES } from "./index";

const provided = (providers: readonly unknown[]) =>
  providers.map((provider) => (provider as { provide: unknown }).provide);

describe("OSS service graph without the Angular compiler", () => {
  it("builds every root service that React code or a scope injects", () => {
    const root = createTestWebServices();

    expect(
      unresolvedTokens(root, [
        ...provided(ROOT_INJECTABLE_SERVICE_PROVIDERS),
        ...provided(ROUTER_BOUND_ROOT_SERVICE_PROVIDERS),
      ]),
    ).toEqual([]);
  });

  it.each(Object.keys(WEB_ROUTE_SCOPES))("builds every service of the %s scope", (page) => {
    const scope = new ServiceContainer(WEB_ROUTE_SCOPES[page], createTestWebServices());

    expect(unresolvedTokens(scope, scope.tokens())).toEqual([]);
    scope.dispose();
  });
});
