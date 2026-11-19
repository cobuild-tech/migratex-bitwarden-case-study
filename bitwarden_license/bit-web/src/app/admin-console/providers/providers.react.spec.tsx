import { act, render, screen, waitFor } from "@testing-library/react";
import { of, Subject } from "rxjs";

import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import {
  ProviderType,
  ProviderUserStatusType,
  ProviderUserType,
} from "@bitwarden/common/admin-console/enums";
import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ProvidersPage } from "./providers.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title }: { title?: string }) => <header>{title}</header>,
}));

const userId = "user-1" as UserId;
let providerValues$: Subject<Provider[]>;
const providers$ = jest.fn(() => providerValues$.asObservable());

function provider(id: string, name: string, enabled = true): Provider {
  return new Provider({
    id,
    name,
    enabled,
    userId,
    status: ProviderUserStatusType.Confirmed,
    type: ProviderUserType.ProviderAdmin,
    providerType: ProviderType.Msp,
    useEvents: true,
  } as never);
}

function renderPage() {
  const services = new Map<unknown, unknown>([
    [AccountService, { activeAccount$: of({ id: userId }) }],
    [ProviderService, { providers$ }],
    [
      I18nService,
      {
        t: (key: string) => key,
        collator: new Intl.Collator("en"),
      },
    ],
    [
      ConfigService,
      {
        getFeatureFlag$: (flag: FeatureFlag) => of(flag === FeatureFlag.VFO1Foundation),
      },
    ],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };

  return render(
    <ServicesProvider locator={locator}>
      <ProvidersPage />
    </ServicesProvider>,
  );
}

describe("unit 27 package b provider list", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    providerValues$ = new Subject<Provider[]>();
    document.body.classList.add("layout_frontend");
  });

  it("loads the active user's providers, sorts them, and removes the frontend layout class", async () => {
    renderPage();

    expect(screen.getByText("loading")).not.toBeNull();
    act(() => {
      providerValues$.next([
        provider("provider-2", "Zulu Services"),
        provider("provider-1", "Alpha Services"),
      ]);
    });

    const links = Array.from(document.querySelectorAll("a"));
    expect(links.map((link) => link.textContent)).toEqual(["Alpha Services", "Zulu Services"]);
    expect(links[0].getAttribute("href")).toBe("#/providers/provider-1");
    expect(providers$).toHaveBeenCalledWith(userId);
    expect(document.body.classList.contains("layout_frontend")).toBe(false);
  });

  it("shows the route title in the header like Angular's titleId fallback", () => {
    renderPage();

    expect(document.querySelector("header")?.textContent).toBe("providers");
  });

  it("marks disabled providers accessibly", async () => {
    renderPage();
    act(() => providerValues$.next([provider("provider-1", "Disabled Services", false)]));

    expect(document.querySelector("a")?.textContent).toBe("Disabled Services");
    expect(screen.getByText("providerIsDisabled")).not.toBeNull();
    expect(screen.getByTitle("providerIsDisabled")).not.toBeNull();
  });

  it("matches the Angular empty state by rendering no table", async () => {
    renderPage();
    act(() => providerValues$.next([]));

    await waitFor(() => expect(screen.queryByText("loading")).toBeNull());
    expect(document.querySelector("bit-table")).toBeNull();
  });
});
