/* eslint-disable @typescript-eslint/no-explicit-any -- loose stubs, as in the Angular stories */
import { EnvironmentInjector } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ServicesProvider } from "@bitwarden/react-core";

import { ImportControls } from "../import-controls";

import * as stories from "./import-controls.stories";
import { importServiceStub } from "./import-controls.stories";
import type { ImporterStorySetup } from "./story-kit";
import { storyI18n, storyLocator } from "./story-kit";

/** Port of `import-controls.stories.spec.ts`: drives each story's real submit path through the
 *  React card with the story's own mocks, tracking every missing i18n key and which completion
 *  path (the Angular spec's success/error dialog) fired. */

const RAW_JS_ERROR_PATTERN = /is not a function|cannot read propert|nullinjector|undefined is not/i;

type Story = { args: { importType: any }; parameters: { setup: ImporterStorySetup } };

describe("import-controls.stories (React) i18n and DI coverage", () => {
  let missedKeys: string[];
  let calledImportMethods: string[];
  let onComplete: jest.Mock;
  let onError: jest.Mock;

  beforeEach(() => {
    missedKeys = [];
    calledImportMethods = [];
    onComplete = jest.fn();
    onError = jest.fn((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      // A broken stub throws a raw JS error; the Angular spec fails the dialog the same way.
      if (RAW_JS_ERROR_PATTERN.test(message)) {
        throw new Error(`onError received a raw JS error: ${message}`);
      }
    });
    for (const method of ["import", "importWithSdk", "importImportResult"] as const) {
      const original = (importServiceStub as any)[method];
      jest.spyOn(importServiceStub as any, method).mockImplementation((...args: unknown[]) => {
        calledImportMethods.push(method);
        return original(...args);
      });
    }
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const settle = async () => {
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    }
  };

  const mount = async (input: unknown) => {
    const story = input as Story;
    const { setup } = story.parameters;
    const i18n = storyI18n(setup.messages, (key) => missedKeys.push(key));
    TestBed.configureTestingModule({
      providers: [{ provide: I18nService, useValue: i18n }, ...(setup.providers ?? [])],
    });
    const injector = TestBed.inject(EnvironmentInjector);
    const react = new Map<unknown, unknown>([
      [I18nService, i18n],
      ...(setup.react ?? []),
      [EnvironmentInjector, injector],
    ]);
    await act(async () => {
      render(
        <ServicesProvider locator={storyLocator(react, injector)}>
          <ImportControls
            importType={story.args.importType}
            onBack={jest.fn()}
            onComplete={onComplete}
            onError={onError}
            requestPassword={() => Promise.resolve(null)}
          />
        </ServicesProvider>,
      );
    });
    await settle();
  };

  const continueButton = () => document.querySelector("#importer-controls_button_continue")!;
  const submit = async () => {
    await act(async () => {
      fireEvent.click(continueButton());
    });
    await settle();
  };
  const chooseFile = async (file: File, index = -1) => {
    const inputs = document.querySelectorAll<HTMLInputElement>('input[type="file"]');
    const input = index < 0 ? inputs[inputs.length - 1] : inputs[index];
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
  };
  const pickOption = async (comboboxIndex: number, name: RegExp) => {
    const combobox = screen.getAllByRole("combobox")[comboboxIndex];
    await act(async () => {
      fireEvent.mouseDown(combobox);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("option", { name }));
    });
  };
  const kdbxFile = () => {
    const file = new File(["kdbx"], "export.kdbx");
    Object.defineProperty(file, "arrayBuffer", {
      value: () => Promise.resolve(new ArrayBuffer(10)),
    });
    return file;
  };

  describe("guard mechanisms themselves", () => {
    it("the raw-JS-error pattern matches real broken-stub messages", () => {
      expect(RAW_JS_ERROR_PATTERN.test("this.importService.getImporter is not a function")).toBe(
        true,
      );
      expect(RAW_JS_ERROR_PATTERN.test("Cannot read property 'foo' of undefined")).toBe(true);
    });

    it("the raw-JS-error pattern does not match real localized messages", () => {
      expect(RAW_JS_ERROR_PATTERN.test("Nothing was imported.")).toBe(false);
      expect(RAW_JS_ERROR_PATTERN.test("An error has occurred.")).toBe(false);
      expect(RAW_JS_ERROR_PATTERN.test("Invalid master password")).toBe(false);
    });
  });

  it("VendorDirect: advances to credentials, enters a valid email, then submits", async () => {
    await mount(stories.VendorDirect);

    await submit(); // intro → credentials
    const email = document.querySelector<HTMLInputElement>(
      "#importer-controls_input_keeper-email",
    )!;
    await act(async () => {
      fireEvent.change(email, { target: { value: "user@example.com" } });
    });
    await submit();

    // The Keeper stub always rejects, surfacing as an inline field error, not a completion.
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual([]);
    await waitFor(() => expect(email.getAttribute("aria-invalid")).toBe("true"));
    expect(missedKeys).toEqual([]);
  });

  it("VendorDirect: submitting with an empty, untouched-until-now email marks it touched safely", async () => {
    await mount(stories.VendorDirect);

    await submit(); // intro → credentials
    await submit();

    const email = document.querySelector<HTMLInputElement>(
      "#importer-controls_input_keeper-email",
    )!;
    // The required message is the React counterpart of markAllAsTouched() on the email control.
    // Angular forms are `novalidate`; without it the browser's required-field check swallows submit.
    await waitFor(() => expect(screen.queryByText("Email is required.")).not.toBeNull());
    expect(email).not.toBeNull();
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual([]);
    expect(missedKeys).toEqual([]);
  });

  it("VendorDirectHiddenOnWeb: manual mode (Web can't reach direct), choose a file, submit", async () => {
    await mount(stories.VendorDirectHiddenOnWeb);

    expect(document.querySelector("#importer-controls_input_keeper-email")).toBeNull();
    expect(document.querySelector('input[type="file"]')).not.toBeNull();
    await chooseFile(new File(["a,b"], "export.csv"));
    await submit();

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual(["import"]);
    expect(missedKeys).toEqual([]);
  });

  it("Chromium: selects a profile, then submits", async () => {
    await mount(stories.Chromium);

    await pickOption(0, /^Default$/);
    await submit();

    // The stub always resolves zero logins, so this fails before the import call — correctly.
    expect(onError).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual([]);
    expect(missedKeys).toEqual([]);
  });

  it("ChromiumNoProfiles: mounts and shows the empty-profile-list error callout", async () => {
    await mount(stories.ChromiumNoProfiles);

    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual([]);
    expect(missedKeys).toEqual([]);
  });

  it("FileOnly: chooses a file, then submits", async () => {
    await mount(stories.FileOnly);

    await chooseFile(new File(["a,b"], "export.csv"));
    await submit();

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual(["import"]);
    expect(missedKeys).toEqual([]);
  });

  it("VendorFormatGrouping: picks a csv format, chooses a matching .csv, then submits", async () => {
    await mount(stories.VendorFormatGrouping);

    await pickOption(0, /Windows/);
    await chooseFile(new File(["a,b"], "export.csv"));
    await submit();

    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual(["import"]);
    expect(missedKeys).toEqual([]);
  });

  it("KdbxCredentials: chooses a .kdbx file, adds a key file, enters a password, then submits", async () => {
    await mount(stories.KdbxCredentials);

    await chooseFile(kdbxFile());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /add key file/i }));
    });
    const password = document.querySelector<HTMLInputElement>('input[type="password"]')!;
    await act(async () => {
      fireEvent.change(password, { target: { value: "hunter2" } });
    });
    await submit();

    // Confirms the real SDK branch fired, not just that a completion happened.
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual(["importWithSdk"]);
    expect(missedKeys).toEqual([]);
  });

  it("KdbxCredentials: submitting with an empty password stops before importing", async () => {
    await mount(stories.KdbxCredentials);

    await chooseFile(kdbxFile());
    await submit();

    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
    expect(calledImportMethods).toEqual([]);
    expect(missedKeys).toEqual([]);
  });
});
