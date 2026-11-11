import { EnvironmentInjector, Injector, Provider } from "@angular/core";
import { ReactNode, useEffect, useState } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

/** One `I18nMockService` table entry: a string with `__$1__` placeholders, or a function. */
export type StoryMessage = string | ((...params: (string | number | undefined)[]) => string);
export type StoryMessages = Record<string, StoryMessage>;

/**
 * What an importer story needs, the React counterpart of an Angular story's `moduleMetadata`:
 * the i18n table, the Angular providers (the login UIs still `inject()` theirs), and the
 * React-only service tokens. The specs build the same services from this, so a story whose mocks
 * drift from what the component resolves fails a test, not just in Storybook.
 */
export interface ImporterStorySetup {
  messages: StoryMessages;
  /** Angular providers, `useValue` only. */
  providers?: Provider[];
  /** `[token, mock]` pairs resolved ahead of the Angular injector. */
  react?: [unknown, unknown][];
  /** Builds an Angular injector (zoneless app) only when a component needs one. */
  needsInjector?: boolean;
}

/** `I18nMockService` semantics, reporting each missing key to `onMissing`. */
export function storyI18n(
  messages: StoryMessages,
  onMissing?: (key: string) => void,
): Pick<I18nService, "t" | "translate"> & { collator: Intl.Collator } {
  const t = (id: string, ...params: (string | number | undefined)[]) => {
    const entry = messages[id];
    if (entry === undefined) {
      onMissing?.(id);
      return id;
    }
    if (typeof entry === "function") {
      return entry(...params);
    }
    let value = entry;
    params.forEach((p, i) => (value = value.replace(`__$${i + 1}__`, String(p ?? ""))));
    return value;
  };
  return { t, translate: t, collator: new Intl.Collator("en") } as never;
}

/** Resolves React tokens first, then the Angular injector, like the web app's locator. */
export function storyLocator(
  react: Map<unknown, unknown>,
  injector: Injector | null,
): ServiceLocator {
  const getOptional = <T,>(token: unknown): T | null => {
    if (react.has(token)) {
      return react.get(token) as T;
    }
    return (injector?.get(token as never, null, { optional: true }) as T) ?? null;
  };
  return {
    get: <T,>(token: unknown) => {
      const service = getOptional<T>(token);
      if (service == null) {
        throw new Error(`No story mock for ${String((token as { name?: string })?.name ?? token)}`);
      }
      return service;
    },
    getOptional,
  } as ServiceLocator;
}

/** Story wrapper: provides the setup's services, booting an Angular root injector if needed. */
export function ImporterStoryHost({
  setup,
  children,
}: {
  setup: ImporterStorySetup;
  children: ReactNode;
}) {
  const [injector, setInjector] = useState<EnvironmentInjector | null>(null);
  const i18n = storyI18n(setup.messages);
  const providers: Provider[] = [
    { provide: I18nService, useValue: i18n },
    ...(setup.providers ?? []),
  ];

  useEffect(() => {
    let disposed = false;
    let destroy: (() => void) | undefined;
    if (!setup.needsInjector) {
      return;
    }
    void (async () => {
      await import("@angular/compiler");
      const { createApplication } = await import("@angular/platform-browser");
      const app = await createApplication({ providers });
      destroy = () => app.destroy();
      if (disposed) {
        destroy();
        return;
      }
      setInjector(app.injector);
    })();
    return () => {
      disposed = true;
      destroy?.();
    };
    // The setup is fixed per story.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (setup.needsInjector && injector == null) {
    return null;
  }
  const react = new Map<unknown, unknown>([
    [I18nService, i18n],
    ...(setup.react ?? []),
    ...(injector ? ([[EnvironmentInjector, injector]] as [unknown, unknown][]) : []),
  ]);
  const fallback = injector ?? Injector.create({ providers: providers as never });
  return <ServicesProvider locator={storyLocator(react, fallback)}>{children}</ServicesProvider>;
}

/** Stand-in for `storybook/actions`, which the specs can't load. */
export const storyAction =
  (name: string) =>
  (...args: unknown[]) =>
    console.log(`[action] ${name}`, ...args);
