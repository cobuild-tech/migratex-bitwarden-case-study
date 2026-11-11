import { TestBed } from "@angular/core/testing";

import { ClientType } from "@bitwarden/common/enums";
import { announce } from "@bitwarden/react-components";

import {
  ImportResult,
  ImportResultError,
  ImportResultErrorKey,
  UpgradeImportType,
} from "../models";
import { readImportFileContents } from "../services";

import { createHarness, Harness, translatedWith } from "./import-controls.test-harness";

jest.mock("@bitwarden/react-components", () => ({
  ...jest.requireActual("@bitwarden/react-components"),
  announce: jest.fn(() => Promise.resolve()),
}));

jest.mock("../services", () => {
  const actual = jest.requireActual("../services");
  return { ...actual, readImportFileContents: jest.fn(actual.readImportFileContents) };
});

const actualRead = jest.requireActual("../services").readImportFileContents;

/**
 * Scenario-for-scenario port of the manual-mode half of `import-controls.component.spec.ts`:
 * vendor format grouping, file type and paste validation, required validation, method-switch
 * touched state, kdbx credentials and the Bitwarden file password.
 *
 * Angular asserts internal signals (`resolvedFormat()`, `acceptedFileTypesHint()`, control
 * validity); React asserts what they drive: the format the import runs with, the rendered hint,
 * the file input's `accept`, the dropdown's selection and options, and the field errors shown
 * once touched (a blocked submit touches every field, as `markAllAsTouched()` does).
 */
describe("ImportControls (React) manual mode", () => {
  let h: Harness;

  beforeEach(() => {
    TestBed.resetTestingModule();
    jest.mocked(announce).mockClear();
    jest.mocked(readImportFileContents).mockClear();
    jest.mocked(readImportFileContents).mockImplementation(actualRead);
    h = createHarness();
  });

  const file = (name: string, content = "a,b") => new File([content], name);
  /** The format a submit resolves to: what the generic importer or the SDK receives. */
  const resolvedOnSubmit = async (): Promise<UpgradeImportType | undefined> => {
    jest.mocked(readImportFileContents).mockResolvedValue("content");
    h.importService.getImporter.mockReturnValue({} as never);
    h.importService.import.mockResolvedValue(new ImportResult());
    h.importService.getImporter.mockClear();
    h.importService.importWithSdk.mockClear();
    await h.submit();
    return h.importedFormat() as UpgradeImportType | undefined;
  };
  const kdbxVisible = () => h.byId("importer-controls_input_kdbx-password") != null;
  const instructionsText = () => document.querySelector("bit-callout")?.textContent ?? "";
  const touchFile = () => h.submit();

  describe("vendor format grouping", () => {
    it("unions accepted file types across every sibling format", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(h.fileAccept()).toBe(".csv,.json");
      await h.rerender("delinea");
      expect(h.fileAccept()).toBe(".xml,.csv");
    });

    it("lists Bitwarden's accepted types as .csv, .json, matching the acceptance criteria", async () => {
      await h.setup("bitwarden", ClientType.Web);
      expect(translatedWith(h, "importAcceptedFormats", ".csv, .json")).toBe(true);
    });

    it("prefixes each extension with a dot in the hint text, unlike the raw acceptedFileTypes", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(translatedWith(h, "importAcceptedFormats", ".csv, .json")).toBe(true);
      h.i18nService.t.mockClear();
      await h.setMethod("paste");
      expect(translatedWith(h, "importAcceptedFormats", ".csv, .json")).toBe(true);
    });

    it("narrows the hint to the seeded default for a format dropdown vendor (KeePass)", async () => {
      await h.setup("keepass", ClientType.Web);
      expect(h.fileAccept()).toBe(".kdbx");
      expect(translatedWith(h, "importAcceptedFormats", ".kdbx")).toBe(true);

      h.i18nService.t.mockClear();
      await h.pickFormat(".xml");
      expect(translatedWith(h, "importAcceptedFormats", ".xml")).toBe(true);
    });

    it("narrows the hint to the format the user picked from the dropdown (KeePass)", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".kdbx");
      expect(h.fileAccept()).toBe(".kdbx");
      h.i18nService.t.mockClear();
      await h.pickFormat(".csv");
      expect(translatedWith(h, "importAcceptedFormats", ".csv")).toBe(true);
    });

    it("advertises only .1pux for a 1Password upload and .json for paste, while the file input still accepts .json", async () => {
      await h.setup("1password", ClientType.Web);
      expect(translatedWith(h, "importAcceptedFormats", ".1pux")).toBe(true);
      expect(h.fileAccept()).toContain(".json");

      h.i18nService.t.mockClear();
      await h.setMethod("paste");
      expect(translatedWith(h, "importAcceptedFormats", ".json")).toBe(true);
    });

    it("keeps 1Password's hint on the selection when a file is chosen, and only a new pick changes it", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      h.i18nService.t.mockClear();
      await h.flush();
      expect(h.fileAccept()).toBe(".1pux,.json");

      h.i18nService.t.mockClear();
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      expect(translatedWith(h, "importAcceptedFormats", ".csv")).toBe(true);
    });

    it("narrows the paste hint to the seeded default, then to the picked format's pasteFormats", async () => {
      await h.setup("keepass", ClientType.Web);
      h.i18nService.t.mockClear();
      await h.setMethod("paste");
      // kdbx can't be pasted, so the seed skips it.
      expect(h.formatLabel()).toBe(".xml");
      expect(translatedWith(h, "importAcceptedFormats", ".xml")).toBe(true);

      h.i18nService.t.mockClear();
      await h.pickFormat(".csv");
      expect(translatedWith(h, "importAcceptedFormats", ".csv")).toBe(true);
    });

    it("keeps the selection when the method changes, if the new method can offer it", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".csv");
      expect(h.fileAccept()).toBe(".csv");

      await h.setMethod("paste");
      expect(h.formatLabel()).toBe(".csv");
    });

    it("re-seeds a pasteable default when the method changes and the selection can't be pasted (kdbx)", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".kdbx");
      await h.setMethod("paste");
      expect(h.formatLabel()).toBe(".xml");
    });

    it("restores a kdbx selection and its credentials after a file, paste, file round trip (KeePass)", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(file("vault.kdbx"));
      expect(kdbxVisible()).toBe(true);

      await h.setMethod("paste");
      expect(h.formatLabel()).toBe(".xml");

      await h.setMethod("file");
      expect(h.formatLabel()).toBe(".kdbx");
      expect(kdbxVisible()).toBe(true);
    });

    it("does not carry a remembered selection from one vendor to the next", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".csv");
      await h.setMethod("paste");
      await h.setMethod("file");

      await h.rerender("1password");
      await h.setMethod("paste");
      await h.setMethod("file");

      expect(h.formatLabel()).toBe(".1pux/.json");
    });

    it("keeps the selection and hint when a different file replaces the chosen one", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      expect(h.fileAccept()).toBe(".csv");

      await h.chooseFile(file("other.csv"));
      expect(h.formatLabel()).toBe("1Password 6 and 7 Mac .csv");
      expect(h.fileAccept()).toBe(".csv");
    });

    it("keeps fileAccept() as the full union for a vendor with no format dropdown", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(h.fileAccept()).toBe(".csv,.json");
    });

    it("makes fileAccept() follow the selected format for a vendor with a format dropdown (KeePass), like the hint", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".kdbx");
      expect(h.fileAccept()).toBe(".kdbx");
      await h.pickFormat(".xml");
      expect(h.fileAccept()).toBe(".xml");
      await h.pickFormat(".csv");
      expect(h.fileAccept()).toBe(".csv");
    });

    it("makes fileAccept() follow 1Password's selection, unchanged by choosing a file", async () => {
      await h.setup("1password", ClientType.Web);
      expect(h.fileAccept()).toBe(".1pux,.json");
      await h.chooseFile(file("export.csv"));
      expect(h.fileAccept()).toBe(".1pux,.json");
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      expect(h.fileAccept()).toBe(".csv");
    });

    it("binds the method radio group's block input to true, so it actually renders stacked vertically", async () => {
      await h.setup("dashlane", ClientType.Web);
      const radios = document.querySelectorAll("bit-radio-group bit-radio-button");
      expect(radios.length).toBe(2);
      radios.forEach((radio) => expect(radio.className).toContain("tw-block"));
    });

    it("applies the deep-selector margin override to the file-upload element", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(document.querySelector("bit-file-upload")?.className).toContain(
        "[&_bit-form-field]:!tw-mb-0",
      );
    });

    it("renders formatChoice as a dropdown, labeled with the vendor name, not a radio group", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      expect(h.byId(h.formatSelect)).toBeTruthy();
      expect(h.text()).toContain("importVendorFileType");
      expect(document.querySelectorAll("bit-radio-group").length).toBe(1);
    });

    it("labels an unambiguous always-prompt format with a bare extension, not the full descriptive name", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(file("export.kdbx"));
      expect(h.formatLabels()[0]).toBe(".kdbx");
    });

    it("lists every format with the same labels before and after a csv upload (Windows vs. Mac csv keep their full names)", async () => {
      await h.setup("1password", ClientType.Web);
      const before = h.formatLabels();
      await h.chooseFile(file("export.csv"));
      expect(h.formatLabels()).toEqual(before);
      expect(before).toEqual([
        ".1pux/.json",
        ".1pif",
        "1Password 6 and 7 Mac .csv",
        "1Password 6 and 7 Windows .csv",
      ]);
    });

    it("falls back to the full descriptive label for a shared extension even outside a disambiguation prompt", async () => {
      await h.setup("1password", ClientType.Web);
      expect(h.formatLabels()).toEqual([
        ".1pux/.json",
        ".1pif",
        "1Password 6 and 7 Mac .csv",
        "1Password 6 and 7 Windows .csv",
      ]);
    });

    it("keeps the .1pux/.json label for 1password1pux even once a real .json file resolves it", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.json"));
      expect(await resolvedOnSubmit()).toBe("1password1pux");
      expect(h.formatLabels()[0]).toBe(".1pux/.json");
    });

    it("keeps a pre-file dropdown pick when it's still valid for the first file chosen, instead of discarding it", async () => {
      await h.setup("1password", ClientType.Web);
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      await h.chooseFile(file("export.csv"));
      expect(h.formatLabel()).toBe("1Password 6 and 7 Mac .csv");
      expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");
    });

    it("keeps the selection across a SECOND file with the same extension", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("first.csv"));
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      await h.chooseFile(file("second.csv"));
      expect(h.formatLabel()).toBe("1Password 6 and 7 Mac .csv");
      expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");
    });

    it("keeps the seeded default through the first file, and the selection decides the format, not the extension", async () => {
      await h.setup("1password", ClientType.Web);
      expect(h.formatLabel()).toBe(".1pux/.json");
      await h.chooseFile(file("export.csv"));
      expect(h.formatLabel()).toBe(".1pux/.json");
      // .csv isn't one of .1pux's types, so the file field blocks the submit.
      expect(await resolvedOnSubmit()).toBeUndefined();
      expect(h.errors()).toEqual(["fileTypeNotSupported"]);
    });

    it("falls back to the candidate's name if it declares no accepted file type (file mode) or paste format (paste mode)", async () => {
      // An option with no extensions is labelled by its name. KeePass kdbx has no paste format,
      // so it's dropped in paste mode; there's no fixture without a file type to reach the label.
      await h.setup("keepass", ClientType.Web);
      await h.setMethod("paste");
      expect(h.formatLabels()).toEqual([".xml", ".csv"]);
    });

    it("labels by pasteFormats in paste mode, not acceptedFileTypes — there's no file extension to show", async () => {
      await h.setup("1password", ClientType.Web);
      await h.setMethod("paste");
      expect(h.formatLabels()).toEqual([
        ".1pux/.json",
        ".1pif",
        "1Password 6 and 7 Mac .csv",
        "1Password 6 and 7 Windows .csv",
      ]);
    });

    it("does not need disambiguation for a vendor with no extension collision", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      expect(h.byId(h.formatSelect)).toBeFalsy();
      expect(await resolvedOnSubmit()).toBe("dashlanecsv");
    });

    it("never renders the format dropdown for an ordinary vendor, with or without a file chosen", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(h.byId(h.formatSelect)).toBeFalsy();
      await h.chooseFile(file("export.csv"));
      expect(h.byId(h.formatSelect)).toBeFalsy();
    });

    it("shows the resolved sibling format's own instructions once one resolves, not the vendor default", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(instructionsText()).toContain("importDashlaneCsvInstructions");
      await h.chooseFile(file("export.json"));
      expect(instructionsText()).toContain("importDashlaneJsonInstructions");
    });

    it("resolves Keeper's manual-mode file to a real parseable format, not the direct-import pseudo-format", async () => {
      await h.setup("keeper", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      expect(await resolvedOnSubmit()).toBe("keepercsv");
      await h.chooseFile(file("export.json"));
      expect(await resolvedOnSubmit()).toBe("keeperjson");
    });

    it("keeps showing Keeper's help link once a file resolves, even though keepercsv/keeperjson have no instructions of their own", async () => {
      await h.setup("keeper", ClientType.Web);
      expect(document.querySelector("bit-callout a")).toBeTruthy();
      await h.chooseFile(file("export.csv"));
      expect(document.querySelector("bit-callout a")).toBeTruthy();
    });

    it("resolves 1Password's csv file to whichever csv format is selected, and leaves the dropdown's items alone", async () => {
      await h.setup("1password", ClientType.Web);
      const before = h.formatLabels();
      await h.chooseFile(file("export.csv"));
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      expect(h.formatLabels()).toEqual(before);
      expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");

      await h.pickFormat("1Password 6 and 7 Windows .csv");
      expect(await resolvedOnSubmit()).toBe("1passwordwincsv");
    });

    it("lets the selection, not the file's extension, decide the format (.1pif file with .1pux selected)", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.1pux"));
      expect(await resolvedOnSubmit()).toBe("1password1pux");

      await h.chooseFile(file("export.1pif"));
      expect(h.formatLabel()).toBe(".1pux/.json");

      await h.pickFormat(".1pif");
      expect(await resolvedOnSubmit()).toBe("1password1pif");
    });

    it("keeps the dropdown's items identical after a file of every extension is chosen (KeePass)", async () => {
      await h.setup("keepass", ClientType.Web);
      const before = h.formatLabels();
      expect(before).toEqual([".kdbx", ".xml", ".csv"]);
      for (const name of ["export.kdbx", "export.xml", "export.csv"]) {
        await h.chooseFile(file(name));
        expect(h.formatLabels()).toEqual(before);
      }
    });

    it("resolves an always-prompt vendor's dropdown pick before any file is chosen, instead of leaving it decorative", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".kdbx");
      expect(kdbxVisible()).toBe(true);
    });

    it("re-enables and re-seeds formatChoice after re-selecting a same-named file, instead of leaving it stuck blank", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(file("Database.kdbx"));
      expect(kdbxVisible()).toBe(true);
      await h.chooseFile(file("Database.kdbx"));
      expect(h.formatLabel()).toBe(".kdbx");
      expect(kdbxVisible()).toBe(true);
    });

    it("still reports unresolved for an always-prompt vendor once a file is chosen that matches no format, and leaves the dropdown alone", async () => {
      await h.setup("1password", ClientType.Web);
      const before = h.formatLabel();
      await h.chooseFile(file("export.pdf"));
      await touchFile();
      expect(h.formatLabel()).toBe(before);
      expect(h.errors()).toEqual(["fileTypeNotSupported"]);
      expect(h.byId(h.formatSelect)).toBeTruthy();
    });

    it("blocks submit() with the inline unsupported-type error on the file field for an always-prompt vendor, not a spurious format error", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.pdf"));
      await h.clickContinue();
      expect(h.errors()).toEqual(["fileTypeNotSupported"]);
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.importService.import).not.toHaveBeenCalled();
    });

    // Angular's direct `onContinue()` call reaches a 'selectFileUnsupportedType' toast. In React,
    // `submit()` is the only way in, and its validators stop an unsupported file inline first.
    it("blocks submit() inline for an unsupported file on an ordinary vendor, with no toast (Dashlane .pdf)", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(file("export.pdf"));
      await h.clickContinue();
      expect(h.errors()).toEqual(["fileTypeNotSupported"]);
      expect(h.toastService.showToast).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.importService.getImporter).not.toHaveBeenCalled();
    });

    describe("file type validation", () => {
      it("fills the message with the selected format's types, as a localized list (1Password .1pux selected)", async () => {
        await h.setup("1password", ClientType.Web);
        await h.chooseFile(file("export.png"));
        expect(translatedWith(h, "fileTypeNotSupported", ".1pux")).toBe(true);
      });

      it("lists every type of the vendor when no format is selected (Dashlane has no dropdown)", async () => {
        await h.setup("dashlane", ClientType.Web);
        await h.chooseFile(file("export.pdf"));
        expect(translatedWith(h, "fileTypeNotSupported", ".csv or .json")).toBe(true);
      });

      it("lists the selected format's own types, joined with 'or' (KeePass xml)", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.pickFormat(".xml");
        await h.chooseFile(file("vault.kdbx"));
        expect(translatedWith(h, "fileTypeNotSupported", ".xml")).toBe(true);
      });

      it("flags a file that belongs to a sibling format but not the selected one (1Password .1pif selected, csv chosen)", async () => {
        await h.setup("1password", ClientType.Web);
        await h.pickFormat(".1pif");
        await h.chooseFile(file("export.csv"));
        await touchFile();
        expect(h.errors()).toEqual(["fileTypeNotSupported"]);
        expect(h.importService.getImporter).not.toHaveBeenCalled();
      });

      it("re-checks the chosen file when the selection changes, in both directions (KeePass)", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.pickFormat(".xml");
        await h.chooseFile(file("vault.xml"));
        expect(h.errors()).toEqual([]);

        await h.pickFormat(".kdbx");
        expect(h.errors()).toEqual(["fileTypeNotSupported"]);

        await h.pickFormat(".xml");
        expect(h.errors()).toEqual([]);
      });

      it("accepts every extension the selected format accepts, including 1Password's plain .json under .1pux", async () => {
        await h.setup("1password", ClientType.Web);
        for (const name of ["export.1pux", "export.json", "EXPORT.1PUX"]) {
          await h.chooseFile(file(name));
          expect(h.errors()).toEqual([]);
        }
      });

      it("does not validate a file while paste is the method", async () => {
        await h.setup("1password", ClientType.Web);
        await h.chooseFile(file("export.png"));
        expect(h.errors()).toEqual(["fileTypeNotSupported"]);
        await h.setMethod("paste");
        await h.paste('{"a":1}');
        await h.submit();
        expect(h.errors()).toEqual([]);
      });

      it("shows the message on the file field once it is touched", async () => {
        await h.setup("1password", ClientType.Web);
        await h.chooseFile(file("export.png"));
        expect(h.byId("importer-controls_input_file")?.textContent).toContain(
          "fileTypeNotSupported",
        );
      });
    });

    it("does not resolve an ordinary vendor's empty candidate set from a leftover formatChoice value", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(await resolvedOnSubmit()).toBeUndefined();
      expect(h.errors()).toEqual(["inputRequired"]);
    });

    it("keeps the user's format choice when a file with a different extension is chosen", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      await h.chooseFile(file("export.1pux"));
      expect(h.formatLabel()).toBe("1Password 6 and 7 Mac .csv");
    });

    it("lets the user change the choice after a file is chosen, and the new choice decides the format", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("first.csv"));
      await h.pickFormat("1Password 6 and 7 Mac .csv");
      expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");
      await h.pickFormat("1Password 6 and 7 Windows .csv");
      expect(await resolvedOnSubmit()).toBe("1passwordwincsv");
    });

    it("re-derives the filename correctly after switching away from file method and back", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.1pux"));
      await h.setMethod("paste");
      await h.setMethod("file");
      expect(h.byId("importer-controls_input_file")?.textContent).toContain("export.1pux");
      expect(await resolvedOnSubmit()).toBe("1password1pux");
    });

    describe("paste method", () => {
      const csv = "url,username,password\nhttps://example.com,me,hunter2";
      const xml = '<?xml version="1.0"?><root></root>';

      it("offers every paste-capable format once content is present, for a vendor whose siblings aren't shape-narrowable (1Password)", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        await h.paste('{"some": "json"}');
        expect(h.formatLabels()).toEqual([
          ".1pux/.json",
          ".1pif",
          "1Password 6 and 7 Mac .csv",
          "1Password 6 and 7 Windows .csv",
        ]);
      });

      it("decides the format from the selection, not from what was pasted", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        // The seeded .1pux/.json stays selected; csv content only flags a mismatch against it.
        expect(h.formatLabel()).toBe(".1pux/.json");
        expect(await resolvedOnSubmit()).toBeUndefined();
        expect(h.errors()).toEqual(["pasteContentFormatMismatch"]);
        await h.pickFormat("1Password 6 and 7 Mac .csv");
        expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");
      });

      it("keeps an explicit choice when the content is edited further without changing the candidate set", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        await h.pickFormat("1Password 6 and 7 Mac .csv");
        await h.paste(`${csv}\nmore,rows,here`);
        expect(h.formatLabel()).toBe("1Password 6 and 7 Mac .csv");
        expect(await resolvedOnSubmit()).toBe("1passwordmaccsv");
      });

      it("keeps the seeded formatChoice when content is pasted, and the dropdown's items don't change", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        const before = h.formatLabels();
        expect(h.formatLabel()).toBe(".1pux/.json");
        await h.paste('{"some": "json"}');
        expect(h.formatLabel()).toBe(".1pux/.json");
        expect(h.formatLabels()).toEqual(before);
        expect(await resolvedOnSubmit()).toBe("1password1pux");
      });

      it("shows no candidates until content is actually present", async () => {
        await h.setup("dashlane", ClientType.Web);
        await h.setMethod("paste");
        expect(await resolvedOnSubmit()).toBeUndefined();
        expect(h.errors()).toEqual(["inputRequired"]);
      });

      it("narrows to the single matching format by content shape for a shape-narrowable vendor, needing no explicit choice", async () => {
        await h.setup("dashlane", ClientType.Web);
        await h.setMethod("paste");
        await h.paste('{"some": "json"}');
        expect(h.byId(h.formatSelect)).toBeFalsy();
        expect(await resolvedOnSubmit()).toBe("dashlanejson");
      });

      it("narrows to the csv sibling for a shape-narrowable vendor when the content doesn't look like json/xml", async () => {
        await h.setup("dashlane", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        expect(h.byId(h.formatSelect)).toBeFalsy();
        expect(await resolvedOnSubmit()).toBe("dashlanecsv");
      });

      it("narrows to the xml sibling for a shape-narrowable vendor with an xml/csv pair (Delinea)", async () => {
        await h.setup("delinea", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(xml);
        expect(h.byId(h.formatSelect)).toBeFalsy();
        expect(await resolvedOnSubmit()).toBe("delineaxml");
      });

      it("doesn't list keepasskdbx in the pre-content fallback, since it can't be pasted", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        expect(h.formatLabels()).toEqual([".xml", ".csv"]);
      });

      it("narrows KeePass's xml/csv pair by shape, now that keepassxcsv joined the same picker card", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(xml);
        expect(await resolvedOnSubmit()).toBe("keepass2xml");
      });

      it("keeps KeePass on the selected xml format when csv-looking content is pasted, and flags the mismatch", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        expect(h.formatLabel()).toBe(".xml");
        await h.submit();
        expect(h.errors()).toEqual(["pasteContentFormatMismatch"]);
      });

      it("clears the mismatch error when the selection is changed to match the content", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        await h.submit();
        expect(h.errors()).toEqual(["pasteContentFormatMismatch"]);
        await h.pickFormat(".csv");
        expect(h.errors()).toEqual([]);
        expect(await resolvedOnSubmit()).toBe("keepassxcsv");
      });

      it("clears the mismatch error when the content is edited to match the selection", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste("url,username,password");
        await h.submit();
        expect(h.errors()).toEqual(["pasteContentFormatMismatch"]);
        await h.paste(xml);
        expect(h.errors()).toEqual([]);
      });

      it("blocks submit() with the inline mismatch error, and never reaches onContinue()", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste("url,username,password");
        await h.clickContinue();
        expect(h.errors()).toEqual(["pasteContentFormatMismatch"]);
        expect(h.onComplete).not.toHaveBeenCalled();
        expect(h.importService.import).not.toHaveBeenCalled();
      });

      it("never flags a mismatch for a format with no distinguishable shape (1Password .1pif)", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        await h.pickFormat(".1pif");
        await h.paste('{"title":"x"}');
        await h.submit();
        expect(h.errors()).toEqual([]);
      });

      it("never flags a mismatch for a vendor with no dropdown (Dashlane resolves from the content)", async () => {
        await h.setup("dashlane", ClientType.Web);
        await h.setMethod("paste");
        await h.paste('{"some": "json"}');
        expect(await resolvedOnSubmit()).toBe("dashlanejson");
        expect(h.errors()).toEqual([]);
      });

      it("stays valid and resolved when an input event re-emits identical pasted content", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(xml);
        expect(await resolvedOnSubmit()).toBe("keepass2xml");
        await h.paste(xml);
        expect(h.formatLabel()).toBe(".xml");
        expect(await resolvedOnSubmit()).toBe("keepass2xml");
      });

      it("still requires an explicit choice for 1Password's Windows/Mac csv pair, since content shape can't tell them apart", async () => {
        await h.setup("1password", ClientType.Web);
        await h.setMethod("paste");
        await h.paste(csv);
        expect(h.byId(h.formatSelect)).toBeTruthy();
        expect(h.formatLabels()).toEqual([
          ".1pux/.json",
          ".1pif",
          "1Password 6 and 7 Mac .csv",
          "1Password 6 and 7 Windows .csv",
        ]);
      });
    });
  });

  describe("format choice required validation", () => {
    it("marks formatChoice required, with the required affordances, and always seeds it for an always-prompt vendor", async () => {
      await h.setup("1password", ClientType.Web);
      expect(h.byId(h.formatSelect)?.hasAttribute("required")).toBe(true);
      expect(h.formatLabel()).not.toBeNull();
      expect(h.text()).toContain("(required)");
    });

    it("never leaves an always-prompt vendor's formatChoice blank after a file is chosen", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      expect(h.formatLabel()).not.toBeNull();
      expect(h.byId(h.formatSelect)).toBeTruthy();
    });

    it("leaves an upload-collision dropdown empty and required until the user picks a format", async () => {
      // The other half of the component's seeding rule (ts:859-863): a dropdown shown only because
      // an upload collided has no default, so submit blocks on the required error.
      h.options.dashlanejson = { ...h.options.dashlanejson, acceptedFileTypes: ["csv", "json"] };
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      expect(h.formatLabel()).toBeNull();
      await h.submit();
      expect(h.errors()).toEqual(["inputRequired"]);
      expect(h.importService.getImporter).not.toHaveBeenCalled();
    });

    it("disables and resets formatChoice (value and touched) when primaryMode leaves manual", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.toggleToManual();
      await h.chooseFile(file("export.csv"));
      await h.toggleToAlternate();
      expect(h.byId(h.formatSelect)).toBeFalsy();
      await h.toggleToManual();
      expect(h.errors()).toEqual([]);
    });
  });

  describe("file required validation", () => {
    it("marks the file control required in file mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(h.byId("importer-controls_input_file")?.textContent).toContain("(required)");
    });

    it("clears the file control's required validator in paste mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.paste("a,b");
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());
      await h.submit();
      expect(h.errors()).toEqual([]);
      expect(h.onComplete).toHaveBeenCalled();
    });

    it("blocks submit() with an inline required error, and never reaches onContinue(), when no file is chosen in file mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.clickContinue();
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalled();
      expect(
        h.byId("importer-controls_input_file")?.querySelector("bit-error")?.textContent,
      ).toContain("inputRequired");
    });

    it("lets submit() proceed once a file is chosen in file mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());
      await h.clickContinue();
      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe("paste required validation", () => {
    it("marks the fileContents control required in paste mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.submit();
      expect(h.errors()).toEqual(["inputRequired"]);
    });

    it("keeps Validators.required in the mix, so the field still renders as required before any submit attempt", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      const textarea = h.byId("importer-controls_textarea_file-contents") as HTMLTextAreaElement;
      expect(textarea.required).toBe(true);
      expect(h.text()).toContain("(required)");
    });

    it("also treats whitespace-only paste content as required-but-missing, not just a truly empty string", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.paste("   \n  ");
      await h.submit();
      expect(h.errors()).toEqual(["inputRequired"]);
    });

    it("clears the fileContents control's validator in file mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(file("export.csv"));
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());
      await h.submit();
      expect(h.errors()).toEqual([]);
    });

    it("blocks submit() with an inline required error, and never reaches onContinue(), when nothing is pasted in paste mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.clickContinue();
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalled();
      expect(h.errors()).toEqual(["inputRequired"]);
    });

    it("checks the required validator before the personal ownership policy, so a policy-restricted user still sees the real problem first", async () => {
      h.policyService.policyAppliesToUser$.mockReturnValue(jest.requireActual("rxjs").of(true));
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.clickContinue();
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: "personalOwnershipPolicyInEffectImports" }),
      );
    });

    it("also blocks submit() inline for whitespace-only paste content, before the personal ownership policy check", async () => {
      h.policyService.policyAppliesToUser$.mockReturnValue(jest.requireActual("rxjs").of(true));
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.paste("   ");
      await h.clickContinue();
      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalled();
    });

    it("lets submit() proceed once content is pasted in paste mode", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.paste("a,b");
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());
      await h.clickContinue();
      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe("touched state across method switches", () => {
    it("does not show a stale required error on fileContents after switching from a blocked file-mode submit to paste", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.submit();
      expect(h.errors()).toEqual(["inputRequired"]);
      await h.setMethod("paste");
      expect(h.errors()).toEqual([]);
    });

    it("does not show a stale required error on file after switching from a blocked paste-mode submit to file", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.setMethod("paste");
      await h.submit();
      expect(h.errors()).toEqual(["inputRequired"]);
      await h.setMethod("file");
      expect(h.errors()).toEqual([]);
    });
  });

  describe("kdbx credentials", () => {
    // jsdom's File has no arrayBuffer(); the Angular spec stubs it the same way.
    const kdbxFile = (name = "export.kdbx", bytes = 10) => {
      const kdbx = new File([new Uint8Array(bytes)], name);
      Object.defineProperty(kdbx, "arrayBuffer", {
        value: () => Promise.resolve(new ArrayBuffer(bytes)),
      });
      return kdbx;
    };
    const password = () => h.byId("importer-controls_input_kdbx-password") as HTMLInputElement;
    const setPassword = (value: string) => h.type("importer-controls_input_kdbx-password", value);

    it("stays disabled for a non-kdbx resolved format", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".xml");
      await h.chooseFile(file("export.xml"));
      expect(kdbxVisible()).toBe(false);
    });

    it("enables the master password field once a .kdbx file is chosen", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      expect(password().disabled).toBe(false);
    });

    it("reveals and enables the key file input only after addKeyFile()", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      expect(h.byId("importer-controls_input_key-file")).toBeFalsy();
      await h.click("importer-controls_button_add-key-file");
      expect(h.byId("importer-controls_input_key-file")).toBeTruthy();
      expect(h.byId("importer-controls_button_add-key-file")).toBeFalsy();
    });

    it("disables the master password and key file fields again, and hides the key file input, once the format is no longer kdbx", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      await h.click("importer-controls_button_add-key-file");
      await h.pickFormat(".xml");
      await h.chooseFile(file("export.xml"));
      expect(kdbxVisible()).toBe(false);
      expect(h.byId("importer-controls_input_key-file")).toBeFalsy();
      await h.pickFormat(".kdbx");
      expect(h.byId("importer-controls_input_key-file")).toBeFalsy();
    });

    it("clears the master password and key file values, not just disabling them, once the format is no longer kdbx", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      await setPassword("hunter2");
      await h.click("importer-controls_button_add-key-file");
      await h.chooseFile(file("keyfile.key"), "importer-controls_input_key-file");

      await h.chooseFile(file("export.xml"));
      await h.pickFormat(".xml");
      await h.pickFormat(".kdbx");
      expect(password().value).toBe("");
      expect(h.byId("importer-controls_input_key-file")).toBeFalsy();
    });

    it("clears the master password and key file when swapping one kdbx database for another, without ever leaving the kdbx branch", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile("personal.kdbx"));
      await setPassword("hunter2");
      await h.click("importer-controls_button_add-key-file");
      await h.chooseFile(file("personal.key"), "importer-controls_input_key-file");

      await h.chooseFile(kdbxFile("work.kdbx"));

      expect(kdbxVisible()).toBe(true);
      expect(password().value).toBe("");
      expect(h.byId("importer-controls_input_key-file")).toBeFalsy();
    });

    it("does not show a stale 'invalid master password' error on a different kdbx file that hasn't been touched yet", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile("personal.kdbx"));
      await h.submit();
      expect(h.errors()).toEqual(["kdbxPasswordRequired"]);
      await h.chooseFile(kdbxFile("work.kdbx"));
      expect(h.errors()).toEqual([]);
    });

    it("keeps Validators.required alongside the custom validator, so the password field still renders as required before any submit attempt", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      expect(password().required).toBe(true);
      expect(h.text()).toContain("(required)");
    });

    it("shows the specific 'password is required' error, not the generic required message, when both validators fail on an empty value", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(kdbxFile());
      await h.submit();
      expect(h.errors()).toEqual(["kdbxPasswordRequired"]);
    });

    it("renders the format dropdown and kdbx credentials before the file upload control, not after", async () => {
      await h.setup("keepass", ClientType.Web);
      await h.pickFormat(".kdbx");
      const dropdown = h.byId(h.formatSelect)!;
      const upload = h.byId("importer-controls_input_file")!;
      expect(
        dropdown.compareDocumentPosition(password()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        password().compareDocumentPosition(upload) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    describe("SDK import", () => {
      it("does not attempt an SDK import when the kdbx master password is empty, but does once it's entered", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.chooseFile(kdbxFile());
        await h.clickContinue();
        expect(h.importService.importWithSdk).not.toHaveBeenCalled();

        await setPassword("hunter2");
        h.importService.importWithSdk.mockResolvedValue({} as never);
        await h.clickContinue();
        expect(h.importService.importWithSdk).toHaveBeenCalledWith(
          "keepasskdbx",
          expect.any(Uint8Array),
          { kind: "passwordWithKeyFile", password: "hunter2", keyFile: null },
          undefined,
          undefined,
          false,
        );
      });

      it("runs a kdbx import through the SDK path, not the generic importer path", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.chooseFile(kdbxFile());
        await setPassword("hunter2");
        h.importService.importWithSdk.mockResolvedValue({} as never);

        await h.clickContinue();

        expect(h.importService.importWithSdk).toHaveBeenCalledWith(
          "keepasskdbx",
          expect.any(Uint8Array),
          { kind: "passwordWithKeyFile", password: "hunter2", keyFile: null },
          undefined,
          undefined,
          false,
        );
        expect(h.importService.getImporter).not.toHaveBeenCalled();
        expect(h.onComplete).toHaveBeenCalledWith({ kind: "sdk", summary: {} });
      });

      it("maps a kdbx SDK error through sdkErrorMessageKey instead of showing the raw SDK message", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.chooseFile(kdbxFile());
        await setPassword("some-password");
        h.importService.importWithSdk.mockRejectedValue(new Error("raw sdk error"));
        h.importService.sdkErrorMessageKey.mockReturnValue("kdbxWrongFileType");

        await h.clickContinue();

        expect(h.importService.sdkErrorMessageKey).toHaveBeenCalledWith(
          "keepasskdbx",
          expect.any(Error),
        );
        expect(h.logService.error).toHaveBeenCalledWith("SDK importer error:", expect.any(Error));
        expect(h.onError).toHaveBeenCalledWith(
          expect.objectContaining({ message: "kdbxWrongFileType" }),
        );
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("shows an inline error on the kdbx password field, not the generic dialog, when the kdbx password is wrong", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.chooseFile(kdbxFile());
        await setPassword("wrong-password");
        h.importService.importWithSdk.mockRejectedValue(new Error("raw sdk error"));
        h.importService.sdkErrorMessageKey.mockReturnValue("invalidFilePassword");

        await h.clickContinue();

        expect(h.errors()).toEqual(["kdbxPasswordInvalid"]);
        expect(h.onError).not.toHaveBeenCalled();
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("opens the error dialog with errorReadingFile — not a 'select a file' toast — instead of submitting a zero-byte kdbx file to the SDK", async () => {
        await h.setup("keepass", ClientType.Web);
        await h.chooseFile(kdbxFile("export.kdbx", 0));
        await setPassword("hunter2");

        await h.clickContinue();

        expect(h.importService.importWithSdk).not.toHaveBeenCalled();
        expect(h.toastService.showToast).not.toHaveBeenCalledWith(
          expect.objectContaining({ message: "selectFile" }),
        );
        expect(h.onError).toHaveBeenCalledWith(
          expect.objectContaining({ message: "errorReadingFile" }),
        );
        expect(h.onComplete).not.toHaveBeenCalled();
      });
    });
  });

  describe("Bitwarden file password", () => {
    const accountEncrypted = JSON.stringify({
      encrypted: true,
      encKeyValidation_DO_NOT_EDIT: "enc-key-validation",
      items: [],
      folders: [],
    });
    const passwordProtected = JSON.stringify({
      encrypted: true,
      passwordProtected: true,
      salt: "salt",
      kdfIterations: 600000,
      kdfType: 0,
      encKeyValidation_DO_NOT_EDIT: "enc-key-validation",
      data: "encrypted-data",
    });
    const passwordField = () =>
      h.byId("importer-controls_input_file-password") as HTMLInputElement | null;
    const setFilePassword = (value: string) =>
      h.type("importer-controls_input_file-password", value);
    const subtitle = () => document.querySelector('p[bittypography="body1"]')?.textContent ?? "";

    // The password card appears on Continue, not when the file is picked.
    const chooseProtectedFileAndContinue = async () => {
      await h.chooseFile(new File([passwordProtected], "export.json"));
      await h.clickContinue();
    };

    it("needs no password for an account-encrypted export", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([accountEncrypted], "export.json"));
      expect(h.byId("importer-controls_input_file")).toBeTruthy();
      expect(passwordField()).toBeFalsy();
    });

    it("skips the password-protection peek entirely for a Bitwarden CSV file, not just failing it silently", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(
        new File(["url,username,password\nhttps://example.com,me,hunter2"], "export.csv"),
      );
      expect(readImportFileContents).not.toHaveBeenCalled();
      expect(h.logService.error).not.toHaveBeenCalled();
      expect(await resolvedOnSubmit()).toBe("bitwardencsv");
      expect(passwordField()).toBeFalsy();
    });

    it("never logs the raw parse error when a chosen .json file isn't valid JSON — it can embed a fragment of the file's own content", async () => {
      const fileContent = "secret-canary-value and some more text that is not json";
      let parseErrorMessage = "";
      try {
        JSON.parse(fileContent);
      } catch (error) {
        parseErrorMessage = (error as Error).message;
      }
      expect(parseErrorMessage).toContain(fileContent.slice(0, 10));

      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([fileContent], "export.json"));

      expect(h.logService.error).toHaveBeenCalledTimes(1);
      for (const arg of h.logService.error.mock.calls[0]) {
        expect(String(arg)).not.toContain(fileContent.slice(0, 10));
      }
      expect(passwordField()).toBeFalsy();
    });

    it("blocks submit() and disables Continue while the password-protection peek hasn't resolved yet", async () => {
      let release!: (contents: string) => void;
      jest
        .mocked(readImportFileContents)
        .mockImplementationOnce(() => new Promise((resolve) => (release = resolve)));
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([passwordProtected], "export.json"));

      expect(h.continueDisabled()).toBe(true);
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());
      await h.submit();
      expect(h.importService.getImporter).not.toHaveBeenCalled();

      release(passwordProtected);
      await h.flush();
      expect(h.continueDisabled()).toBe(false);

      // Unblocked: Continue only brings up the password card, it doesn't import yet.
      await h.clickContinue();
      expect(passwordField()).toBeTruthy();
      expect(h.importService.getImporter).not.toHaveBeenCalled();

      await setFilePassword("hunter2");
      await h.clickContinue();
      expect(h.importService.getImporter).toHaveBeenCalled();
    });

    it("keeps the upload control when a protected file is picked, then replaces it with an inline password field on Continue", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([passwordProtected], "export.json"));
      expect(h.byId("importer-controls_input_file")).toBeTruthy();
      expect(passwordField()).toBeFalsy();

      await h.clickContinue();

      expect(passwordField()?.disabled).toBe(false);
      expect(h.byId("importer-controls_input_file")).toBeFalsy();
      expect(h.importService.getImporter).not.toHaveBeenCalled();
    });

    it("swaps the subtitle on the password card and shows no hint under the field", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([passwordProtected], "export.json"));
      expect(subtitle()).toContain("importDataManualSubtitle");

      await h.clickContinue();

      expect(subtitle()).toContain("filePasswordProtectedSubtitle");
      expect(document.querySelectorAll("bit-hint").length).toBe(0);
    });

    it("announces the upload-to-password-field swap for screen readers, politely rather than interrupting", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      expect(announce).toHaveBeenCalledWith("filePassword", "polite");
    });

    it("hides the method radio group once the inline password field appears, per Figma", async () => {
      await h.setup("bitwarden", ClientType.Web);
      expect(h.byId("importer-controls_radio_file")).toBeTruthy();
      await chooseProtectedFileAndContinue();
      expect(h.byId("importer-controls_radio_file")).toBeFalsy();
      expect(h.byId("importer-controls_radio_paste")).toBeFalsy();
      // The instructions callout stays (none for this fixture) and the footer stays.
      expect(h.continueButton()).toBeTruthy();
    });

    it("shows a fresh step 2, not step 1 or the upload page as left, when Back is pressed on the password card", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      await setFilePassword("hunter2");

      await h.clickBack();

      expect(h.onBack).not.toHaveBeenCalled();
      expect(passwordField()).toBeFalsy();
      expect(h.byId("importer-controls_input_file")?.textContent).toContain("noFileSelected");
      expect((h.byId("importer-controls_radio_file-input") as HTMLInputElement).checked).toBe(true);

      await h.clickBack();
      expect(h.onBack).toHaveBeenCalledTimes(1);
    });

    it("shows the specific 'file password is required' error, not the generic required message, on an empty submit", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      await h.clickContinue();
      expect(h.errors()).toEqual(["filePasswordRequired"]);
    });

    it("resets the password field and re-shows the upload control once a non-protected file replaces the protected one", async () => {
      // The password card hides the upload control, so the replacement happens after Back.
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([passwordProtected], "export.json"));
      await h.chooseFile(new File([accountEncrypted], "export2.json"));
      await h.clickContinue();
      expect(passwordField()).toBeFalsy();
      expect(h.byId("importer-controls_input_file")).toBeTruthy();
    });

    it("passes the inline field's value directly to the importer, not the dialog-based prompt", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      await setFilePassword("hunter2");
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());

      await h.clickContinue();

      expect(h.requestPassword).not.toHaveBeenCalled();
      const [, passwordCallback] = h.importService.getImporter.mock.calls[0];
      await expect(passwordCallback()).resolves.toBe("hunter2");
    });

    it("shows an inline error and doesn't open the generic error dialog when the password is wrong", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      await setFilePassword("wrong-password");
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue(
        new ImportResultError("invalidFilePassword", ImportResultErrorKey.InvalidFilePassword),
      );

      await h.clickContinue();

      expect(h.errors()).toEqual(["filePasswordInvalid"]);
      expect(h.onError).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("distinguishes a wrong password by errorKey, not by matching errorMessage text", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await chooseProtectedFileAndContinue();
      await setFilePassword("hunter2");
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue(new ImportResultError("invalidFilePassword"));

      await h.clickContinue();

      expect(h.errors()).toEqual([]);
      expect(h.onError).toHaveBeenCalledWith(expect.any(ImportResultError));
    });

    it("doesn't stay stuck wanting a password field that's never rendered after switching to paste", async () => {
      // The password card hides the method radios; Back starts over, so the switch to paste
      // with the same file chosen is the pre-Continue path.
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([passwordProtected], "export.json"));
      await h.setMethod("paste");
      await h.paste(passwordProtected);
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockResolvedValue(new ImportResult());

      await h.clickContinue();

      expect(passwordField()).toBeFalsy();
      expect(h.importService.getImporter).toHaveBeenCalledWith(
        "bitwardenjson",
        expect.any(Function),
        undefined,
      );
    });
  });
});
