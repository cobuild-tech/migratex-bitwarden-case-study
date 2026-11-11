import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement, StrictMode } from "react";
import { BehaviorSubject, of } from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { VendorId } from "@bitwarden/common/tools/extension";
import {
  AlgorithmMetadata,
  BuiltIn,
  CredentialGeneratorService,
  ForwarderOptions,
  GeneratorMetadata,
  PasswordGeneratorSettings,
} from "@bitwarden/generator-core";
import { DialogService } from "@bitwarden/react-components";
import { ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { GeneratorSettings } from "./generator-settings";

const account = { id: "00000000-0000-0000-0000-000000000001" } as Account;

function settingsHarness<Settings extends object>(
  initial: Settings,
  constraints: Record<string, unknown> = {},
) {
  const output = new BehaviorSubject({ state: initial, constraints });
  const next = jest.fn((value: Settings) => output.next({ state: value, constraints }));
  return {
    output,
    next,
    subject: { withConstraints$: output, next },
  };
}

function renderSettings({
  metadata,
  initial,
  constraints = {},
  policy = {},
  confirmUnsafe = false,
}: {
  metadata: GeneratorMetadata<object>;
  initial: object;
  constraints?: Record<string, unknown>;
  policy?: Record<string, unknown>;
  confirmUnsafe?: boolean;
}) {
  const harness = settingsHarness(initial, constraints);
  const generator = {
    algorithm: jest.fn(() => metadata),
    forwarder: jest.fn(() => metadata),
    settings: jest.fn(() => harness.subject),
    policy$: jest.fn(() => of({ constraints: policy })),
  } as unknown as CredentialGeneratorService;
  const dialogs = {
    openSimpleDialog: jest.fn().mockResolvedValue(confirmUnsafe),
  } as unknown as DialogService;
  const i18n = {
    t: (key: string, ...values: string[]) => `${key}${values.filter(Boolean).join(":")}`,
  } as I18nService;
  const locator: ServiceLocator = {
    get: <T>(token: abstract new (...args: never[]) => T) => {
      if (token === CredentialGeneratorService) {
        return generator as T;
      }
      if (token === DialogService) {
        return dialogs as T;
      }
      if (token === I18nService) {
        return i18n as T;
      }
      throw new Error(`Missing test service: ${String(token)}`);
    },
    getOptional: <T>() => null as T | null,
  };
  const onUpdated = jest.fn();
  // The bridge hosts render under StrictMode, which runs effect cleanups once before mounting.
  render(
    createElement(
      StrictMode,
      null,
      createElement(
        ServicesProvider,
        { locator },
        createElement(GeneratorSettings, {
          account,
          algorithm: metadata as AlgorithmMetadata,
          onUpdated,
        }),
      ),
    ),
  );
  return { harness, dialogs, onUpdated };
}

describe("GeneratorSettings", () => {
  it("keeps the password checkbox and minimum-number cascade", async () => {
    const initial: PasswordGeneratorSettings = {
      length: 14,
      uppercase: true,
      lowercase: true,
      number: true,
      minNumber: 2,
      special: false,
      minSpecial: 0,
      ambiguous: true,
    };
    const { harness, onUpdated } = renderSettings({
      metadata: BuiltIn.password as GeneratorMetadata<object>,
      initial,
      constraints: {
        length: { min: 5, max: 128, recommendation: 14 },
        minNumber: { min: 0, max: 9 },
        minSpecial: { min: 0, max: 9 },
      },
    });

    const numbers = screen.getByLabelText("numbersLabel");
    fireEvent.click(numbers);
    expect(harness.next).toHaveBeenLastCalledWith(
      expect.objectContaining({ number: false, minNumber: 0 }),
    );

    fireEvent.click(numbers);
    expect(harness.next).toHaveBeenLastCalledWith(
      expect.objectContaining({ number: true, minNumber: 2 }),
    );
    await waitFor(() => expect(onUpdated).toHaveBeenCalled());
  });

  it("maps avoid-ambiguous back to the stored include-ambiguous setting", () => {
    const { harness } = renderSettings({
      metadata: BuiltIn.password as GeneratorMetadata<object>,
      initial: {
        length: 14,
        uppercase: true,
        lowercase: true,
        number: true,
        minNumber: 1,
        special: false,
        minSpecial: 0,
        ambiguous: true,
      },
    });

    const avoidAmbiguous = screen.getByLabelText("avoidAmbiguous") as HTMLInputElement;
    expect(avoidAmbiguous.checked).toBe(false);
    fireEvent.click(avoidAmbiguous);
    expect(harness.next).toHaveBeenLastCalledWith(expect.objectContaining({ ambiguous: false }));
  });

  it("applies policy-disabled controls and shows the policy notice", () => {
    renderSettings({
      metadata: BuiltIn.password as GeneratorMetadata<object>,
      initial: {
        length: 20,
        uppercase: true,
        lowercase: true,
        number: true,
        minNumber: 1,
        special: true,
        minSpecial: 1,
        ambiguous: false,
      },
      constraints: { length: { min: 20, max: 20 } },
      policy: {
        policyInEffect: true,
        length: { min: 20, max: 20 },
        uppercase: { readonly: true },
      },
    });

    expect((screen.getByLabelText("length") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("uppercaseLabel") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("generatorPolicyInEffect")).not.toBeNull();
  });

  it.each([
    {
      name: "passphrase",
      metadata: BuiltIn.passphrase,
      initial: { numWords: 6, wordSeparator: "-", capitalize: false, includeNumber: false },
      label: "wordSeparator",
      value: "_",
      expected: { wordSeparator: "_" },
    },
    {
      name: "catch-all email",
      metadata: BuiltIn.catchall,
      initial: { catchallType: "random", catchallDomain: "" },
      label: "domainName",
      value: "example.com",
      expected: { catchallDomain: "example.com" },
    },
    {
      name: "plus-address email",
      metadata: BuiltIn.plusAddress,
      initial: { subaddressType: "random", subaddressEmail: "" },
      label: "email",
      value: "person@example.com",
      expected: { subaddressEmail: "person@example.com" },
    },
  ])("persists $name text settings on commit", ({ metadata, initial, label, value, expected }) => {
    const { harness } = renderSettings({
      metadata: metadata as GeneratorMetadata<object>,
      initial,
      policy: { wordSeparator: { maxLength: 1 } },
    });

    const input = screen.getByLabelText(label);
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);

    expect(harness.next).toHaveBeenLastCalledWith(expect.objectContaining(expected));
  });

  it("persists random-word username options immediately", () => {
    const { harness } = renderSettings({
      metadata: BuiltIn.effWordList as GeneratorMetadata<object>,
      initial: { wordCapitalize: false, wordIncludeNumber: false },
    });

    fireEvent.click(screen.getByLabelText("capitalize"));

    expect(harness.next).toHaveBeenLastCalledWith(
      expect.objectContaining({ wordCapitalize: true }),
    );
  });

  it("prompts before persisting an unsafe forwarder base URL", async () => {
    const vendor = "forwarder-test" as VendorId;
    const metadata = {
      id: { forwarder: vendor },
      type: "email",
      weight: 300,
      i18nKeys: {
        name: { literal: "Forwarder" },
        description: "forwardedEmailDesc",
        generateCredential: "generateEmail",
        credentialGenerated: "emailGenerated",
        useCredential: "useThisEmail",
        credentialType: "email",
        copyCredential: "copyEmail",
      },
      capabilities: { autogenerate: false, fields: ["baseUrl"] },
      engine: { create: jest.fn() },
      profiles: {},
    } as unknown as GeneratorMetadata<ForwarderOptions>;
    const { harness, dialogs } = renderSettings({
      metadata: metadata as unknown as GeneratorMetadata<object>,
      initial: { baseUrl: "", allowUnsafeUrlFor: "" },
      confirmUnsafe: true,
    });

    const baseUrl = screen.getByLabelText("selfHostBaseUrl");
    fireEvent.change(baseUrl, { target: { value: "http://example.com" } });
    fireEvent.blur(baseUrl);

    await waitFor(() => expect(dialogs.openSimpleDialog).toHaveBeenCalled());
    await waitFor(() =>
      expect(harness.next).toHaveBeenLastCalledWith(
        expect.objectContaining({
          baseUrl: "http://example.com",
          allowUnsafeUrlFor: "http://example.com",
        }),
      ),
    );
  });
});
