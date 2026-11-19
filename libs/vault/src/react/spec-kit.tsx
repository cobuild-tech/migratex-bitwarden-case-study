import { Router } from "@angular/router";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogRef, DialogScope } from "@bitwarden/react-components";
import {
  Navigation,
  NavigationCommands,
  NavigationProvider,
  ServiceLocator,
  ServicesProvider,
} from "@bitwarden/react-core";

/** Test-only: renders React vault pieces with a token → mock map. */
export function renderWithServices(
  element: ReactElement,
  services: Array<[unknown, unknown]> = [],
  options: {
    dialogData?: unknown;
    navigate?: jest.Mock;
    /** Overrides for the test navigation, such as `isActive$`. */
    navigation?: Partial<Navigation>;
  } = {},
) {
  const map = new Map<unknown, unknown>([
    [
      I18nService,
      {
        t: (key: string, ...args: unknown[]) => {
          const values = args.filter((a) => a !== undefined);
          return values.length ? `${key}:${values.join(",")}` : key;
        },
        translationLocale: "en-US",
      },
    ],
    [PlatformUtilsService, { copyToClipboard: jest.fn(), isDev: () => false }],
    ...services,
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => {
      if (!map.has(token)) {
        throw new Error(`Missing service: ${(token as { name?: string }).name}`);
      }
      return map.get(token) as T;
    },
    getOptional: <T,>(token: abstract new (...args: never[]) => T) => (map.get(token) as T) ?? null,
  };
  const navigate = options.navigate ?? jest.fn().mockResolvedValue(true);
  const router = map.get(Router) as
    | {
        createUrlTree: (commands: unknown[], options?: { queryParamsHandling?: string }) => unknown;
        serializeUrl: (tree: unknown) => string;
      }
    | undefined;
  const createHref = router
    ? (
        commands: NavigationCommands,
        navigationOptions: { queryParamsHandling?: "merge" | "preserve" } = {},
      ) =>
        `#${router.serializeUrl(
          router.createUrlTree(typeof commands === "string" ? [commands] : [...commands], {
            queryParamsHandling: navigationOptions.queryParamsHandling,
          }),
        )}`
    : undefined;
  const close = jest.fn().mockResolvedValue({ closed: true });
  const setDisableClose = jest.fn();
  const ref = { close, setDisableClose } as unknown as DialogRef<unknown, unknown>;
  const wrap = (child: ReactElement) => (
    <ServicesProvider locator={locator}>
      <NavigationProvider
        navigation={{
          navigate,
          createHref,
          params$: of({}),
          queryParams$: of({}),
          ...options.navigation,
        }}
      >
        <DialogScope dialogRef={ref} data={options.dialogData}>
          {child}
        </DialogScope>
      </NavigationProvider>
    </ServicesProvider>
  );
  const result = render(wrap(element));
  return {
    ...result,
    rerender: (next: ReactElement) => result.rerender(wrap(next)),
    navigate,
    close,
    setDisableClose,
  };
}

/**
 * `libs/vault/test.setup.ts` replaces `getComputedStyle`, which breaks accessible-name queries;
 * find buttons by their `aria-label` or text instead.
 */
export function buttonsNamed(name: string): HTMLButtonElement[] {
  return Array.from(document.querySelectorAll("button")).filter(
    (b) => b.getAttribute("aria-label") === name || b.textContent?.trim() === name,
  );
}

export function buttonNamed(name: string): HTMLButtonElement {
  const [button] = buttonsNamed(name);
  if (!button) {
    throw new Error(`No button named ${name}`);
  }
  return button;
}
