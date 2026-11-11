import { act, fireEvent, render } from "@testing-library/react";
import type { ComponentProps } from "react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ImportOption, UpgradeImportType } from "../models";

import { ImportSourceSelect } from "./import-source-select";

// Same fixture as the Angular `import-source-select.component.spec.ts`.
jest.mock("../models", () => {
  const actual = jest.requireActual("../models");

  function buildOption(overrides: Partial<ImportOption> & { id: string }): ImportOption {
    return {
      name: overrides.id,
      featuredImporter: false,
      isBrowser: false,
      acceptedFileTypes: ["csv"],
      pasteFormats: ["csv"],
      hasDirectImporter: false,
      loaders: [],
      ...overrides,
    };
  }

  return {
    ...actual,
    importUpgradeOptions: [
      buildOption({ id: "chromecsv", name: "Chrome", isBrowser: true }),
      buildOption({ id: "firefoxcsv", name: "Firefox (csv)", isBrowser: true }),
      buildOption({ id: "1password", name: "1Password" }),
      buildOption({ id: "lastpasscsv", name: "LastPass" }),
      buildOption({ id: "zohovaultcsv", name: "ZohoVault" }),
      buildOption({ id: "keepercsv", name: "Keeper (csv)" }),
      buildOption({ id: "keeperjson", name: "Keeper (json)" }),
      buildOption({ id: "passworddragonxml", name: "Password Dragon" }),
      buildOption({ id: "unknownvendorfixturecsv", name: "Unknown Vendor Fixture (csv)" }),
    ],
  };
});

const i18n = { t: (key: string) => key, collator: new Intl.Collator("en") };
const locator: ServiceLocator = {
  get: <T,>(token: abstract new (...args: never[]) => T) => {
    if (token === I18nService) return i18n as T;
    throw new Error(`Missing service: ${token.name}`);
  },
  getOptional: <T,>() => null as T | null,
};

type Props = Partial<ComponentProps<typeof ImportSourceSelect>>;

function renderPicker(props: Props = {}) {
  const emitted: UpgradeImportType[] = [];
  const element = (extra: Props = {}) => (
    <ServicesProvider locator={locator}>
      <ImportSourceSelect onContinue={(id) => emitted.push(id)} {...props} {...extra} />
    </ServicesProvider>
  );
  const view = render(element());
  return { emitted, rerender: (extra: Props) => view.rerender(element(extra)) };
}

const cards = () => Array.from(document.querySelectorAll("bit-form-control-card"));
const cardLabels = () =>
  cards().map((card) => card.querySelector("bit-label")!.textContent!.trim());
const radioInputs = () =>
  Array.from(document.querySelectorAll<HTMLInputElement>("input[type=radio]"));
const radioFor = (label: string) =>
  cards()
    .find((card) => card.querySelector("bit-label")!.textContent!.trim() === label)!
    .querySelector<HTMLInputElement>("input")!;
const continueButton = () =>
  document.getElementById("import-source-select_button_continue") as HTMLButtonElement;
const showAllButton = () =>
  document.getElementById("import-source-select_button_show-all") as HTMLButtonElement;
const disclosure = () => document.querySelector("bit-disclosure") as HTMLElement;
const search = (value: string) =>
  fireEvent.change(document.querySelector('input[type="search"]')!, { target: { value } });
const checkedCards = () =>
  radioInputs()
    .filter((radio) => radio.checked)
    .map((radio) => radio.closest("bit-form-control-card")!.textContent!.trim());

describe("ImportSourceSelect (React)", () => {
  it("only checks one radio at a time when the user clicks through real cards, not FormControl.setValue", () => {
    renderPicker();
    const [first, second] = radioInputs();
    fireEvent.click(first);
    expect(first.checked).toBe(true);
    fireEvent.click(second);
    expect(second.checked).toBe(true);
    expect(first.checked).toBe(false);
    expect(radioInputs().filter((r) => r.checked)).toHaveLength(1);
  });

  it("enables and emits Continue after a real click, not just FormControl.setValue", () => {
    const { emitted } = renderPicker();
    fireEvent.click(radioInputs()[0]);
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(continueButton());
    expect(emitted).toEqual(["chromecsv"]);
  });

  it("sets the header's margins explicitly: none under the title, 16px under the subtitle", () => {
    renderPicker();
    const title = document.querySelector("h2")!;
    const subtitle = title.nextElementSibling!;
    expect(title.classList).toContain("tw-mb-0");
    expect(subtitle.classList).toContain("tw-mb-4");
  });

  it("renders every browser, regardless of featured-password-manager status", () => {
    renderPicker();
    expect(cardLabels()).toEqual(expect.arrayContaining(["Chrome", "Firefox"]));
  });

  it("renders only the featured password managers by default", () => {
    renderPicker();
    const labels = cardLabels();
    expect(labels).toEqual(expect.arrayContaining(["1Password", "LastPass"]));
    expect(labels).not.toContain("Zoho Vault");
    expect(labels).not.toContain("Password Dragon");
  });

  it("shows a clean vendor display name, not ImportOption.name's format suffix", () => {
    renderPicker();
    expect(cardLabels()).not.toContain("Firefox (csv)");
    expect(cardLabels()).not.toContain("1Password (1pux/json)");
  });

  it("excludes ids with no picker vendor metadata entry from the grid entirely", () => {
    renderPicker();
    search("unknown vendor");
    expect(cardLabels()).toEqual([]);
  });

  it("excludes the hidden legacy Keeper duplicate ids", () => {
    renderPicker();
    expect(cardLabels()).not.toContain("Keeper (csv)");
    expect(cardLabels()).not.toContain("Keeper (json)");
  });

  it("reveals the remaining password managers when Show all is clicked", () => {
    renderPicker();
    expect(showAllButton()).toBeTruthy();
    fireEvent.click(showAllButton());
    expect(cardLabels()).toEqual(expect.arrayContaining(["Zoho Vault", "Password Dragon"]));
  });

  it("relabels Show all to Show less once the disclosure is open, and back again", () => {
    renderPicker();
    expect(showAllButton().textContent).toContain("importSourceShowAll");
    fireEvent.click(showAllButton());
    expect(showAllButton().textContent).toContain("importSourceShowLess");
    fireEvent.click(showAllButton());
    expect(showAllButton().textContent).toContain("importSourceShowAll");
  });

  it("reveals matching remaining password managers while searching", () => {
    renderPicker();
    search("zoho");
    expect(cardLabels()).toEqual(["Zoho Vault"]);
    expect(disclosure().classList).not.toContain("tw-hidden");
  });

  it("matches search against the display name even when it differs from ImportOption.name", () => {
    renderPicker();
    search("zoho vault");
    expect(cardLabels()).toEqual(["Zoho Vault"]);
  });

  it("keeps a single source of truth for the disclosure's open state across search and manual toggle", () => {
    renderPicker();
    search("zoho");
    expect(cardLabels()).toContain("Zoho Vault");

    fireEvent.click(showAllButton());

    expect(cardLabels()).not.toContain("Zoho Vault");
    expect(disclosure().classList).toContain("tw-hidden");
  });

  it("keeps a selection made from Show all visible after the search that revealed it is cleared", () => {
    renderPicker();
    search("zoho");
    fireEvent.click(radioFor("Zoho Vault"));
    search("");
    expect(cardLabels()).toContain("Zoho Vault");
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
  });

  it("does not reopen Show all just because an unrelated option was selected", () => {
    renderPicker();
    fireEvent.click(showAllButton());
    expect(cardLabels()).toContain("Zoho Vault");
    fireEvent.click(showAllButton());
    expect(cardLabels()).not.toContain("Zoho Vault");
    fireEvent.click(radioFor("Chrome"));
    expect(cardLabels()).not.toContain("Zoho Vault");
  });

  it("shows a no-results message when the search matches nothing", () => {
    renderPicker();
    search("nonexistent-vendor-xyz");
    expect(cardLabels()).toEqual([]);
    expect(document.body.textContent).toContain("noMatchingItems");
  });

  it("keeps Continue disabled until a source is selected, then emits it", () => {
    const { emitted } = renderPicker();
    expect(continueButton().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(radioFor("Chrome"));
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
    fireEvent.click(continueButton());
    expect(emitted).toEqual(["chromecsv"]);
  });

  describe("initialSource", () => {
    it("preselects nothing without it", () => {
      renderPicker();
      expect(checkedCards()).toEqual([]);
    });

    it("preselects a featured vendor and enables Continue", () => {
      const { emitted } = renderPicker({ initialSource: "lastpasscsv" as UpgradeImportType });
      expect(checkedCards()).toEqual([expect.stringContaining("LastPass")]);
      expect(continueButton().getAttribute("aria-disabled")).toBeNull();
      fireEvent.click(continueButton());
      expect(emitted).toEqual(["lastpasscsv"]);
    });

    it("opens Show all and preselects a vendor from the remaining list", () => {
      renderPicker({ initialSource: "zohovaultcsv" as UpgradeImportType });
      expect(checkedCards()).toEqual([expect.stringContaining("Zoho Vault")]);
    });
  });

  it("re-disables Continue when the selected card is filtered out by search", () => {
    const { emitted } = renderPicker();
    fireEvent.click(radioFor("Chrome"));
    expect(continueButton().getAttribute("aria-disabled")).toBeNull();
    search("zoho");
    expect(cardLabels()).not.toContain("Chrome");
    expect(continueButton().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(continueButton());
    expect(emitted).toEqual([]);
  });

  it("falls back to a generic icon tile when an option has no vendor art", () => {
    renderPicker();
    search("password dragon");
    const card = cards()[0];
    expect(card.querySelector("bit-icon-tile")).toBeTruthy();
    expect(card.querySelector("bit-svg")).toBeFalsy();
  });

  it("renders a real vendor icon when one is available", () => {
    renderPicker();
    const card = cards()[0];
    expect(card.querySelector("bit-svg")).toBeTruthy();
    expect(card.querySelector("bit-icon-tile")).toBeFalsy();
  });

  it("swaps to the dark-mode icon variant for vendors that have one, and back again", () => {
    const { rerender } = renderPicker({ isDark: false });
    const onePasswordIcon = () =>
      cards()
        .find((card) => card.querySelector("bit-label")!.textContent!.trim() === "1Password")!
        .querySelector("bit-svg")!.innerHTML;
    const lightIcon = onePasswordIcon();
    act(() => rerender({ isDark: true }));
    expect(onePasswordIcon()).not.toEqual(lightIcon);
    act(() => rerender({ isDark: false }));
    expect(onePasswordIcon()).toEqual(lightIcon);
  });

  // Parity additions for the linkedSignal port (import-source-select.component.ts disclosureOpen).
  it("keeps Show all/less visible while searching", () => {
    renderPicker();
    search("zoho");
    expect(showAllButton().textContent).toContain("importSourceShowLess");
  });

  it("closes the disclosure when the search is cleared unless the selection is in the remaining group", () => {
    renderPicker();
    search("zoho");
    search("");
    expect(cardLabels()).not.toContain("Zoho Vault");
  });

  it("lets Show less collapse even when the selection is in the remaining group", () => {
    renderPicker({ initialSource: "zohovaultcsv" as UpgradeImportType });
    fireEvent.click(showAllButton());
    expect(cardLabels()).not.toContain("Zoho Vault");
    expect(continueButton().getAttribute("aria-disabled")).toBe("true");
  });
});
