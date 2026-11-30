import { webcrypto } from "node:crypto";

import { mock } from "jest-mock-extended";
import { of } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ContainerProviderInput, ServiceContainer } from "@bitwarden/react-core";
// eslint-disable-next-line no-restricted-imports
import { ENV_URLS } from "@bitwarden/web-vault/app/core/injection-tokens";

import { createWebServices } from "../create-web-services";

const USER_ID = "00000000-0000-4000-8000-000000000009";

/**
 * The real web service container, as `startWebServices()` builds it, with only what jsdom or a
 * logged-out test lacks stubbed: WebCrypto, the webpack-injected env urls and an active account
 * (several vault services read it synchronously when they are built).
 */
export function createTestWebServices(
  layers: readonly (readonly ContainerProviderInput[])[] = [],
): ServiceContainer {
  if (globalThis.crypto?.subtle == null) {
    Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
  }
  const container = createWebServices({ layers });
  container.register({ provide: ENV_URLS, useValue: {} });
  const accounts = mock<AccountService>();
  Object.assign(accounts, {
    activeAccount$: of({ id: USER_ID, email: "user@example.com", name: "User" }),
    accounts$: of({}),
  });
  container.register({ provide: AccountService, useValue: accounts });
  return container;
}

/**
 * Builds every token of a scope (or of the root) and returns one line per failure. Without the
 * Angular compiler, a class that the container does not provide has no factory, so a missing
 * provider shows up here rather than when a user opens the page.
 */
export function unresolvedTokens(
  container: ServiceContainer,
  tokens: readonly unknown[],
): string[] {
  const failures: string[] = [];
  for (const token of tokens) {
    try {
      container.get(token as never);
    } catch (error) {
      const name =
        typeof token === "function" ? token.name : ((token as { _desc?: string })._desc ?? "?");
      failures.push(`${name}: ${String((error as Error).message).split("\n")[0]}`);
    }
  }
  return failures;
}
