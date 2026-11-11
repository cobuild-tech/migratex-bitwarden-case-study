import { render, screen } from "@testing-library/react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";

import { useI18n } from "./i18n";
import { ServiceLocator } from "./service-locator";
import { ServicesProvider } from "./services";

function Label() {
  const { t } = useI18n();
  return <p data-testid="label">{t("itemsCount", 3)}</p>;
}

describe("useI18n", () => {
  it("translates through the I18nService, passing placeholders", () => {
    const i18nService = { t: jest.fn((id: string, p1?: string | number) => `${id}:${p1}`) };
    const locator = { get: <T,>() => i18nService as unknown as T, getOptional: (): null => null };

    render(
      <ServicesProvider locator={locator}>
        <Label />
      </ServicesProvider>,
    );

    expect(screen.getByTestId("label")).toHaveTextContent("itemsCount:3");
    expect(i18nService.t).toHaveBeenCalledWith("itemsCount", 3, undefined, undefined);
  });

  it("resolves the I18nService token", () => {
    const get = jest.fn(() => ({ t: () => "" }));

    render(
      <ServicesProvider
        locator={{ get: get as unknown as ServiceLocator["get"], getOptional: (): null => null }}
      >
        <Label />
      </ServicesProvider>,
    );

    expect(get).toHaveBeenCalledWith(I18nService);
  });
});
