import type { Decorator } from "@storybook/react-vite";
import { ReactNode } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServicesProvider, useService } from "@bitwarden/react-core";

/**
 * Adds story-level service mocks on top of the preview's i18n, like an Angular story's
 * `providers`. Tokens not listed resolve to the preview's i18n or nothing.
 */
export function StoryServices({
  services = new Map(),
  messages,
  children,
}: {
  services?: Map<unknown, unknown>;
  /** This story's own `I18nMockService` entries, ahead of the preview's shared table. */
  messages?: Record<string, string | ((...p: (string | number | undefined)[]) => string)>;
  children?: ReactNode;
}) {
  const shared = useService(I18nService);
  const i18n: Pick<I18nService, "t"> = messages
    ? {
        t: (id: string, ...params: (string | number | undefined)[]) => {
          const entry = messages[id];
          if (entry === undefined) {
            return shared.t(id, ...(params as string[]));
          }
          if (typeof entry === "function") {
            return entry(...params);
          }
          let value = entry;
          params.forEach((p, i) => (value = value.replace(`__$${i + 1}__`, String(p ?? ""))));
          return value;
        },
      }
    : shared;
  const getOptional = <T,>(token: unknown): T | null =>
    token === I18nService ? (i18n as T) : ((services.get(token) as T) ?? null);
  return (
    <ServicesProvider
      locator={{
        get: <T,>(token: unknown) => {
          const service = getOptional<T>(token);
          if (service == null) {
            throw new Error(`No story mock for ${String(token)}`);
          }
          return service;
        },
        getOptional,
      }}
    >
      {children}
    </ServicesProvider>
  );
}

/** `StoryServices` as a story decorator, the counterpart of `moduleMetadata({ providers })`. */
export function withServices({
  i18n,
  services,
}: {
  i18n?: Record<string, string | ((...p: (string | number | undefined)[]) => string)>;
  /** `[token, mock]` pairs, like an Angular story's `providers`. */
  services?: Map<unknown, unknown> | [unknown, unknown][];
}): Decorator {
  const serviceMap = services instanceof Map ? services : new Map(services ?? []);
  return function ServicesDecorator(Story) {
    return (
      <StoryServices messages={i18n} services={serviceMap}>
        <Story />
      </StoryServices>
    );
  };
}
