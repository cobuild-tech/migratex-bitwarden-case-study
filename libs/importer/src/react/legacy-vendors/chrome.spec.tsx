import { act, fireEvent, render } from "@testing-library/react";
import { mock, MockProxy } from "jest-mock-extended";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ControlState } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { ImportType } from "../../models";

import { ChromeFields, chromiumBrowserName, chromiumErrorMessage, loadChromiumCsv } from "./chrome";

const t = (key: string) => key;
const login = { url: "https://a.example", username: "user", password: "pw", note: "n" };

/** Characterizes `ImportChromeComponent` (the legacy Chromium profile import) against the React
 *  port: browser naming, error translation, CSV loading, and the profile picker. */
describe("React legacy Chromium import", () => {
  let log: MockProxy<LogService>;

  beforeEach(() => {
    log = mock<LogService>();
  });

  describe("chromiumBrowserName", () => {
    it.each<[ImportType, string]>([
      ["edgecsv", "Microsoft Edge"],
      ["operacsv", "Opera"],
      ["bravecsv", "Brave"],
      ["vivaldicsv", "Vivaldi"],
      ["arccsv", "Arc"],
      ["chromecsv", "Chrome"],
    ])("names %s %s", (format, name) => {
      expect(chromiumBrowserName(format)).toBe(name);
    });
  });

  describe("chromiumErrorMessage", () => {
    it("shows a string error as it is", () => {
      expect(chromiumErrorMessage("Profile locked", t)).toBe("Profile locked");
    });

    it("shows an Error's message", () => {
      expect(chromiumErrorMessage(new Error("Keychain denied"), t)).toBe("Keychain denied");
    });

    it("falls back to errorOccurred for anything without a message", () => {
      expect(chromiumErrorMessage(undefined, t)).toBe("errorOccurred");
      expect(chromiumErrorMessage({}, t)).toBe("errorOccurred");
    });
  });

  describe("loadChromiumCsv (`validateAndEmitData`)", () => {
    it("asks the browser by its display name and returns the logins as CSV", async () => {
      const importFromBrowser = jest.fn().mockResolvedValue([{ login }]);

      const result = await loadChromiumCsv(importFromBrowser, "edgecsv", "Default", t, log);

      expect(importFromBrowser).toHaveBeenCalledWith("Microsoft Edge", "Default");
      expect(result).toHaveProperty("csv");
      expect((result as { csv: string }).csv).toContain("https://a.example");
    });

    it("refuses an empty profile with importNothingError", async () => {
      const result = await loadChromiumCsv(
        jest.fn().mockResolvedValue([]),
        "chromecsv",
        "p",
        t,
        log,
      );

      expect(result).toEqual({ error: "importNothingError" });
    });

    it("gives the generic error and logs the detail when any login failed to decrypt", async () => {
      const result = await loadChromiumCsv(
        jest
          .fn()
          .mockResolvedValue([
            { login },
            { failure: { url: "u", username: "n", error: "v3 encryption" } },
          ]),
        "chromecsv",
        "p",
        t,
        log,
      );

      expect(result).toEqual({ error: "errorOccurred" });
      expect(log.error).toHaveBeenCalledWith("Chromium importer failure:", "v3 encryption");
    });

    it("shows the browser's own error message when the import throws", async () => {
      const result = await loadChromiumCsv(
        jest.fn().mockRejectedValue(new Error("Browser is running")),
        "chromecsv",
        "p",
        t,
        log,
      );

      expect(result).toEqual({ error: "Browser is running" });
      expect(log.error).toHaveBeenCalledWith("Chromium importer error: Error: Browser is running");
    });
  });

  describe("ChromeFields (`<import-chrome>`)", () => {
    const control = {
      status: "VALID",
      touched: false,
      dirty: false,
      errors: null,
      required: true,
      requiredTrue: false,
    } as ControlState;
    const locator = (): ServiceLocator => ({
      get: ((token: unknown) => {
        if (token === I18nService) return mock<I18nService>({ t });
        if (token === LogService) return log;
        throw new Error("Missing service");
      }) as ServiceLocator["get"],
      getOptional: ((): null => null) as ServiceLocator["getOptional"],
    });

    const renderFields = async (props: Partial<Parameters<typeof ChromeFields>[0]> = {}) => {
      const onProfileChange = jest.fn();
      const onError = jest.fn();
      await act(async () => {
        render(
          <ServicesProvider locator={locator()}>
            <ChromeFields
              format="bravecsv"
              profile=""
              onProfileChange={onProfileChange}
              control={control}
              onError={onError}
              {...props}
            />
          </ServicesProvider>,
        );
      });
      return { onProfileChange, onError };
    };

    it("labels the picker Browser profile", async () => {
      await renderFields();

      expect(document.body.textContent).toContain("browserProfile");
    });

    it("loads the profiles once, for the browser's display name, and offers them", async () => {
      const load = jest.fn().mockResolvedValue([
        { id: "Default", name: "Person 1" },
        { id: "Profile 1", name: "Work" },
      ]);
      const { onProfileChange } = await renderFields({ onLoadProfilesFromBrowser: load });

      expect(load).toHaveBeenCalledTimes(1);
      expect(load).toHaveBeenCalledWith("Brave");

      fireEvent.mouseDown(document.querySelector("bit-select input")!);
      const work = Array.from(document.querySelectorAll<HTMLElement>("[role=option]")).find(
        (option) => option.textContent?.includes("Work"),
      )!;
      fireEvent.click(work);

      expect(onProfileChange).toHaveBeenCalledWith("Profile 1");
    });

    it("reports a failure to list profiles as an error message, and logs it", async () => {
      const failure = new Error("Not installed");
      const { onError } = await renderFields({
        onLoadProfilesFromBrowser: jest.fn().mockRejectedValue(failure),
      });

      expect(onError).toHaveBeenCalledWith("Not installed");
      expect(log.error).toHaveBeenCalledWith("Error loading profiles from browser:", failure);
    });

    it("renders an empty picker when the host can't list profiles", async () => {
      const { onError } = await renderFields({ onLoadProfilesFromBrowser: undefined });

      expect(document.querySelector("bit-select")).not.toBeNull();
      expect(onError).not.toHaveBeenCalled();
    });
  });
});
