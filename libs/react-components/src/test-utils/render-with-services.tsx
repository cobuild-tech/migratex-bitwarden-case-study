import { render, RenderOptions } from "@testing-library/react";
import { ReactElement, ReactNode } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

/**
 * Mirrors the CL's `I18nMockService`: looks the key up in the table and fills `__$1__`-style
 * placeholders. Unknown keys come back as-is.
 */
export function mockI18n(table: Record<string, string>): Pick<I18nService, "t"> {
  return {
    t: (id: string, ...params: (string | number | undefined)[]) => {
      let value = table[id] ?? id;
      params.forEach((p, i) => {
        value = value.replace(`__$${i + 1}__`, String(p ?? ""));
      });
      return value;
    },
  };
}

export function renderWithServices(
  ui: ReactElement,
  {
    i18n = {},
    services = new Map(),
    ...options
  }: {
    i18n?: Record<string, string>;
    /** Extra service mocks, keyed by token. Tokens not listed resolve to `null` when optional. */
    services?: Map<unknown, unknown>;
  } & RenderOptions = {},
) {
  const i18nService = mockI18n(i18n);
  const getOptional = <T,>(token: unknown): T | null => {
    if (token === I18nService) {
      return i18nService as T;
    }
    return (services.get(token) as T) ?? null;
  };
  const locator: ServiceLocator = {
    get: <T,>(token: unknown) => {
      const service = getOptional<T>(token);
      if (service == null) {
        throw new Error(`No mock for ${String(token)}`);
      }
      return service;
    },
    getOptional,
  };
  const Wrapper = ({ children }: { children?: ReactNode }) => (
    <ServicesProvider locator={locator}>{children}</ServicesProvider>
  );
  return render(ui, { wrapper: Wrapper, ...options });
}
