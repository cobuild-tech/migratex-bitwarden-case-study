import { ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Outlet } from "react-router";
import { map } from "rxjs";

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
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { StateService } from "@bitwarden/common/platform/abstractions/state.service";
import { ServerNotificationsService } from "@bitwarden/common/platform/server-notifications";
import { StateEventRunnerService } from "@bitwarden/common/platform/state";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { InternalFolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { BiometricStateService, KeyService } from "@bitwarden/key-management";
import {
  DialogHost,
  DialogService,
  ReactDialogService,
  ToastContainer,
  ToastService,
} from "@bitwarden/react-components";
import { useNavigate, useObservable, useService } from "@bitwarden/react-core";
import { LockService } from "@bitwarden/unlock";

import { ActivityTracker } from "./activity-tracker";
import { AppLoadingState } from "./app-loading-state";
import { logOut } from "./app-logout";
import { AppMessage, handleAppMessage } from "./app-messages";
import { useDocumentTitle } from "./use-document-title";
import { useRouterFocusManager } from "./use-router-focus-manager";

const BROADCASTER_SUBSCRIPTION_ID = "AppComponent";

/**
 * React port of `AppComponent`: the root route element. It owns what the Angular shell owned that
 * is not a layout: the broadcaster message switch, logout cleanup, activity/idle tracking, device
 * trust toast listeners, document language, router focus, the tab title and the toast container.
 * Render it under `ReactAppProviders` and the router; the route `Outlet` is the page.
 *
 * `children` replaces the `Outlet` (tests).
 */
export function App({ children }: { children?: ReactNode }) {
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const broadcasterService = useService(BroadcasterService);
  const deviceTrustToastService = useService(DeviceTrustToastService);
  const documentLangSetter = useService(DocumentLangSetter);
  const accountService = useService(AccountService);
  const authService = useService(AuthService);
  const dialogService = useService(DialogService);
  const serverNotificationsService = useService(ServerNotificationsService);
  const unlocked$ = useMemo(
    () =>
      authService.activeAccountStatus$.pipe(
        map((status) => status === AuthenticationStatus.Unlocked),
      ),
    [authService],
  );

  const deps = {
    navigate,
    accountService,
    lockService: useService(LockService),
    configService: useService(ConfigService),
    dialogService,
    platformUtilsService: useService(PlatformUtilsService),
    toastService: useService(ToastService),
    organizationService: useService(InternalOrganizationServiceAbstraction),
    eventUploadService: useService(EventUploadService),
    authService,
    keyService: useService(KeyService),
    cipherService: useService(CipherService),
    folderService: useService(InternalFolderService),
    biometricStateService: useService(BiometricStateService),
    stateEventRunnerService: useService(StateEventRunnerService),
    stateService: useService(StateService),
    tokenService: useService(TokenService),
    processReloadService: useService(ProcessReloadServiceAbstraction),
  };

  const showLoading = useCallback(() => {
    setLoading(true);
    document.body.classList.add("layout_frontend");
  }, []);

  useDocumentTitle();
  useRouterFocusManager();

  // `deviceTrustToastService.setupListeners$.pipe(takeUntilDestroyed()).subscribe()`: the
  // listeners run for as long as the shell is mounted.
  const setupListeners$ = useMemo(
    () => deviceTrustToastService.setupListeners$,
    [deviceTrustToastService],
  );
  useObservable(setupListeners$, undefined);

  // `documentLangSetter.start()`
  useEffect(() => {
    const subscription = documentLangSetter.start();
    return () => subscription.unsubscribe();
  }, [documentLangSetter]);

  // Activity and idle tracking.
  useEffect(() => {
    return new ActivityTracker(accountService, serverNotificationsService).start(window);
  }, [accountService, serverNotificationsService]);

  // The broadcaster callback always sees the latest deps without resubscribing: services are
  // singletons and `navigate` is stable, so this only guards against a stale closure.
  const latest = useRef({ deps, showLoading });
  useEffect(() => {
    latest.current = { deps, showLoading };
  });

  useEffect(() => {
    // Not an observable: `BroadcasterService.subscribe` registers a callback under an id.
    // eslint-disable-next-line no-restricted-syntax
    broadcasterService.subscribe(BROADCASTER_SUBSCRIPTION_ID, (message) => {
      const { deps: current, showLoading: show } = latest.current;
      void handleAppMessage(message as AppMessage, {
        ...current,
        logOut: (redirect?: boolean) => logOut({ ...current, showLoading: show }, redirect),
      });
    });
    return () => broadcasterService.unsubscribe(BROADCASTER_SUBSCRIPTION_ID);
  }, [broadcasterService]);

  return (
    <>
      {loading ? <AppLoadingState /> : (children ?? <Outlet />)}
      {dialogService instanceof ReactDialogService && (
        <DialogHost service={dialogService} unlocked$={unlocked$} />
      )}
      <ToastContainer />
    </>
  );
}
