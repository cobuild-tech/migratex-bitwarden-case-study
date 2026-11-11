import { TestBed } from "@angular/core/testing";
import { fireEvent } from "@testing-library/react";
import { map, of, Subject, throwError } from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { ClientType } from "@bitwarden/common/enums";
import { announce } from "@bitwarden/react-components";

import { LastPassAuthSession } from "../components/import-controls/direct/lastpass/lastpass-auth-session";
import { KeeperAuthError, KeeperAuthErrorCode } from "../importers/keeper/access";
import { Loader } from "../metadata";
import { CredentialKind, ImportResult, ImportResultError, ImportResultErrorKey } from "../models";
import { ImporterUpgradeCapabilities } from "../services";

import {
  buildOption,
  chromiumCapabilities,
  createHarness,
  Harness,
} from "./import-controls.test-harness";

jest.mock("@bitwarden/react-components", () => ({
  ...jest.requireActual("@bitwarden/react-components"),
  announce: jest.fn(() => Promise.resolve()),
}));

/**
 * Scenario-for-scenario port of `import-controls.component.spec.ts` (modes, chromium, footer,
 * direct steps, live vendor changes, outputs and import execution). The format, validation, kdbx
 * and Bitwarden file-password scenarios are in `import-controls-manual.spec.tsx`.
 *
 * Mapping notes: Angular's `continue` output is `onComplete`, `back` is `onBack`, and the
 * component's own `ImportErrorDialogComponent` / success / skipped-items dialogs are the host's,
 * reached through `onError` and `onComplete` (the host picks skipped-items when the result has
 * errors). Internal signals (`primaryMode()`, `directStep()`) are asserted through what renders.
 */
describe("ImportControls (React)", () => {
  let h: Harness;

  beforeEach(() => {
    TestBed.resetTestingModule();
    jest.mocked(announce).mockClear();
    h = createHarness();
  });

  const inManual = () => h.byId("importer-controls_radio_file") != null;
  const inChromium = () => h.byId("importer-controls_select_profile") != null;
  const inDirectIntro = () =>
    !inManual() && !inChromium() && h.byId("importer-controls_input_keeper-email") == null;
  const keeperEmail = () => h.byId("importer-controls_input_keeper-email") as HTMLInputElement;
  const lastPassEmail = () => h.byId("importer-controls_input_lastpass-email") as HTMLInputElement;
  const chromium = () =>
    h.importMetadataService.metadata$.mockReturnValue(of(chromiumCapabilities("chromecsv")));
  const succeedImport = (result = new ImportResult()) => {
    h.importService.getImporter.mockReturnValue({} as never);
    h.importService.import.mockResolvedValue(result);
    return result;
  };
  const csvFile = () => new File(["a,b"], "export.csv");

  describe("default mode selection", () => {
    it("defaults to direct for a vendor-direct importer on Desktop", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(h.byId("importer-controls_button_import-manually-instead")).toBeTruthy();
      expect(inManual()).toBe(false);
      await h.clickContinue();
      expect(keeperEmail()).toBeTruthy();
    });

    it("defaults to direct for a vendor-direct importer on Browser", async () => {
      await h.setup("lastpasscsv", ClientType.Browser);
      expect(inManual()).toBe(false);
      await h.clickContinue();
      expect(lastPassEmail()).toBeTruthy();
    });

    it("never defaults to direct on Web, even when hasDirectImporter is true", async () => {
      await h.setup("keeper", ClientType.Web);
      expect(inManual()).toBe(true);
    });

    it("defaults to chromium for a browser vendor once Loader.chromium is available", async () => {
      chromium();
      await h.setup("chromecsv", ClientType.Desktop);
      expect(inChromium()).toBe(true);
    });

    it("falls back to manual for a browser vendor with no chromium loader available", async () => {
      await h.setup("chromecsv", ClientType.Desktop);
      expect(inManual()).toBe(true);
    });

    it("only reflects chromium availability once init() actually resolves, not before", async () => {
      let initResolved = false;
      let resolveInit!: () => void;
      h.importMetadataService.init.mockReturnValue(
        new Promise<void>((resolve) => {
          resolveInit = () => {
            initResolved = true;
            resolve();
          };
        }),
      );
      h.importMetadataService.metadata$.mockImplementation(() =>
        of<ImporterUpgradeCapabilities>({
          type: "chromecsv",
          loaders: initResolved ? [Loader.file, Loader.chromium] : [Loader.file],
        }),
      );
      h.mount("chromecsv", ClientType.Desktop);

      expect(h.byId("importer-controls_radio_file")).toBeFalsy();
      expect(h.spinner()).toBeTruthy();
      expect(h.continueDisabled()).toBe(true);
      await h.submit();
      expect(h.onComplete).not.toHaveBeenCalled();

      resolveInit();
      await h.flush();

      expect(inChromium()).toBe(true);
      expect(h.spinner()).toBeFalsy();
      expect(h.continueDisabled()).toBe(false);
    });

    it("defaults to manual for a vendor with no direct importer at all", async () => {
      await h.setup("dashlane", ClientType.Desktop);
      expect(inManual()).toBe(true);
    });
  });

  describe("chromium profiles", () => {
    it("populates the profile select with the real browser profiles once chromium mode resolves", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
        { id: "Profile 1", name: "Work" },
      ]);
      await h.setup("chromecsv", ClientType.Desktop);

      expect(h.importMetadataService.getAvailableProfiles).toHaveBeenCalledWith("chromecsv");
      expect(h.optionLabels("importer-controls_select_profile")).toEqual(["Default", "Work"]);
      expect(h.spinner()).toBeFalsy();
    });

    it("renders the Chrome view per the desktop spec: 4px title gap, no callout period, capped select with its own placeholder, subtle manual-import button", async () => {
      h.importMetadataService.metadata$.mockReturnValue(of(chromiumCapabilities("bravecsv")));
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
      ]);
      await h.setup("bravecsv", ClientType.Desktop);

      expect(document.querySelector("h2")?.classList).toContain("tw-mb-1");
      const callout = document.querySelector("bit-callout");
      expect(callout).toBeTruthy();
      expect(callout?.textContent?.trim().endsWith(".")).toBe(false);
      expect(document.querySelector("bit-form-field")?.classList).toContain("tw-max-w-sm");
      expect(h.byId("importer-controls_select_profile")?.getAttribute("aria-label")).toBe(
        "selectProfile",
      );
      expect(h.byId("importer-controls_button_import-manually-instead")?.className).toContain(
        "tw-border-transparent",
      );
    });

    it("does not fetch profiles for a vendor that never resolves to chromium mode", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(h.importMetadataService.getAvailableProfiles).not.toHaveBeenCalled();
    });

    it("clears profiles when the vendor changes away from chromium mode", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
      ]);
      await h.setup("chromecsv", ClientType.Desktop);
      expect(h.optionLabels("importer-controls_select_profile")).toEqual(["Default"]);

      await h.rerender("dashlane");

      expect(h.byId("importer-controls_select_profile")).toBeFalsy();
      expect(inManual()).toBe(true);
    });

    it('refetches when switching between two different chromium vendors, even though both resolve to "chromium" mode', async () => {
      h.importMetadataService.metadata$.mockImplementation((type$) =>
        type$.pipe(map((type) => ({ type, loaders: [Loader.file, Loader.chromium] }))),
      );
      h.importMetadataService.getAvailableProfiles.mockImplementation((type) =>
        Promise.resolve([{ id: type, name: type }]),
      );
      await h.setup("chromecsv", ClientType.Desktop);
      await h.pickOption("importer-controls_select_profile", "chromecsv");
      expect(h.selectedLabel("importer-controls_select_profile")).toBe("chromecsv");

      await h.rerender("bravecsv");

      expect(inChromium()).toBe(true);
      expect(h.importMetadataService.getAvailableProfiles).toHaveBeenCalledWith("bravecsv");
      expect(h.optionLabels("importer-controls_select_profile")).toEqual(["bravecsv"]);
      expect(h.selectedLabel("importer-controls_select_profile")).toBeNull();
    });

    it("falls back to an empty list when getAvailableProfiles rejects (e.g. browser access denied), but does not fail silently", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockRejectedValue(
        new Error("browserAccessDenied"),
      );
      await h.setup("chromecsv", ClientType.Desktop);

      expect(h.optionLabels("importer-controls_select_profile")).toEqual([]);
      expect(h.logService.error).toHaveBeenCalledWith(
        "Error loading chromium profiles:",
        expect.any(Error),
      );
      expect(h.byId("importer-controls_callout_profiles-error")?.textContent).toContain(
        "browserAccessDenied",
      );
      expect(announce).toHaveBeenCalledWith("browserAccessDenied", "assertive");
    });

    it("surfaces an error when the fetch succeeds but returns no profiles at all, instead of leaving an unfillable required select", async () => {
      chromium();
      await h.setup("chromecsv", ClientType.Desktop);

      expect(h.logService.error).not.toHaveBeenCalled();
      expect(h.byId("importer-controls_callout_profiles-error")?.textContent).toContain(
        "noBrowserProfilesFound",
      );
      expect(announce).toHaveBeenCalledWith("noBrowserProfilesFound", "assertive");
    });

    it("clears the selected profile after a chromium -> manual -> chromium toggle round trip", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
      ]);
      await h.setup("chromecsv", ClientType.Desktop);
      await h.pickOption("importer-controls_select_profile", "Default");

      await h.toggleToManual();
      await h.toggleToAlternate();

      expect(inChromium()).toBe(true);
      expect(h.selectedLabel("importer-controls_select_profile")).toBeNull();
      expect(h.errors()).toEqual([]);
    });

    it("shows the loading spinner and disables Continue while profiles are still resolving", async () => {
      let resolveProfiles!: (profiles: { id: string; name: string }[]) => void;
      chromium();
      h.importMetadataService.getAvailableProfiles.mockReturnValue(
        new Promise((resolve) => {
          resolveProfiles = resolve;
        }),
      );
      await h.setup("chromecsv", ClientType.Desktop);

      expect(h.spinner()).toBeTruthy();
      expect(h.byId("importer-controls_select_profile")).toBeFalsy();
      expect(h.continueDisabled()).toBe(true);

      resolveProfiles([{ id: "Default", name: "Default" }]);
      await h.flush();

      expect(h.spinner()).toBeFalsy();
      expect(h.byId("importer-controls_select_profile")).toBeTruthy();
      expect(h.continueDisabled()).toBe(false);
    });
  });

  describe("footer toggle", () => {
    it("has an alternate to toggle to when a direct importer exists", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(h.byId("importer-controls_button_import-manually-instead")).toBeTruthy();
    });

    it("has no alternate for a file-only vendor", async () => {
      await h.setup("dashlane", ClientType.Desktop);
      expect(h.byId("importer-controls_button_import-manually-instead")).toBeFalsy();
      expect(h.byId("importer-controls_button_directly-import-instead")).toBeFalsy();
    });

    it("toggles to manual and back to the vendor's default", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(inDirectIntro()).toBe(true);
      await h.toggleToManual();
      expect(inManual()).toBe(true);
      await h.toggleToAlternate();
      expect(inDirectIntro()).toBe(true);
    });

    it("still submits after a manual-then-back-to-direct toggle round trip, driven by real clicks", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.toggleToManual();
      await h.toggleToAlternate();

      expect(h.continueDisabled()).toBe(false);
      expect(h.byId("importer-controls_button_back")?.getAttribute("aria-disabled")).not.toBe(
        "true",
      );
      await h.clickContinue();
      expect(keeperEmail()).toBeTruthy();
    });

    it("renders the correct button text for each direction, driven by real clicks — not just the internal signal", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(h.byId("importer-controls_button_import-manually-instead")?.textContent).toContain(
        "importManuallyInstead",
      );
      expect(h.byId("importer-controls_button_directly-import-instead")).toBeFalsy();

      await h.toggleToManual();
      expect(h.byId("importer-controls_button_import-manually-instead")).toBeFalsy();
      expect(h.byId("importer-controls_button_directly-import-instead")?.textContent).toContain(
        "directlyImportInstead",
      );

      await h.toggleToAlternate();
      expect(h.byId("importer-controls_button_import-manually-instead")).toBeTruthy();
    });
  });

  describe("direct step progression", () => {
    it("starts on the intro sub-step and advances to credentials when the Continue button is clicked", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(inDirectIntro()).toBe(true);
      await h.clickContinue();
      expect(keeperEmail()).toBeTruthy();
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("enables the Keeper email field only once the credentials sub-step is reached", async () => {
      await h.setup("keeper", ClientType.Desktop);
      expect(keeperEmail()).toBeFalsy();
      await h.clickContinue();
      expect(keeperEmail().disabled).toBe(false);
      expect(lastPassEmail()).toBeFalsy();
    });

    it("does not show a stale required error immediately upon re-entering the credentials step", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.clickContinue();
      await h.clickContinue();
      expect(h.errors().length).toBe(1);

      await h.toggleToManual();
      await h.toggleToAlternate();
      await h.clickContinue();

      expect(h.errors()).toEqual([]);
    });

    it("enables the LastPass email field, not Keeper's, for lastpasscsv", async () => {
      await h.setup("lastpasscsv", ClientType.Browser);
      await h.clickContinue();
      expect(lastPassEmail().disabled).toBe(false);
      expect(keeperEmail()).toBeFalsy();
    });

    it("renders Keeper's region field, not LastPass's shared-folders checkbox, on the Keeper credentials screen", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.clickContinue();
      expect(keeperEmail()).toBeTruthy();
      expect(h.byId("importer-controls_select_keeper-region")).toBeTruthy();
      expect(lastPassEmail()).toBeFalsy();
      expect(h.byId("importer-controls_input_include-shared-folders")).toBeFalsy();
    });

    it("renders LastPass's shared-folders checkbox, not Keeper's region field, on the LastPass credentials screen", async () => {
      await h.setup("lastpasscsv", ClientType.Browser);
      await h.clickContinue();
      expect(lastPassEmail()).toBeTruthy();
      expect(h.byId("importer-controls_input_include-shared-folders")).toBeTruthy();
      expect(keeperEmail()).toBeFalsy();
      expect(h.byId("importer-controls_select_keeper-region")).toBeFalsy();
    });
  });

  describe("touched state across mode switches", () => {
    it("does not show a stale required error on file/fileContents after switching from a blocked chromium submit to manual", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
      ]);
      await h.setup("chromecsv", ClientType.Desktop);
      await h.submit();
      expect(h.errors().length).toBe(1);

      await h.toggleToManual();
      expect(h.errors()).toEqual([]);
      await h.setMethod("paste");
      expect(h.errors()).toEqual([]);
    });

    it("does not show a stale required error on profile after switching from a blocked manual submit to chromium", async () => {
      chromium();
      h.importMetadataService.getAvailableProfiles.mockResolvedValue([
        { id: "Default", name: "Default" },
      ]);
      await h.setup("chromecsv", ClientType.Desktop);
      await h.toggleToManual();
      await h.submit();
      expect(h.errors().length).toBe(1);

      await h.toggleToAlternate();
      expect(h.errors()).toEqual([]);
    });
  });

  describe("instructions callout", () => {
    it("renders both the alias preamble and the help link for a Chromium-alias vendor in manual mode, not either/or", async () => {
      await h.setup("bravecsv", ClientType.Web);
      expect(inManual()).toBe(true);
      expect(h.text()).toContain("importChromiumAliasPreamble");
      expect(document.querySelector("bit-callout a")?.getAttribute("href")).toBe(
        "https://bitwarden.com/help/import-from-chrome/",
      );
    });

    it("ends the manual-mode callout at the help link, with no trailing period", async () => {
      await h.setup("bravecsv", ClientType.Web);
      expect(document.querySelector("bit-callout")?.textContent?.trim().endsWith(".")).toBe(false);
    });

    it("renders both the alias preamble and the help link for a Chromium-alias vendor in chromium mode", async () => {
      h.importMetadataService.metadata$.mockReturnValue(of(chromiumCapabilities("bravecsv")));
      await h.setup("bravecsv", ClientType.Desktop);
      expect(inChromium()).toBe(true);
      expect(h.text()).toContain("importChromiumAliasPreamble");
      expect(document.querySelector("bit-callout a")?.getAttribute("href")).toBe(
        "https://bitwarden.com/help/import-from-chrome/",
      );
    });
  });

  describe("changing importType on a live instance", () => {
    it("resets the manual footer override, the direct sub-step, and every form value to a new vendor's defaults", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.toggleToManual();
      await h.setMethod("paste");
      await h.paste("some pasted content");

      await h.rerender("dashlane");

      expect(inManual()).toBe(true);
      expect((h.byId("importer-controls_radio_file-input") as HTMLInputElement).checked).toBe(true);
      expect(h.byId("importer-controls_textarea_file-contents")).toBeFalsy();
      await h.setMethod("paste");
      expect(
        (h.byId("importer-controls_textarea_file-contents") as HTMLTextAreaElement).value,
      ).toBe("");
    });

    it("seeds formatChoice when switching live into an always-prompt vendor, surviving the same-flush vendor-reset", async () => {
      await h.setup("dashlane", ClientType.Web);
      expect(h.byId(h.formatSelect)).toBeFalsy();

      await h.rerender("keepass");

      expect(h.formatLabel()).toBe(".kdbx");
      expect(h.byId("importer-controls_input_kdbx-password")).toBeTruthy();
    });

    it("does not leak the previous vendor's chromium availability onto a new vendor via a stale capabilities emission", async () => {
      chromium();
      await h.setup("chromecsv", ClientType.Desktop);
      expect(inChromium()).toBe(true);

      await h.rerender("dashlane");

      expect(inManual()).toBe(true);
      expect(h.byId("importer-controls_button_directly-import-instead")).toBeFalsy();
    });

    it("does not carry a Keeper email into a LastPass credentials screen after switching vendors", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.clickContinue();
      await h.type("importer-controls_input_keeper-email", "someone@example.com");

      await h.rerender("lastpasscsv");

      expect(inDirectIntro()).toBe(true);
      await h.clickContinue();
      expect(lastPassEmail().value).toBe("");
    });

    it("does not throw or freeze the component when init() rejects", async () => {
      h.importMetadataService.init.mockReset();
      h.importMetadataService.init.mockRejectedValue(new Error("native module unavailable"));
      await h.setup("chromecsv", ClientType.Desktop);

      expect(inManual()).toBe(true);
      expect(h.spinner()).toBeFalsy();
      expect(h.continueButton()).toBeTruthy();
    });
  });

  describe("outputs", () => {
    it("emits back from step 2's first page", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.clickBack();
      expect(h.onBack).toHaveBeenCalledTimes(1);
    });

    it("shows a fresh step 2 instead of leaving when Back is pressed on the credentials page", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.clickContinue();
      await h.type("importer-controls_input_keeper-email", "user@example.com");

      await h.clickBack();
      expect(h.onBack).not.toHaveBeenCalled();
      expect(inDirectIntro()).toBe(true);
      await h.clickContinue();
      expect(keeperEmail().value).toBe("");

      await h.clickBack();
      await h.clickBack();
      expect(h.onBack).toHaveBeenCalledTimes(1);
    });

    it("shows a fresh step 2 when Back is pressed after Import manually instead", async () => {
      await h.setup("keeper", ClientType.Desktop);
      await h.toggleToManual();
      expect(inManual()).toBe(true);

      await h.clickBack();
      expect(h.onBack).not.toHaveBeenCalled();
      expect(inDirectIntro()).toBe(true);

      await h.clickBack();
      expect(h.onBack).toHaveBeenCalledTimes(1);
    });

    it("emits continue once a real import actually completes successfully", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      const result = succeedImport();

      await h.clickContinue();

      expect(h.onComplete).toHaveBeenCalledTimes(1);
      expect(h.onComplete).toHaveBeenCalledWith({ kind: "imported", result });
      expect(h.logService.warning).not.toHaveBeenCalled();
      expect(h.logService.error).not.toHaveBeenCalled();
    });

    it("still emits continue — and logs, rather than throws — when the post-import sync throws", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      succeedImport();
      h.syncService.fullSync.mockRejectedValue(new Error("network down"));

      await h.clickContinue();

      expect(h.onComplete).toHaveBeenCalledTimes(1);
      expect(h.logService.error).toHaveBeenCalledWith(
        "Post-import sync failed:",
        expect.objectContaining({ message: "network down" }),
      );
    });

    it("still emits continue — and logs — when the post-import sync merely resolves false", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      succeedImport();
      h.syncService.fullSync.mockResolvedValue(false);

      await h.clickContinue();

      expect(h.onComplete).toHaveBeenCalledTimes(1);
      expect(h.logService.warning).toHaveBeenCalledWith("Post-import sync did not complete");
    });

    it("resolves an always-prompt vendor's csv file from the seeded selection, so there is no 'select a format' case", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(csvFile());
      succeedImport();

      await h.clickContinue();

      // The seeded .1pux/.json selection decides; a csv can't be unzipped, so it errors reading.
      expect(h.formatLabel()).toBe(".1pux/.json");
      expect(h.toastService.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: "selectFormat" }),
      );
    });

    it("shows the error dialog with errorReadingFile — not a 'select a file' toast — when a chosen file can't be read", async () => {
      await h.setup("1password", ClientType.Web);
      await h.chooseFile(new File(["not a zip"], "export.1pux"));

      await h.clickContinue();

      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: "selectFile" }),
      );
      expect(h.onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "errorReadingFile" }),
      );
    });

    it("shows the error dialog with errorReadingFile — not a 'select a file' toast — when a chosen file reads successfully but yields no usable content", async () => {
      await h.setup("lastpasscsv", ClientType.Web);
      await h.chooseFile(
        new File(["<html><body><pre></pre></body></html>"], "export.html", { type: "text/html" }),
      );

      await h.clickContinue();

      expect(h.onComplete).not.toHaveBeenCalled();
      expect(h.toastService.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: "selectFile" }),
      );
      expect(h.onError).toHaveBeenCalledWith(
        expect.objectContaining({ message: "errorReadingFile" }),
      );
    });

    it("emits continue when the real Continue button is clicked outside the direct-intro sub-step", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      succeedImport();

      await h.clickContinue();

      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });

    it("also submits via the form's native submit event, not just a button click — e.g. pressing Enter in a field", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      succeedImport();

      await h.submit();

      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });
  });

  describe("executing the import", () => {
    it("blocks the import and shows a toast when the personal ownership policy applies, without calling any import service", async () => {
      h.policyService.policyAppliesToUser$.mockReturnValue(of(true));
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      await h.clickContinue();

      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "personalOwnershipPolicyInEffectImports" }),
      );
      expect(h.importService.getImporter).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("picks up the policy check from a stream that only emits once, proving it's subscribed from construction", async () => {
      const policyApplies$ = new Subject<boolean>();
      h.policyService.policyAppliesToUser$.mockReturnValue(policyApplies$);
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      policyApplies$.next(true);
      await h.flush();
      await h.clickContinue();

      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "personalOwnershipPolicyInEffectImports" }),
      );
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("blocks submit() and disables Continue while the policy check hasn't resolved yet, rather than defaulting to 'not blocked'", async () => {
      const policyApplies$ = new Subject<boolean>();
      h.policyService.policyAppliesToUser$.mockReturnValue(policyApplies$);
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      expect(h.continueDisabled()).toBe(true);
      await h.submit();
      expect(h.importService.getImporter).not.toHaveBeenCalled();

      policyApplies$.next(false);
      await h.flush();
      expect(h.continueDisabled()).toBe(false);

      succeedImport();
      await h.submit();
      expect(h.importService.getImporter).toHaveBeenCalled();
    });

    it("fails closed, not open, for a null account at mount (no logged-in user to check a policy against)", async () => {
      h.accountService.activeAccount$ = of(null as unknown as Account);
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      expect(h.continueDisabled()).toBe(false);
      await h.clickContinue();

      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "errorOccurred" }),
      );
      expect(h.importService.getImporter).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("fails closed, with an honest message (not the policy message), when policyAppliesToUser$ itself errors", async () => {
      h.policyService.policyAppliesToUser$.mockReturnValue(throwError(() => new Error("boom")));
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      await h.clickContinue();

      expect(h.logService.error).toHaveBeenCalledWith(
        "Error checking personal ownership policy:",
        expect.anything(),
      );
      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "errorOccurred" }),
      );
      expect(h.importService.getImporter).not.toHaveBeenCalled();
    });

    it("recovers once a real account re-emits after going null mid-session, instead of staying blocked forever", async () => {
      const activeAccount$ = new Subject<Account>();
      h.accountService.activeAccount$ = activeAccount$;
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());

      activeAccount$.next({ id: "test-user-id" } as unknown as Account);
      await h.flush();
      expect(h.continueDisabled()).toBe(false);

      activeAccount$.next(null as unknown as Account);
      await h.flush();
      await h.clickContinue();

      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "errorOccurred" }),
      );
      expect(h.importService.getImporter).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();

      activeAccount$.next({ id: "test-user-id-2" } as unknown as Account);
      await h.flush();
      succeedImport();
      await h.clickContinue();

      expect(h.importService.getImporter).toHaveBeenCalled();
      expect(h.onComplete).toHaveBeenCalled();
    });

    it("opens the generic error dialog and does not emit continue when the import throws", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue(new Error("server rejected the import"));

      await h.clickContinue();

      expect(h.onError).toHaveBeenCalledWith(expect.any(Error));
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("opens the error dialog with an Error carrying the message when the rejection isn't an Error", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue("plain string rejection");

      await h.clickContinue();

      const [error] = h.onError.mock.calls[0];
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe("plain string rejection");
    });

    it("opens the skipped-items dialog, not the success dialog, when the import partially succeeds", async () => {
      await h.setup("dashlane", ClientType.Web);
      await h.chooseFile(csvFile());
      const result = new ImportResult();
      result.errors = [{ id: "row-2", reason: "error" } as never];
      succeedImport(result);

      await h.clickContinue();

      // The host opens ImportSkippedItemsDialog for a result with errors.
      expect(h.onComplete).toHaveBeenCalledWith({ kind: "imported", result });
      expect(h.onComplete.mock.calls[0][0].result.errors).toEqual(result.errors);
      expect(h.onComplete).toHaveBeenCalledTimes(1);
    });

    it("throws instead of silently falling through to a manual import when a direct-eligible vendor has no wired-up handler", async () => {
      h.importService.getImportOption.mockImplementation((id) =>
        id === "dashlane"
          ? buildOption({ id: "dashlane", name: "Dashlane", hasDirectImporter: true })
          : undefined,
      );
      await h.setup("dashlane", ClientType.Desktop);
      expect(inDirectIntro()).toBe(true);
      await h.clickContinue();

      await h.clickContinue();

      expect(h.onError).toHaveBeenCalledWith(expect.any(Error));
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    describe("Keeper direct", () => {
      const enterKeeperCredentials = async () => {
        await h.setup("keeper", ClientType.Desktop);
        await h.clickContinue();
        await h.type("importer-controls_input_keeper-email", "user@example.com");
      };

      it("runs a real Keeper direct login and import when no records fail", async () => {
        await enterKeeperCredentials();
        const result = new ImportResult();
        h.keeperDirectImportService.handleImport.mockResolvedValue({ result, errors: [] });
        h.importService.importImportResult.mockResolvedValue(result);

        await h.clickContinue();

        expect(h.keeperDirectImportService.handleImport).toHaveBeenCalledWith(
          "user@example.com",
          expect.anything(),
          expect.anything(),
        );
        expect(h.importService.importImportResult).toHaveBeenCalledWith(
          result,
          undefined,
          undefined,
          false,
        );
        expect(h.onComplete).toHaveBeenCalledWith({ kind: "imported", result });
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });

      it("runs a Keeper direct import with the import service resolved from the host's providers", async () => {
        // Angular provides ImportUpgradeServiceAbstraction on the component; React reads it from
        // the route's provider scope through the locator, which is what this exercises.
        await enterKeeperCredentials();
        const result = new ImportResult();
        h.keeperDirectImportService.handleImport.mockResolvedValue({ result, errors: [] });
        h.importService.importImportResult.mockResolvedValue(result);

        await h.clickContinue();

        expect(h.importService.importImportResult).toHaveBeenCalledWith(
          result,
          undefined,
          undefined,
          false,
        );
      });

      it("surfaces a Keeper login failure as an inline email field error, not the generic error dialog", async () => {
        await enterKeeperCredentials();
        h.keeperDirectImportService.handleImport.mockRejectedValue(
          new KeeperAuthError(KeeperAuthErrorCode.MfaFailed, "mfa failed"),
        );

        await h.clickContinue();

        expect(h.errors()).toEqual(["multifactorAuthenticationFailed"]);
        expect(h.onError).not.toHaveBeenCalled();
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("does not attempt a Keeper login when the email field is genuinely empty", async () => {
        await h.setup("keeper", ClientType.Desktop);
        await h.clickContinue();

        await h.clickContinue();

        expect(h.keeperDirectImportService.handleImport).not.toHaveBeenCalled();
        expect(h.errors().length).toBe(1);
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("recovers on a retry after a Keeper login failure, instead of leaving submit() permanently blocked", async () => {
        await enterKeeperCredentials();
        h.keeperDirectImportService.handleImport.mockRejectedValueOnce(
          new KeeperAuthError(KeeperAuthErrorCode.MfaFailed, "mfa failed"),
        );
        await h.clickContinue();
        expect(h.onComplete).not.toHaveBeenCalled();

        const result = new ImportResult();
        h.keeperDirectImportService.handleImport.mockResolvedValueOnce({ result, errors: [] });
        h.importService.importImportResult.mockResolvedValue(result);
        await h.clickContinue();

        expect(h.keeperDirectImportService.handleImport).toHaveBeenCalledTimes(2);
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });

      it("does not import when the Keeper partial-import confirmation dialog is dismissed", async () => {
        await enterKeeperCredentials();
        const result = new ImportResult();
        result.ciphers = [{} as never];
        h.keeperDirectImportService.handleImport.mockResolvedValue({
          result,
          errors: [{ id: "row-1", reason: "error" } as never],
        });
        h.dialogService.open.mockReturnValue({ closed: of(false) } as never);

        await h.clickContinue();

        expect(h.importService.importImportResult).not.toHaveBeenCalled();
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("imports the confirmed partial result when the Keeper confirmation dialog is accepted", async () => {
        await enterKeeperCredentials();
        const result = new ImportResult();
        result.ciphers = [{} as never];
        h.keeperDirectImportService.handleImport.mockResolvedValue({
          result,
          errors: [{ id: "row-1", reason: "error" } as never],
        });
        h.dialogService.open.mockReturnValue({ closed: of(true) } as never);
        h.importService.importImportResult.mockResolvedValue(result);

        await h.clickContinue();

        expect(h.importService.importImportResult).toHaveBeenCalledWith(
          result,
          undefined,
          undefined,
          false,
        );
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });
    });

    describe("LastPass direct", () => {
      const enterLastPassCredentials = async () => {
        await h.setup("lastpasscsv", ClientType.Desktop);
        await h.clickContinue();
        await h.type("importer-controls_input_lastpass-email", "user@example.com");
      };

      it("runs a real LastPass direct login, then imports the resulting csv through the generic path", async () => {
        await enterLastPassCredentials();
        fireEvent.click(h.byId("importer-controls_input_include-shared-folders")!);
        await h.flush();
        h.lastPassDirectImportService.handleImport.mockResolvedValue("url,username,password\n");
        succeedImport();

        await h.clickContinue();

        expect(h.lastPassDirectImportService.handleImport).toHaveBeenCalledWith(
          "user@example.com",
          true,
          expect.any(LastPassAuthSession),
        );
        expect(h.importService.getImporter).toHaveBeenCalledWith(
          "lastpasscsv",
          expect.any(Function),
          undefined,
        );
        expect(h.importService.import).toHaveBeenCalledWith(
          {},
          "url,username,password\n",
          undefined,
          undefined,
          false,
        );
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });

      it("surfaces a LastPass login failure as an inline email field error, not the generic error dialog", async () => {
        await enterLastPassCredentials();
        h.lastPassDirectImportService.handleImport.mockRejectedValue(new Error("Invalid password"));

        await h.clickContinue();

        expect(h.errors()).toEqual(["incorrectUsernameOrPassword"]);
        expect(h.onComplete).not.toHaveBeenCalled();
      });

      it("recovers on a retry after a LastPass login failure, instead of leaving submit() permanently blocked", async () => {
        await enterLastPassCredentials();
        h.lastPassDirectImportService.handleImport.mockRejectedValueOnce(
          new Error("Invalid password"),
        );
        await h.clickContinue();
        expect(h.onComplete).not.toHaveBeenCalled();

        h.lastPassDirectImportService.handleImport.mockResolvedValueOnce("url,username,password\n");
        succeedImport();
        await h.clickContinue();

        expect(h.lastPassDirectImportService.handleImport).toHaveBeenCalledTimes(2);
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });
    });

    describe("Chromium", () => {
      const login = {
        login: { url: "https://example.com", username: "alice", password: "hunter2", note: "" },
      };

      beforeEach(() => {
        chromium();
        h.importMetadataService.getAvailableProfiles.mockResolvedValue([
          { id: "Default", name: "Default" },
        ]);
      });

      it("does not fetch Chromium logins when no profile is selected, but does once one is", async () => {
        await h.setup("chromecsv", ClientType.Desktop);

        await h.clickContinue();
        expect(h.importMetadataService.getChromiumLogins).not.toHaveBeenCalled();
        expect(h.errors()).toEqual(["inputRequired"]);

        await h.pickOption("importer-controls_select_profile", "Default");
        h.importMetadataService.getChromiumLogins.mockResolvedValue([login] as never);
        succeedImport();

        await h.clickContinue();
        expect(h.importMetadataService.getChromiumLogins).toHaveBeenCalledWith(
          "chromecsv",
          "Default",
        );
      });

      it("imports a Chromium profile's real logins through the generic csv path", async () => {
        await h.setup("chromecsv", ClientType.Desktop);
        await h.pickOption("importer-controls_select_profile", "Default");
        h.importMetadataService.getChromiumLogins.mockResolvedValue([login] as never);
        succeedImport();

        await h.clickContinue();

        expect(h.importMetadataService.getChromiumLogins).toHaveBeenCalledWith(
          "chromecsv",
          "Default",
        );
        expect(h.importService.getImporter).toHaveBeenCalledWith(
          "chromecsv",
          expect.any(Function),
          undefined,
        );
        expect(h.importService.import).toHaveBeenCalledWith(
          {},
          expect.stringContaining("example.com"),
          undefined,
          undefined,
          false,
        );
        expect(h.onComplete).toHaveBeenCalledTimes(1);
      });

      it("opens the generic error dialog when the Chromium import returns no logins at all", async () => {
        await h.setup("chromecsv", ClientType.Desktop);
        await h.pickOption("importer-controls_select_profile", "Default");
        h.importMetadataService.getChromiumLogins.mockResolvedValue([]);

        await h.clickContinue();

        expect(h.onError).toHaveBeenCalledWith(expect.any(Error));
        expect(h.onComplete).not.toHaveBeenCalled();
      });
    });
  });

  describe("unknown SDK credential kinds", () => {
    it("throws instead of silently cancelling when an SDK format declares an unrecognized credential kind", async () => {
      const real = h.importService.getImportOption.getMockImplementation()!;
      h.importService.getImportOption.mockImplementation((id) =>
        id === "keepasskdbx"
          ? buildOption({
              id: "keepasskdbx",
              name: "KeePass (kdbx)",
              acceptedFileTypes: ["kdbx"],
              pasteFormats: [],
              sdk: { fileTypes: ["kdbx"], credentialKind: "somethingNew" as CredentialKind },
            })
          : real(id),
      );
      await h.setup("keepass", ClientType.Web);
      await h.chooseFile(new File(["0123456789"], "export.kdbx"));
      await h.type("importer-controls_input_kdbx-password", "hunter2");

      await h.clickContinue();

      expect(h.onError).toHaveBeenCalledWith(expect.any(Error));
      expect(h.onComplete).not.toHaveBeenCalled();
    });
  });

  describe("account-encrypted Bitwarden export errors", () => {
    const accountEncrypted = JSON.stringify({
      encrypted: true,
      encKeyValidation_DO_NOT_EDIT: "enc-key-validation",
      items: [],
      folders: [],
    });

    it("shows a toast, not the generic error dialog, when an account-encrypted export can't be decrypted by the current account", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([accountEncrypted], "export.json"));
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue(
        new ImportResultError("importEncKeyError", ImportResultErrorKey.AccountMismatch),
      );

      await h.clickContinue();

      expect(h.toastService.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "importAccountMismatchError" }),
      );
      expect(h.onError).not.toHaveBeenCalled();
      expect(h.onComplete).not.toHaveBeenCalled();
    });

    it("shows the generic error dialog, not a toast, for a malformed export with no errorKey", async () => {
      await h.setup("bitwarden", ClientType.Web);
      await h.chooseFile(new File([accountEncrypted], "export.json"));
      h.importService.getImporter.mockReturnValue({} as never);
      h.importService.import.mockRejectedValue(new ImportResultError("importEncKeyError"));

      await h.clickContinue();

      expect(h.onError).toHaveBeenCalledWith(expect.any(ImportResultError));
      expect(h.toastService.showToast).not.toHaveBeenCalledWith(
        expect.objectContaining({ message: "importAccountMismatchError" }),
      );
      expect(h.onComplete).not.toHaveBeenCalled();
    });
  });
});
