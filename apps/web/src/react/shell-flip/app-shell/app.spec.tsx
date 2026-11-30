import { act, render, screen } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createMemoryRouter, RouterProvider, useNavigate as useRouterNavigate } from "react-router";
import { of, Subject } from "rxjs";

import { DeviceTrustToastService } from "@bitwarden/angular/auth/services/device-trust-toast.service.abstraction";
import { DocumentLangSetter } from "@bitwarden/angular/platform/i18n";
import { InternalOrganizationServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AuthService } from "@bitwarden/common/auth/abstractions/auth.service";
import { AuthenticationStatus } from "@bitwarden/common/auth/enums/authentication-status";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { EventUploadService } from "@bitwarden/common/dirt/event-logs";
import { ProcessReloadServiceAbstraction } from "@bitwarden/common/key-management/process-reload";
import { BroadcasterService } from "@bitwarden/common/platform/abstractions/broadcaster.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateService } from "@bitwarden/common/platform/abstractions/state.service";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { StateEventRunnerService } from "@bitwarden/common/platform/state";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { InternalFolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { BiometricStateService, KeyService } from "@bitwarden/key-management";
import { DialogService, ReactToastService, ToastService } from "@bitwarden/react-components";
import {
  ReactRouterNavigationProvider,
  ServiceLocator,
  ServicesProvider,
  ServiceToken,
} from "@bitwarden/react-core";
import { LockService } from "@bitwarden/unlock";

import { App } from "./app";

// jsdom has no fetch classes, which React Router's data router needs to navigate.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { Headers, Request, Response } = require("node-fetch") as typeof import("node-fetch");
Object.assign(globalThis, { Headers, Request, Response });

function setup() {
  const messageCallbacks = new Map<string, (message: { command: string }) => void>();
  const broadcaster = mock<BroadcasterService>();
  broadcaster.subscribe.mockImplementation(
    (id, callback) => void messageCallbacks.set(id, callback),
  );

  const deviceTrust = { setupListeners$: new Subject<void>() };
  const langSubscription = { unsubscribe: jest.fn() };
  const documentLangSetter = { start: jest.fn(() => langSubscription) };
  const i18n = mock<I18nService>();
  i18n.t.mockImplementation((key: string) => key);
  const accountService = mock<AccountService>();
  Object.assign(accountService, { activeAccount$: of({ id: "user-1" }) });
  const dialogService = mock<DialogService>();
  const toastService = new ReactToastService();
  const authService = mock<AuthService>();
  Object.assign(authService, { activeAccountStatus$: of(AuthenticationStatus.Unlocked) });
  authService.authStatusFor$.mockReturnValue(of(AuthenticationStatus.LoggedOut));

  const services = new Map<unknown, unknown>([
    [BroadcasterService, broadcaster],
    [DeviceTrustToastService, deviceTrust],
    [DocumentLangSetter, documentLangSetter],
    [I18nService, i18n],
    [AccountService, accountService],
    [ServerNotificationsService, mock<ServerNotificationsService>()],
    [LockService, mock<LockService>()],
    [ConfigService, mock<ConfigService>()],
    [DialogService, dialogService],
    [PlatformUtilsService, mock<PlatformUtilsService>()],
    [ToastService, toastService],
    [InternalOrganizationServiceAbstraction, mock<InternalOrganizationServiceAbstraction>()],
    [EventUploadService, mock<EventUploadService>()],
    [AuthService, authService],
    [KeyService, mock<KeyService>()],
    [CipherService, mock<CipherService>()],
    [InternalFolderService, mock<InternalFolderService>()],
    [BiometricStateService, mock<BiometricStateService>()],
    [StateEventRunnerService, mock<StateEventRunnerService>()],
    [StateService, mock<StateService>()],
    [TokenService, mock<TokenService>()],
    [ProcessReloadServiceAbstraction, mock<ProcessReloadServiceAbstraction>()],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: ServiceToken<T>) => services.get(token) as T,
    getOptional: <T,>(token: ServiceToken<T>) => (services.get(token) as T) ?? null,
  };

  let goTo!: (path: string, state?: unknown) => void;
  function Probe() {
    const navigate = useRouterNavigate();
    goTo = (path, state) => navigate(path, { state });
    return null;
  }

  const router = createMemoryRouter(
    [
      {
        path: "*",
        element: (
          <ServicesProvider locator={locator}>
            <ReactRouterNavigationProvider>
              <Probe />
              <App>page</App>
            </ReactRouterNavigationProvider>
          </ServicesProvider>
        ),
      },
    ],
    { initialEntries: ["/vault"] },
  );
  const view = render(<RouterProvider router={router} />);
  return {
    ...view,
    messageCallbacks,
    broadcaster,
    deviceTrust,
    documentLangSetter,
    langSubscription,
    dialogService,
    i18n,
    goTo: (path: string, state?: unknown) => act(() => goTo(path, state)),
  };
}

describe("App", () => {
  afterEach(() => {
    document.body.classList.remove("layout_frontend");
    document.documentElement.lang = "";
  });

  it("renders the page and the toast container", () => {
    const { container } = setup();
    expect(screen.getByText("page")).toBeTruthy();
    expect(container.querySelector("bit-toast-container")).not.toBeNull();
  });

  it("subscribes to the broadcaster as AppComponent and unsubscribes on unmount", () => {
    const { broadcaster, unmount } = setup();
    expect(broadcaster.subscribe).toHaveBeenCalledWith("AppComponent", expect.any(Function));
    unmount();
    expect(broadcaster.unsubscribe).toHaveBeenCalledWith("AppComponent");
  });

  it("starts the document language setter and the device trust listeners, and stops them", () => {
    const { documentLangSetter, deviceTrust, langSubscription, unmount } = setup();
    expect(documentLangSetter.start).toHaveBeenCalledTimes(1);
    expect(deviceTrust.setupListeners$.observed).toBe(true);
    unmount();
    expect(langSubscription.unsubscribe).toHaveBeenCalled();
    expect(deviceTrust.setupListeners$.observed).toBe(false);
  });

  it("shows the loading state and layout_frontend when a logout message arrives", async () => {
    const { messageCallbacks, container } = setup();
    expect(document.body.classList.contains("layout_frontend")).toBe(false);
    await act(async () => {
      messageCallbacks.get("AppComponent")!({ command: "logout" });
      await Promise.resolve();
    });
    expect(document.body.classList.contains("layout_frontend")).toBe(true);
    expect(screen.queryByText("page")).toBeNull();
    expect(container.querySelector(".spinner-container")).not.toBeNull();
  });

  it("sets the tab title from the product name", () => {
    setup();
    expect(document.title).toBe("bitWebVault");
  });

  it("uses the Secrets Manager product name under /sm/", async () => {
    const { goTo } = setup();
    await goTo("/sm/abc/projects");
    expect(document.title).toBe("bitSecretsManager");
  });

  it("focuses <main> after a navigation but not on the first render", async () => {
    const main = document.createElement("main");
    main.tabIndex = -1;
    document.body.appendChild(main);
    try {
      const { goTo } = setup();
      expect(document.activeElement).not.toBe(main);
      await goTo("/other");
      expect(document.activeElement).toBe(main);
    } finally {
      main.remove();
    }
  });

  it("leaves focus alone when the navigation opts out with focusAfterNav: false", async () => {
    const main = document.createElement("main");
    main.tabIndex = -1;
    document.body.appendChild(main);
    try {
      const { goTo } = setup();
      await goTo("/other", { focusAfterNav: false });
      expect(document.activeElement).not.toBe(main);
    } finally {
      main.remove();
    }
  });

  it("focuses the selector given in focusAfterNav", async () => {
    const target = document.createElement("div");
    target.id = "target";
    target.tabIndex = -1;
    document.body.appendChild(target);
    try {
      const { goTo } = setup();
      await goTo("/other", { focusAfterNav: "#target" });
      expect(document.activeElement).toBe(target);
    } finally {
      target.remove();
    }
  });
});
