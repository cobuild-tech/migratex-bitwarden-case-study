import { fireEvent, render, screen } from "@testing-library/react";
import type { ComponentProps } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ImportSourceSelect, isImportPickerVendor } from "@bitwarden/importer-react";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

const messages: Record<string, string> = {
  importSourceSelectTitle: "Import source",
  importSourceSelectDescription: "Choose where your data comes from.",
  importSourceBrowsers: "Browsers",
  importSourcePasswordManagers: "Password managers",
  importSourceShowAll: "Show all",
  importSourceShowLess: "Show less",
  noMatchingItems: "No matching items",
  continue: "Continue",
  search: "Search",
  resetSearch: "Reset search",
  clearSearchTooltip: "Clear search",
};

const i18n = {
  t: (key: string) => messages[key] ?? key,
  collator: new Intl.Collator("en"),
};

const locator: ServiceLocator = {
  get: <T,>(token: abstract new (...args: never[]) => T) => {
    if (token === I18nService) return i18n as T;
    throw new Error(`Missing service: ${token.name}`);
  },
  getOptional: () => null,
};

function renderPicker(props: Partial<ComponentProps<typeof ImportSourceSelect>> = {}) {
  const onContinue = jest.fn();
  render(
    <ServicesProvider locator={locator}>
      <ImportSourceSelect onContinue={onContinue} {...props} />
    </ServicesProvider>,
  );
  return onContinue;
}

function radioFor(label: string): HTMLInputElement {
  return screen.getByText(label).closest("bit-form-control-card")!.querySelector("input")!;
}

describe("React importer source picker", () => {
  it("rejects untrusted route and query values", () => {
    expect(isImportPickerVendor("keeper")).toBe(true);
    expect(isImportPickerVendor("constructor")).toBe(false);
    expect(isImportPickerVendor(undefined)).toBe(false);
  });

  it("keeps Continue disabled until a visible source is selected", () => {
    const onContinue = renderPicker();
    const continueButton = screen.getByText("Continue").closest("button")!;
    expect(continueButton.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(radioFor("LastPass"));
    expect(continueButton.getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(continueButton);
    expect(onContinue).toHaveBeenCalledWith("lastpasscsv");
  });

  it("preselects the query source and opens its hidden section", () => {
    const onContinue = renderPicker({ initialSource: "zohovaultcsv" });
    expect(radioFor("Zoho Vault").checked).toBe(true);
    fireEvent.click(screen.getByText("Continue").closest("button")!);
    expect(onContinue).toHaveBeenCalledWith("zohovaultcsv");
  });

  it("searches clean vendor names and shows the empty state", () => {
    renderPicker();
    const search = document.querySelector('input[type="search"]')!;
    fireEvent.change(search, { target: { value: "Zoho" } });
    expect(radioFor("Zoho Vault")).not.toBeNull();
    fireEvent.change(search, { target: { value: "not a real vendor" } });
    expect(screen.getByText("No matching items")).not.toBeNull();
  });
});
