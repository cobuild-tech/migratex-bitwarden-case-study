import { ChangeEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FormProvider, useForm, useWatch } from "react-hook-form";
import { concat, NEVER, of } from "rxjs";

import { Account } from "@bitwarden/common/auth/abstractions/account.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { unsafeUrlReason } from "@bitwarden/common/tools/url-safety";
import { Constraints } from "@bitwarden/common/tools/types";
import {
  Card,
  Checkbox,
  DialogService,
  FormControl,
  FormControlGroup,
  FormField,
  Input,
  PasswordInputToggle,
  RadioButton,
  Section,
  SectionHeader,
  Spinner,
  Typography,
  useBitField,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";
import {
  Algorithm,
  AlgorithmMetadata,
  CatchallGenerationOptions,
  CredentialGeneratorService,
  EffUsernameGenerationOptions,
  ForwarderOptions,
  GeneratorConstraints,
  GeneratorMetadata,
  isForwarderExtensionId,
  PassphraseGenerationOptions,
  PasswordGeneratorSettings,
  SubaddressGenerationOptions,
} from "@bitwarden/generator-core";

type BoundSettings<Settings extends object> = {
  state: Settings;
  constraints: Constraints<Settings>;
  policy: GeneratorConstraints<Settings> | null;
  update: (patch: Partial<Settings>) => void;
};

function useBoundSettings<Settings extends object>(
  metadata: GeneratorMetadata<Settings>,
  account: Account,
  onUpdated?: () => void,
): BoundSettings<Settings> | null {
  const generator = useService(CredentialGeneratorService);
  // Never completes: a completed account$ ends the settings stream, and StrictMode would run a
  // completing cleanup before the settings load.
  const account$ = useMemo(() => concat(of(account), NEVER), [account]);

  const settings = useMemo(
    () => generator.settings(metadata, { account$ }),
    [account$, generator, metadata],
  );
  const policy$ = useMemo(
    () => generator.policy$(metadata, { account$ }),
    [account$, generator, metadata],
  );
  const snapshot = useObservable(settings.withConstraints$, null);
  const policy = useObservable<GeneratorConstraints<Settings> | null>(policy$, null);

  const latest = useRef<Settings | null>(null);
  useEffect(() => {
    latest.current = snapshot?.state ?? null;
  }, [snapshot]);

  const update = useCallback(
    (patch: Partial<Settings>) => {
      if (!latest.current) return;
      const value = { ...latest.current, ...patch };
      latest.current = value;
      settings.next(value);
    },
    [settings],
  );

  const updated = useRef(onUpdated);
  useEffect(() => {
    updated.current = onUpdated;
  }, [onUpdated]);
  const observedSettings = useRef(settings);
  const sawInitial = useRef(false);
  useEffect(() => {
    if (observedSettings.current !== settings) {
      observedSettings.current = settings;
      sawInitial.current = false;
    }
    if (!snapshot) return;
    if (!sawInitial.current) {
      sawInitial.current = true;
      return;
    }
    updated.current?.();
  }, [settings, snapshot]);

  if (!snapshot) return null;
  return { state: snapshot.state, constraints: snapshot.constraints, policy, update };
}

function numericValidators(min?: number, max?: number): ValidatorFn[] {
  return [
    ...(min == null ? [] : [Validators.min(min)]),
    ...(max == null ? [] : [Validators.max(max)]),
  ];
}

function hasRangeOfValues(min?: number, max?: number) {
  return (min ?? 0) < (max ?? Number.POSITIVE_INFINITY);
}

type PasswordForm = Omit<PasswordGeneratorSettings, "ambiguous"> & { avoidAmbiguous: boolean };

function PasswordSettingsForm({ bound }: { bound: BoundSettings<PasswordGeneratorSettings> }) {
  const { t } = useI18n();
  const state: PasswordForm = {
    ...bound.state,
    avoidAmbiguous: !bound.state.ambiguous,
  };
  const form = useForm<PasswordForm>({ values: state });
  const uppercase = useWatch({ control: form.control, name: "uppercase" });
  const lowercase = useWatch({ control: form.control, name: "lowercase" });
  const number = useWatch({ control: form.control, name: "number" });
  const special = useWatch({ control: form.control, name: "special" });
  const avoidAmbiguous = useWatch({ control: form.control, name: "avoidAmbiguous" });
  const constraints = bound.constraints;
  const policy = bound.policy?.constraints;
  const length = useBitField({
    control: form.control,
    name: "length",
    validators: numericValidators(constraints.length?.min, constraints.length?.max),
  });
  const minNumber = useBitField({
    control: form.control,
    name: "minNumber",
    validators: numericValidators(constraints.minNumber?.min, constraints.minNumber?.max),
  });
  const minSpecial = useBitField({
    control: form.control,
    name: "minSpecial",
    validators: numericValidators(constraints.minSpecial?.min, constraints.minSpecial?.max),
  });
  const lastMinNumber = useRef(Math.max(state.minNumber ?? 1, 1));
  const lastMinSpecial = useRef(Math.max(state.minSpecial ?? 1, 1));

  const save = (patch: Partial<PasswordForm> = {}) => {
    const value = { ...form.getValues(), ...patch };
    for (const [key, next] of Object.entries(patch)) {
      form.setValue(key as keyof PasswordForm, next as never);
    }
    const { avoidAmbiguous, ...settings } = value;
    bound.update({ ...settings, ambiguous: !avoidAmbiguous });
  };
  const lengthHint =
    t(
      "spinboxBoundariesHint",
      constraints.length?.min?.toString(),
      constraints.length?.max?.toString(),
    ) +
    ((state.length ?? 0) <= (constraints.length?.recommendation ?? 0)
      ? t("passwordLengthRecommendationHint", constraints.length?.recommendation?.toString())
      : "");

  return (
    <FormProvider {...form}>
      <Section>
        <SectionHeader>
          <Typography variant="h6">{t("options")}</Typography>
        </SectionHeader>
        <div className="tw-container">
          <Card className="tw-mb-4">
            <FormField label={t("length")} hint={lengthHint} control={length.control} disableMargin>
              <Input
                type="number"
                {...length.field}
                disabled={!hasRangeOfValues(policy?.length?.min, policy?.length?.max)}
                min={constraints.length?.min}
                max={constraints.length?.max}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  length.field.onChange(event.currentTarget.valueAsNumber)
                }
                onBlur={() => {
                  length.field.onBlur();
                  save();
                }}
              />
            </FormField>
          </Card>
          <Card>
            <div className="tw-mb-4">{t("include")}</div>
            <div className="tw-mb-4 tw-flex tw-flex-wrap tw-gap-4 sm:tw-gap-8">
              <FormControl className="!tw-mb-0" label={t("uppercaseLabel")}>
                <Checkbox
                  title={t("uppercaseDescription")}
                  checked={!!uppercase}
                  disabled={!!policy?.uppercase?.readonly}
                  onChange={(event) => save({ uppercase: event.currentTarget.checked })}
                />
              </FormControl>
              <FormControl className="!tw-mb-0" label={t("lowercaseLabel")}>
                <Checkbox
                  title={t("lowercaseDescription")}
                  checked={!!lowercase}
                  disabled={!!policy?.lowercase?.readonly}
                  onChange={(event) => save({ lowercase: event.currentTarget.checked })}
                />
              </FormControl>
              <FormControl className="!tw-mb-0" label={t("numbersLabel")}>
                <Checkbox
                  title={t("numbersDescription")}
                  checked={!!number}
                  disabled={!!policy?.number?.readonly}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    const current = form.getValues("minNumber") ?? 0;
                    if (current > 0) lastMinNumber.current = current;
                    save({ number: checked, minNumber: checked ? lastMinNumber.current : 0 });
                  }}
                />
              </FormControl>
              <FormControl
                className="!tw-mb-0"
                // `title` on the `bit-form-control` host, as in Angular. HostAttributes omits
                // `title`, but FormControl spreads the rest onto the host.
                {...{ title: t("specialCharactersDescription") }}
                label={
                  <>
                    <span aria-hidden="true">!@#$%^&amp;*</span>
                    <span className="tw-sr-only">{t("specialCharactersDescription")}</span>
                  </>
                }
              >
                <Checkbox
                  checked={!!special}
                  disabled={!!policy?.special?.readonly}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked;
                    const current = form.getValues("minSpecial") ?? 0;
                    if (current > 0) lastMinSpecial.current = current;
                    save({ special: checked, minSpecial: checked ? lastMinSpecial.current : 0 });
                  }}
                />
              </FormControl>
            </div>
            <div className="tw-flex">
              <FormField
                className="tw-w-full tw-basis-1/2 tw-mr-4"
                label={t("minNumbers")}
                control={minNumber.control}
              >
                <Input
                  type="number"
                  {...minNumber.field}
                  disabled={!hasRangeOfValues(policy?.minNumber?.min, policy?.minNumber?.max)}
                  min={constraints.minNumber?.min}
                  max={constraints.minNumber?.max}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    minNumber.field.onChange(event.currentTarget.valueAsNumber)
                  }
                  onBlur={() => {
                    minNumber.field.onBlur();
                    const value = form.getValues("minNumber") ?? 0;
                    if (value > 0) lastMinNumber.current = value;
                    save({ number: value > 0 });
                  }}
                />
              </FormField>
              <FormField
                className="tw-w-full tw-basis-1/2"
                label={t("minSpecial")}
                control={minSpecial.control}
              >
                <Input
                  type="number"
                  {...minSpecial.field}
                  disabled={!hasRangeOfValues(policy?.minSpecial?.min, policy?.minSpecial?.max)}
                  min={constraints.minSpecial?.min}
                  max={constraints.minSpecial?.max}
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    minSpecial.field.onChange(event.currentTarget.valueAsNumber)
                  }
                  onBlur={() => {
                    minSpecial.field.onBlur();
                    const value = form.getValues("minSpecial") ?? 0;
                    if (value > 0) lastMinSpecial.current = value;
                    save({ special: value > 0 });
                  }}
                />
              </FormField>
            </div>
            <FormControl disableMargin={!policy?.policyInEffect} label={t("avoidAmbiguous")}>
              <Checkbox
                checked={avoidAmbiguous}
                onChange={(event) => save({ avoidAmbiguous: event.currentTarget.checked })}
              />
            </FormControl>
            {policy?.policyInEffect && (
              <Typography variant="helper">{t("generatorPolicyInEffect")}</Typography>
            )}
          </Card>
        </div>
      </Section>
    </FormProvider>
  );
}

function PassphraseSettingsForm({ bound }: { bound: BoundSettings<PassphraseGenerationOptions> }) {
  const { t } = useI18n();
  const form = useForm<PassphraseGenerationOptions>({ values: bound.state });
  const numWords = useWatch({ control: form.control, name: "numWords" });
  const wordSeparator = useWatch({ control: form.control, name: "wordSeparator" });
  const capitalize = useWatch({ control: form.control, name: "capitalize" });
  const includeNumber = useWatch({ control: form.control, name: "includeNumber" });
  const policy = bound.policy?.constraints;
  const save = (patch: Partial<PassphraseGenerationOptions> = {}) => {
    const value = { ...form.getValues(), ...patch };
    for (const [key, next] of Object.entries(patch)) {
      form.setValue(key as keyof PassphraseGenerationOptions, next as never);
    }
    bound.update(value);
  };
  const hint =
    t(
      "spinboxBoundariesHint",
      bound.constraints.numWords?.min?.toString(),
      bound.constraints.numWords?.max?.toString(),
    ) +
    ((bound.state.numWords ?? 0) <= (bound.constraints.numWords?.recommendation ?? 0)
      ? t(
          "passphraseNumWordsRecommendationHint",
          bound.constraints.numWords?.recommendation?.toString(),
        )
      : "");
  return (
    <FormProvider {...form}>
      <Section>
        <SectionHeader>
          <Typography variant="h6">{t("options")}</Typography>
        </SectionHeader>
        <div className="tw-container">
          <Card className="tw-mb-4">
            <FormField label={t("numWords")} hint={hint} disableMargin>
              <Input
                type="number"
                value={numWords ?? 0}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  form.setValue("numWords", event.currentTarget.valueAsNumber)
                }
                onBlur={() => save()}
              />
            </FormField>
          </Card>
          <Card>
            <FormField label={t("wordSeparator")}>
              <Input
                value={wordSeparator ?? ""}
                maxLength={policy?.wordSeparator?.maxLength ?? 0}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  form.setValue("wordSeparator", event.currentTarget.value)
                }
                onBlur={() => save()}
              />
            </FormField>
            <FormControl label={t("capitalize")}>
              <Checkbox
                checked={!!capitalize}
                disabled={!!policy?.capitalize?.readonly}
                onChange={(event) => save({ capitalize: event.currentTarget.checked })}
              />
            </FormControl>
            <FormControl disableMargin={!policy?.policyInEffect} label={t("includeNumber")}>
              <Checkbox
                checked={!!includeNumber}
                disabled={!!policy?.includeNumber?.readonly}
                onChange={(event) => save({ includeNumber: event.currentTarget.checked })}
              />
            </FormControl>
            {policy?.policyInEffect && (
              <Typography variant="helper">{t("generatorPolicyInEffect")}</Typography>
            )}
          </Card>
        </div>
      </Section>
    </FormProvider>
  );
}

function UsernameSettingsForm({ bound }: { bound: BoundSettings<EffUsernameGenerationOptions> }) {
  const { t } = useI18n();
  return (
    <div className="tw-container">
      <FormControl label={t("capitalize")}>
        <Checkbox
          checked={!!bound.state.wordCapitalize}
          onChange={(event) => bound.update({ wordCapitalize: event.currentTarget.checked })}
        />
      </FormControl>
      <FormControl label={t("includeNumber")}>
        <Checkbox
          checked={!!bound.state.wordIncludeNumber}
          onChange={(event) => bound.update({ wordIncludeNumber: event.currentTarget.checked })}
        />
      </FormControl>
    </div>
  );
}

function CatchallSettingsForm({ bound }: { bound: BoundSettings<CatchallGenerationOptions> }) {
  const { t } = useI18n();
  const form = useForm<CatchallGenerationOptions>({ values: bound.state });
  const catchallType = useWatch({ control: form.control, name: "catchallType" });
  const catchallDomain = useWatch({ control: form.control, name: "catchallDomain" });
  return (
    <FormProvider {...form}>
      <div className="tw-container">
        <FormControlGroup
          block
          label={t("type")}
          value={catchallType ?? "random"}
          onChange={(value) => {
            form.setValue("catchallType", value as CatchallGenerationOptions["catchallType"]);
            bound.update({ catchallType: value as CatchallGenerationOptions["catchallType"] });
          }}
        >
          <RadioButton value="random" label={t("random")} />
          <RadioButton value="website-name" label={t("websiteName")} />
        </FormControlGroup>
        <FormField label={t("domainName")}>
          <Input
            value={catchallDomain ?? ""}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              form.setValue("catchallDomain", event.currentTarget.value)
            }
            onBlur={() => bound.update(form.getValues())}
          />
        </FormField>
      </div>
    </FormProvider>
  );
}

function SubaddressSettingsForm({ bound }: { bound: BoundSettings<SubaddressGenerationOptions> }) {
  const { t } = useI18n();
  const form = useForm<SubaddressGenerationOptions>({ values: bound.state });
  const subaddressEmail = useWatch({ control: form.control, name: "subaddressEmail" });
  return (
    <FormProvider {...form}>
      <div className="tw-container">
        <FormField label={t("email")}>
          <Input
            value={subaddressEmail ?? ""}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              form.setValue("subaddressEmail", event.currentTarget.value)
            }
            onBlur={() => bound.update(form.getValues())}
          />
        </FormField>
      </div>
    </FormProvider>
  );
}

function ForwarderSettingsForm({
  bound,
  metadata,
}: {
  bound: BoundSettings<ForwarderOptions>;
  metadata: GeneratorMetadata<ForwarderOptions>;
}) {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const dialogs = useService(DialogService);
  type ForwarderForm = Omit<ForwarderOptions, "prefix"> & { prefix: boolean };
  const values: ForwarderForm = {
    ...bound.state,
    prefix: bound.state.prefix === "website",
  };
  const form = useForm<ForwarderForm>({ values });
  const domain = useWatch({ control: form.control, name: "domain" });
  const token = useWatch({ control: form.control, name: "token" });
  const prefix = useWatch({ control: form.control, name: "prefix" });
  const currentBaseUrl = useWatch({ control: form.control, name: "baseUrl" }) ?? "";
  const [trustedUrl, setTrustedUrl] = useState(bound.state.baseUrl || null);
  const baseUrlInput = useRef<HTMLInputElement | null>(null);
  const baseUrlValidator = useMemo<ValidatorFn>(
    () =>
      ({ value }) => {
        const unsafe = value ? unsafeUrlReason(String(value)) : null;
        return unsafe?.code === "invalid"
          ? {
              unsafeUrl: {
                code: unsafe.code,
                message: i18n.t("forwarderMalformedUrl"),
              },
            }
          : null;
      },
    [i18n],
  );
  const baseUrl = useBitField({
    control: form.control,
    name: "baseUrl",
    validators: [baseUrlValidator],
  });
  const markedStoredMalformedUrl = useRef(false);
  const updateSettings = bound.update;

  useEffect(() => {
    const value = bound.state.baseUrl;
    const unsafe = value ? unsafeUrlReason(value) : null;
    if (value && unsafe && unsafe.code !== "invalid" && bound.state.allowUnsafeUrlFor !== value) {
      updateSettings({ allowUnsafeUrlFor: value });
    }
  }, [bound.state.allowUnsafeUrlFor, bound.state.baseUrl, updateSettings]);

  useEffect(() => {
    if (
      !markedStoredMalformedUrl.current &&
      currentBaseUrl &&
      unsafeUrlReason(currentBaseUrl)?.code === "invalid"
    ) {
      markedStoredMalformedUrl.current = true;
      baseUrl.field.onBlur();
    }
  }, [baseUrl.field, currentBaseUrl]);

  const save = (patch: Partial<ForwarderForm> = {}, trust = trustedUrl) => {
    const value = { ...form.getValues(), ...patch };
    for (const [key, next] of Object.entries(patch)) {
      form.setValue(key as keyof ForwarderForm, next as never);
    }
    bound.update({
      ...value,
      prefix: value.prefix ? "website" : "",
      allowUnsafeUrlFor: trust ?? "",
    });
  };
  const commitBaseUrl = async () => {
    baseUrl.field.onBlur();
    let value = form.getValues("baseUrl") ?? "";
    if (!value) {
      setTrustedUrl(null);
      save({ baseUrl: "" }, null);
      return;
    }
    const unsafe = unsafeUrlReason(value);
    if (unsafe?.code === "invalid") return;
    let trust = trustedUrl;
    if (!unsafe) {
      trust = null;
      setTrustedUrl(null);
    }
    if (unsafe && trustedUrl !== value) {
      const trusted = await dialogs.openSimpleDialog({
        title: { key: "forwarderUnsafeUrlDialogTitle" },
        content: { key: "forwarderUnsafeUrlDialogContent" },
        type: "warning",
        acceptButtonText: { key: "forwarderTrustUrl" },
        cancelButtonText: { key: "cancel" },
      });
      if (trusted) {
        trust = value;
        setTrustedUrl(value);
      } else {
        trust = null;
        setTrustedUrl(null);
        value = "";
        form.setValue("baseUrl", "");
        queueMicrotask(() => baseUrlInput.current?.focus());
      }
    }
    save({ baseUrl: value }, trust);
  };
  const fields = metadata.capabilities.fields;
  const unsafe = currentBaseUrl ? unsafeUrlReason(currentBaseUrl) : null;
  const showTrustedHint = trustedUrl === currentBaseUrl && !!unsafe && unsafe.code !== "invalid";

  return (
    <FormProvider {...form}>
      <div className="tw-container">
        {fields.includes("domain") && (
          <FormField label={t("forwarderDomainName")} hint={t("forwarderDomainNameHint")}>
            <Input
              placeholder="example.com"
              value={domain ?? ""}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                form.setValue("domain", event.currentTarget.value)
              }
              onBlur={() => save()}
            />
          </FormField>
        )}
        {fields.includes("token") && (
          <FormField label={t("apiKey")} suffix={<PasswordInputToggle type="button" />}>
            <Input
              type="password"
              value={token ?? ""}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                form.setValue("token", event.currentTarget.value)
              }
              onBlur={() => save()}
            />
          </FormField>
        )}
        {fields.includes("prefix") && (
          <FormControl label={t("forwarderWebsitePrefix")} hint={t("forwarderWebsitePrefixHint")}>
            <Checkbox
              checked={prefix}
              onChange={(event) => save({ prefix: event.currentTarget.checked })}
            />
          </FormControl>
        )}
        {fields.includes("baseUrl") && (
          <FormField
            label={t("selfHostBaseUrl")}
            hint={showTrustedHint ? t("forwarderUrlTrustedHint") : undefined}
            control={baseUrl.control}
          >
            <Input
              {...baseUrl.field}
              ref={(element) => {
                baseUrl.field.ref(element);
                baseUrlInput.current = element as HTMLInputElement | null;
              }}
              onBlur={() => {
                void commitBaseUrl();
              }}
            />
          </FormField>
        )}
      </div>
    </FormProvider>
  );
}

function SettingsBody({
  account,
  metadata,
  onUpdated,
}: {
  account: Account;
  metadata: GeneratorMetadata<object>;
  onUpdated?: () => void;
}) {
  const bound = useBoundSettings(metadata, account, onUpdated);
  if (!bound) return <Spinner />;
  if (metadata.id === Algorithm.password)
    return (
      <PasswordSettingsForm bound={bound as unknown as BoundSettings<PasswordGeneratorSettings>} />
    );
  if (metadata.id === Algorithm.passphrase)
    return (
      <PassphraseSettingsForm
        bound={bound as unknown as BoundSettings<PassphraseGenerationOptions>}
      />
    );
  if (metadata.id === Algorithm.username)
    return (
      <UsernameSettingsForm
        bound={bound as unknown as BoundSettings<EffUsernameGenerationOptions>}
      />
    );
  if (metadata.id === Algorithm.catchall)
    return (
      <CatchallSettingsForm bound={bound as unknown as BoundSettings<CatchallGenerationOptions>} />
    );
  if (metadata.id === Algorithm.plusAddress)
    return (
      <SubaddressSettingsForm
        bound={bound as unknown as BoundSettings<SubaddressGenerationOptions>}
      />
    );
  if (isForwarderExtensionId(metadata.id))
    return (
      <ForwarderSettingsForm
        bound={bound as unknown as BoundSettings<ForwarderOptions>}
        metadata={metadata as unknown as GeneratorMetadata<ForwarderOptions>}
      />
    );
  return null;
}

export function GeneratorSettings({
  account,
  algorithm,
  onUpdated,
}: {
  account: Account;
  algorithm: AlgorithmMetadata;
  onUpdated: () => void;
}) {
  const generator = useService(CredentialGeneratorService);
  const metadata = useMemo(
    () =>
      (isForwarderExtensionId(algorithm.id)
        ? generator.forwarder(algorithm.id.forwarder)
        : generator.algorithm(algorithm.id)) as GeneratorMetadata<object>,
    [algorithm.id, generator],
  );
  const regenerate = metadata.capabilities.autogenerate ? onUpdated : undefined;
  return (
    <SettingsBody
      key={JSON.stringify(metadata.id)}
      account={account}
      metadata={metadata}
      onUpdated={regenerate}
    />
  );
}
