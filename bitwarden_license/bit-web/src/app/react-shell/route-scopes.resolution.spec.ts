import { ServiceContainer } from "@bitwarden/react-core";
import {
  createTestWebServices,
  unresolvedTokens,
} from "@bitwarden/web-vault/react/shell-flip/route-scopes/scope-resolution.test-utils";

import { BIT_ROUTE_SCOPES } from "./route-scopes";

import { bitReactShell } from "./index";

describe("Commercial service graph without the Angular compiler", () => {
  it("builds every service of the commercial layers", () => {
    const root = createTestWebServices(bitReactShell.serviceLayers);
    const tokens = bitReactShell.serviceLayers
      .flat()
      .map((provider) => (provider as { provide: unknown }).provide);

    expect(unresolvedTokens(root, tokens)).toEqual([]);
  });

  it.each(Object.keys(BIT_ROUTE_SCOPES))("builds every service of the %s scope", (page) => {
    const scope = new ServiceContainer(
      BIT_ROUTE_SCOPES[page],
      createTestWebServices(bitReactShell.serviceLayers),
    );

    expect(unresolvedTokens(scope, scope.tokens())).toEqual([]);
    scope.dispose();
  });
});
