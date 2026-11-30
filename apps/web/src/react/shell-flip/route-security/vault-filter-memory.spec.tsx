import { render, waitFor } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { StateProvider } from "@bitwarden/common/platform/state";
import { FakeStateProvider, mockAccountServiceWith } from "@bitwarden/common/spec";
import { UserId } from "@bitwarden/common/types/guid";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { VaultScopeType } from "@bitwarden/vault";

import { useVaultFilterMemoryRecorder } from "./use-vault-filter-memory-recorder";
import { recordVaultFilters, rememberedParams, vaultFilterScopeOf } from "./vault-filter-memory";

const ALL_ITEMS = { type: VaultScopeType.AllItems } as const;

function services(): ServiceLocator {
  const userId = Utils.newGuid() as UserId;
  const accountService = mockAccountServiceWith(userId);
  const instances = new Map<unknown, unknown>([
    [AccountService, accountService],
    [StateProvider, new FakeStateProvider(accountService)],
  ]);
  return {
    get: <T,>(token: abstract new (...args: never[]) => T) => instances.get(token) as T,
    getOptional: <T,>() => null as T | null,
  };
}

describe("vault filter memory (React)", () => {
  it("keeps only the rememberable filters and reads them back after the write lands", async () => {
    const locator = services();

    recordVaultFilters(locator, ALL_ITEMS, {
      "vault.type": "1",
      "vault.folder": "f-1",
      "vault.search": "typed text",
      "vault.page": "3",
    });

    await expect(rememberedParams(locator, ALL_ITEMS)).resolves.toEqual({
      "vault.type": "1",
      "vault.folder": "f-1",
    });
  });

  it("only gives a scope to routes that opt in", () => {
    expect(vaultFilterScopeOf({}, {})).toBeNull();
    expect(vaultFilterScopeOf({ vaultFilterScope: true }, {})).toEqual(ALL_ITEMS);
  });

  function Shell() {
    useVaultFilterMemoryRecorder();
    return null;
  }

  function renderAt(locator: ServiceLocator, url: string) {
    const router = createMemoryRouter(
      [
        {
          path: "/",
          element: <Shell />,
          children: [
            { path: "vault", handle: { data: { vaultFilterScope: true } } },
            { path: "sends", handle: { data: {} } },
          ],
        },
      ],
      { initialEntries: [url] },
    );
    render(
      <ServicesProvider locator={locator}>
        <RouterProvider router={router} />
      </ServicesProvider>,
    );
  }

  it("records the filters a navigation onto a scoped vault route ends on", async () => {
    const locator = services();

    renderAt(locator, "/vault?vault.type=3");

    await waitFor(async () =>
      expect(await rememberedParams(locator, ALL_ITEMS)).toEqual({ "vault.type": "3" }),
    );
  });

  it("records nothing for a route outside the vault", async () => {
    const locator = services();

    renderAt(locator, "/sends?vault.type=9");
    await new Promise((resolve) => setTimeout(resolve, 0));

    await expect(rememberedParams(locator, ALL_ITEMS)).resolves.toEqual({});
  });
});
