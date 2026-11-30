import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { combineLatest, firstValueFrom, forkJoin, from, map, switchMap } from "rxjs";

import { UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { SecretVerificationRequest } from "@bitwarden/common/auth/models/request/secret-verification.request";
import { ApiKeyResponse } from "@bitwarden/common/auth/models/response/api-key.response";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { Verification } from "@bitwarden/common/auth/types/verification";
import { DeviceTrustServiceAbstraction } from "@bitwarden/common/key-management/device-trust/abstractions/device-trust.service.abstraction";
import { KeyConnectorService } from "@bitwarden/common/key-management/key-connector/abstractions/key-connector.service";
import { withPasswordManagerSdk } from "@bitwarden/common/key-management/utils";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { SdkService } from "@bitwarden/common/platform/abstractions/sdk/sdk.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { KdfConfigService } from "@bitwarden/key-management";
import { KeyRotationDialogService } from "@bitwarden/key-management-ui/key-rotation/key-rotation-dialog.service";
import { Argon2KdfConfig, KdfConfig, KdfType, PBKDF2KdfConfig } from "@bitwarden/legacy-crypto";
import { LogService } from "@bitwarden/logging";
import {
  BitForm,
  Button,
  Callout,
  Dialog,
  DialogService,
  FormField,
  IconButton,
  Input,
  Link,
  PasswordInputToggle,
  Popover,
  PopoverTrigger,
  Select,
  ToastService,
  Typography,
  Validators,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useService } from "@bitwarden/react-core";

import { UserVerificationFormInput } from "../auth/user-verification-form-input";
import { UserKeyRotationService } from "../../app/key-management/key-rotation/user-key-rotation.service";

export type ApiKeyDialogData = {
  keyType: string;
  isRotation?: boolean;
  entityId: string;
  postKey: (entityId: string, request: SecretVerificationRequest) => Promise<ApiKeyResponse>;
  scope: string;
  grantType: string;
  apiKeyTitle: string;
  apiKeyWarning: string;
  apiKeyDescription: string;
};

/** React port of `ApiKeyComponent`. */
export function ApiKeyDialog() {
  const { t } = useI18n();
  const data = useDialogData<ApiKeyDialogData>();
  const ref = useDialogRef();
  const userVerification = useService(UserVerificationService);
  const verificationRef = useRef<Verification | null>(null);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const [credentials, setCredentials] = useState<{ clientId: string; clientSecret: string }>();
  const form = useBitForm<Record<string, never>>({ mode: "all", defaultValues: {} });

  const submit = async () => {
    if (verificationRef.current == null) return;
    const request = await userVerification.buildRequest(verificationRef.current);
    const response = await data.postKey(data.entityId, request);
    setCredentials({ clientId: `${data.keyType}.${data.entityId}`, clientSecret: response.apiKey });
  };

  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        title={t(data.apiKeyTitle)}
        footer={
          <>
            {!credentials && (
              <Button type="submit" buttonType="primary" formButton>
                {t(data.isRotation ? "rotateApiKey" : "viewApiKey")}
              </Button>
            )}
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("close")}
            </Button>
          </>
        }
      >
        <Typography variant="body1">{t(data.apiKeyDescription)}</Typography>
        {!credentials && (
          <UserVerificationFormInput
            onChange={(value) => {
              verificationRef.current = value;
            }}
            invalidSecret={invalidSecret}
            onInvalidSecretChange={setInvalidSecret}
            onPasteSubmit={() => void submit()}
          />
        )}
        {credentials && (
          <>
            <Callout type="warning">{t(data.apiKeyWarning)}</Callout>
            <Callout type="info" title={t("oauth2ClientCredentials")} icon="bwi-key">
              <p className="tw-mb-1">
                <strong>client_id:</strong>
                <br />
                <code>{credentials.clientId}</code>
              </p>
              <p className="tw-mb-1">
                <strong>client_secret:</strong>
                <br />
                <code>{credentials.clientSecret}</code>
              </p>
              <p className="tw-mb-1">
                <strong>scope:</strong>
                <br />
                <code>{data.scope}</code>
              </p>
              <p className="tw-mb-0">
                <strong>grant_type:</strong>
                <br />
                <code>{data.grantType}</code>
              </p>
            </Callout>
          </>
        )}
      </Dialog>
    </BitForm>
  );
}

type KdfFields = {
  kdf: KdfType;
  iterations: number | null;
  memory: number | null;
  parallelism: number | null;
};

const ALL_KDF_OPTIONS = [
  { label: "PBKDF2 SHA-256", value: KdfType.PBKDF2_SHA256 },
  { label: "Argon2id", value: KdfType.Argon2id },
];

function defaultKdfConfig(kdfType: KdfType): KdfConfig {
  if (kdfType === KdfType.PBKDF2_SHA256) return PBKDF2KdfConfig.createDefault();
  if (kdfType === KdfType.Argon2id) return Argon2KdfConfig.createDefault();
  throw new Error("Unknown KDF type.");
}

function valuesFromKdf(config: KdfConfig): KdfFields {
  return config instanceof Argon2KdfConfig
    ? {
        kdf: KdfType.Argon2id,
        iterations: config.iterations,
        memory: config.memory,
        parallelism: config.parallelism,
      }
    : {
        kdf: KdfType.PBKDF2_SHA256,
        iterations: config.iterations,
        memory: null,
        parallelism: null,
      };
}

/** React port of `ChangeKdfConfirmationComponent`. */
export function ChangeKdfConfirmationDialog() {
  const { t } = useI18n();
  const { kdfConfig } = useDialogData<{ kdfConfig: KdfConfig }>();
  const ref = useDialogRef();
  const accounts = useService(AccountService);
  const sdk = useService(SdkService);
  const toast = useService(ToastService);
  const form = useBitForm<{ masterPassword: string }>({
    mode: "all",
    defaultValues: { masterPassword: "" },
  });
  const masterPassword = useBitField({
    control: form.control,
    name: "masterPassword",
    validators: [Validators.required],
  });

  const submit = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    kdfConfig.validateKdfConfigForSetting();
    await withPasswordManagerSdk(userId, sdk, async (client) => {
      await client
        .user_crypto_management()
        .change_kdf(form.getValues("masterPassword"), kdfConfig.toSdkConfig());
    });
    toast.showToast({ variant: "success", message: t("encKeySettingsChanged") });
    await ref.close();
  };

  return (
    <BitForm form={form} onSubmit={submit} autoComplete="off">
      <Dialog
        title={t("updateYourEncryptionSettings")}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton>
              {t("updateSettings")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <FormField
          disableMargin
          label={t("masterPass")}
          hint={t("confirmIdentity")}
          control={masterPassword.control}
          suffix={<PasswordInputToggle type="button" />}
        >
          <Input
            type="password"
            autoFocus
            value={masterPassword.field.value}
            onChange={masterPassword.field.onChange}
            onBlur={masterPassword.field.onBlur}
          />
        </FormField>
      </Dialog>
    </BitForm>
  );
}

/** React port of `ChangeKdfComponent`. */
export function ChangeKdf() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const kdfConfigService = useService(KdfConfigService);
  const sdk = useService(SdkService);
  const dialogs = useService(DialogService);
  const client = useObservable(sdk.client$, null);
  const form = useBitForm<KdfFields>({
    mode: "all",
    defaultValues: valuesFromKdf(PBKDF2KdfConfig.createDefault()),
  });
  const { reset } = form;
  const kdfType = form.watch("kdf");
  const isArgon2 = kdfType === KdfType.Argon2id;
  const kdf = useBitField({
    control: form.control,
    name: "kdf",
    validators: [Validators.required],
  });
  const iterations = useBitField({
    control: form.control,
    name: "iterations",
    validators: [
      Validators.required,
      Validators.min(isArgon2 ? Argon2KdfConfig.ITERATIONS.min : PBKDF2KdfConfig.ITERATIONS.min),
      Validators.max(isArgon2 ? Argon2KdfConfig.ITERATIONS.max : PBKDF2KdfConfig.ITERATIONS.max),
    ],
  });
  const memory = useBitField({
    control: form.control,
    name: "memory",
    validators: isArgon2
      ? [
          Validators.required,
          Validators.min(Argon2KdfConfig.MEMORY.min),
          Validators.max(Argon2KdfConfig.MEMORY.max),
        ]
      : [],
  });
  const parallelism = useBitField({
    control: form.control,
    name: "parallelism",
    validators: isArgon2
      ? [
          Validators.required,
          Validators.min(Argon2KdfConfig.PARALLELISM.min),
          Validators.max(Argon2KdfConfig.PARALLELISM.max),
        ]
      : [],
  });

  useEffect(() => {
    let current = true;
    void firstValueFrom(getUserId(accounts.activeAccount$))
      .then((userId) => kdfConfigService.getKdfConfig(userId))
      .then((loaded) => {
        if (!current) return;
        reset(valuesFromKdf(loaded));
      });
    return () => {
      current = false;
    };
  }, [accounts, kdfConfigService, reset]);

  const options = client
    ? ALL_KDF_OPTIONS.filter((option) =>
        client.crypto_cipher_suite().is_kdf_compliant(defaultKdfConfig(option.value).toSdkConfig()),
      )
    : [];

  const selectKdf = (value: KdfType | null | undefined) => {
    if (value == null) return;
    const next = defaultKdfConfig(value);
    const values = valuesFromKdf(next);
    kdf.field.onChange(value);
    form.resetField("iterations", { defaultValue: values.iterations });
    form.resetField("memory", { defaultValue: values.memory });
    form.resetField("parallelism", { defaultValue: values.parallelism });
  };
  const numericChange =
    (onChange: (value: number | null) => void) => (event: ChangeEvent<HTMLInputElement>) =>
      onChange(event.currentTarget.value === "" ? null : event.currentTarget.valueAsNumber);

  const openConfirmation = async () => {
    form.markAllAsTouched();
    if (!(await form.trigger())) return;
    const values = form.getValues();
    const next = isArgon2
      ? new Argon2KdfConfig(values.iterations!, values.memory!, values.parallelism!)
      : new PBKDF2KdfConfig(values.iterations!);
    dialogs.open(ChangeKdfConfirmationDialog, { data: { kdfConfig: next } });
  };

  const algorithmPopover = (
    <Popover title={t("encryptionKeySettingsAlgorithmPopoverTitle")}>
      <ul className="tw-mt-2 tw-mb-0 tw-ps-4">
        <li className="tw-mb-2">{t("encryptionKeySettingsAlgorithmPopoverPBKDF2")}</li>
        {options.some((option) => option.value === KdfType.Argon2id) && (
          <li>{t("encryptionKeySettingsAlgorithmPopoverArgon2Id")}</li>
        )}
      </ul>
      <div className="tw-mt-4 tw-mb-1">
        <Link
          href="https://bitwarden.com/help/kdf-algorithms/"
          target="_blank"
          rel="noreferrer"
          title={t("learnMoreAboutEncryptionAlgorithms")}
          aria-label={t("learnMoreAboutEncryptionAlgorithms")}
          endIcon="bwi-external-link"
        >
          {t("learnMore")}
        </Link>
      </div>
    </Popover>
  );

  return (
    <section>
      <Typography as="h2" variant="h2">
        {t("encKeySettings")}
      </Typography>
      <Typography as="p" variant="body1" className="tw-mt-4">
        {t("encryptionKeySettingsHowShouldWeEncryptYourData")}
      </Typography>
      <Typography as="p" variant="body1">
        {t("encryptionKeySettingsIncreaseImproveSecurity")}
      </Typography>
      <BitForm form={form} onSubmit={openConfirmation} autoComplete="off">
        <div className="tw-grid tw-grid-cols-12 tw-gap-x-4">
          <div className="tw-col-span-6">
            <FormField
              label={
                <>
                  {t("algorithm")}{" "}
                  <PopoverTrigger popover={algorithmPopover}>
                    <IconButton
                      type="button"
                      icon="bwi-question-circle"
                      label={t("encryptionKeySettingsAlgorithmPopoverTitle")}
                      size="xsmall"
                    />
                  </PopoverTrigger>
                </>
              }
              control={kdf.control}
            >
              <Select
                items={options}
                value={kdf.field.value}
                onChange={selectKdf}
                onBlur={kdf.field.onBlur}
              />
            </FormField>
          </div>
          <div className="tw-col-span-6">
            <FormField
              label={t(isArgon2 ? "kdfMemory" : "kdfIterations")}
              control={isArgon2 ? memory.control : iterations.control}
              hint={!isArgon2 ? t("kdfIterationRecommends") : undefined}
            >
              <Input
                type="number"
                min={isArgon2 ? Argon2KdfConfig.MEMORY.min : PBKDF2KdfConfig.ITERATIONS.min}
                max={isArgon2 ? Argon2KdfConfig.MEMORY.max : PBKDF2KdfConfig.ITERATIONS.max}
                value={(isArgon2 ? memory.field.value : iterations.field.value) ?? ""}
                onChange={numericChange(
                  isArgon2 ? memory.field.onChange : iterations.field.onChange,
                )}
                onBlur={isArgon2 ? memory.field.onBlur : iterations.field.onBlur}
              />
            </FormField>
          </div>
          {isArgon2 && (
            <>
              <div className="tw-col-span-6">
                <FormField label={t("kdfIterations")} control={iterations.control}>
                  <Input
                    type="number"
                    min={Argon2KdfConfig.ITERATIONS.min}
                    max={Argon2KdfConfig.ITERATIONS.max}
                    value={iterations.field.value ?? ""}
                    onChange={numericChange(iterations.field.onChange)}
                    onBlur={iterations.field.onBlur}
                  />
                </FormField>
              </div>
              <div className="tw-col-span-6">
                <FormField label={t("kdfParallelism")} control={parallelism.control}>
                  <Input
                    type="number"
                    min={Argon2KdfConfig.PARALLELISM.min}
                    max={Argon2KdfConfig.PARALLELISM.max}
                    value={parallelism.field.value ?? ""}
                    onChange={numericChange(parallelism.field.onChange)}
                    onBlur={parallelism.field.onBlur}
                  />
                </FormField>
              </div>
            </>
          )}
        </div>
        <Button type="submit" buttonType="primary" formButton className="tw-mt-2">
          {t("updateEncryptionSettings")}
        </Button>
      </BitForm>
    </section>
  );
}

type UserPrimaryEncryptionType = "masterPassword" | "keyConnector" | "TDE";

function setDialogDisableClose(
  ref: { disableClose: boolean; setDisableClose?: (value: boolean) => void },
  value: boolean,
) {
  if (ref.setDisableClose) ref.setDisableClose(value);
  else ref.disableClose = value;
}

/** React port of `KeyRotationDialogComponent`. */
export function KeyRotationDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const accounts = useService(AccountService);
  const decryption = useService(UserDecryptionOptionsServiceAbstraction);
  const keyConnector = useService(KeyConnectorService);
  const deviceTrust = useService(DeviceTrustServiceAbstraction);
  const rotation = useService(KeyRotationDialogService);
  const dialogs = useService(DialogService);
  const platform = useService(PlatformUtilsService);
  const validation = useService(ValidationService);
  const log = useService(LogService);
  const type$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          forkJoin([
            firstValueFrom(decryption.hasMasterPasswordById$(userId)),
            keyConnector.getUsesKeyConnector(userId),
            keyConnector.getManagingOrganization(userId),
            firstValueFrom(deviceTrust.supportsDeviceTrustByUserId$(userId)),
          ]),
        ),
        map(
          ([hasPassword, usesKeyConnector, organization, usesTde]):
            UserPrimaryEncryptionType | undefined =>
            hasPassword
              ? "masterPassword"
              : usesKeyConnector && organization != null
                ? "keyConnector"
                : usesTde
                  ? "TDE"
                  : undefined,
        ),
      ),
    [accounts, decryption, deviceTrust, keyConnector],
  );
  const encryptionType = useObservable(type$, undefined);
  const form = useBitForm<{ masterPassword: string }>({
    mode: "onSubmit",
    defaultValues: { masterPassword: "" },
  });
  const password = useBitField({
    control: form.control,
    name: "masterPassword",
    validators: [Validators.required],
  });

  const submit = async () => {
    if (encryptionType == null) return;
    if (encryptionType === "masterPassword") {
      form.markAllAsTouched();
      if (!(await form.trigger()) || !form.getValues("masterPassword")) return;
    }
    const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
    setDialogDisableClose(ref, true);
    try {
      if (await rotation.hasLegacyCipherAttachments(userId)) {
        await ref.close();
        const learnMore = await dialogs.openSimpleDialog({
          title: { key: "warning" },
          content: { key: "oldAttachmentsNeedFixDesc" },
          acceptButtonText: { key: "learnMore" },
          cancelButtonText: { key: "close" },
          type: "warning",
        });
        if (learnMore)
          platform.launchUri("https://bitwarden.com/help/attachments/#fixing-old-attachments");
        return;
      }
      const close =
        encryptionType === "masterPassword"
          ? await rotation.rotateKeys(form.getValues("masterPassword"), userId)
          : encryptionType === "keyConnector"
            ? await rotation.rotateKeysForKeyConnector(userId)
            : await rotation.rotateKeysForTDE(userId);
      if (close) await ref.close();
    } catch (error) {
      log.error(error);
      validation.showError(error);
    } finally {
      setDialogDisableClose(ref, false);
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("rotateAccountEncryptionKey")}
        loading={encryptionType == null}
        footer={
          <>
            <Button type="submit" buttonType="primary" formButton disabled={encryptionType == null}>
              {t("rotateKey")}
            </Button>
            <Button type="button" formButton onClick={(): void => void ref.close()}>
              {t("cancel")}
            </Button>
          </>
        }
      >
        <Typography variant="body1">{t("rotateAccountEncryptionDialogDescription")}</Typography>
        <Callout type="info">{t("rotateAccountEncryptionCallout")}</Callout>
        {encryptionType === "masterPassword" && (
          <FormField
            className="tw-mt-2"
            label={t("masterPass")}
            control={password.control}
            suffix={<PasswordInputToggle type="button" />}
          >
            <Input
              type="password"
              name="masterPassword"
              className="tw-font-mono"
              value={password.field.value}
              onChange={password.field.onChange}
              onBlur={password.field.onBlur}
            />
          </FormField>
        )}
      </Dialog>
    </BitForm>
  );
}

function KeyRotationSection() {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  return (
    <section>
      <Typography as="h2" variant="h2">
        {t("rotateAccountEncryptionKey")}
      </Typography>
      <Typography variant="body1">{t("rotateAccountEncryptionKeyDescription")}</Typography>
      <Button type="button" buttonType="primary" onClick={() => dialogs.open(KeyRotationDialog)}>
        {t("rotateKey")}
      </Button>
    </section>
  );
}

/** React route for `#/settings/security/security-keys`. */
export function SecurityKeysPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const api = useService(ApiService);
  const decryption = useService(UserDecryptionOptionsServiceAbstraction);
  const keyConnector = useService(KeyConnectorService);
  const deviceTrust = useService(DeviceTrustServiceAbstraction);
  const userKeyRotation = useService(UserKeyRotationService);
  const dialogs = useService(DialogService);
  const activeUserId$ = useMemo(() => accounts.activeAccount$.pipe(getUserId), [accounts]);
  const showChangeKdf$ = useMemo(
    () => activeUserId$.pipe(switchMap((id) => decryption.hasMasterPasswordById$(id))),
    [activeUserId$, decryption],
  );
  const showKeyRotation$ = useMemo(
    () =>
      activeUserId$.pipe(
        switchMap((id) =>
          combineLatest([
            decryption.hasMasterPasswordById$(id),
            from(keyConnector.getUsesKeyConnector(id)),
            from(keyConnector.getManagingOrganization(id)),
            deviceTrust.supportsDeviceTrustByUserId$(id),
            userKeyRotation.shouldUseSdkKeyRotation$(id),
          ]),
        ),
        map(
          ([hasPassword, usesConnector, organization, hasTde, useSdk]) =>
            (hasPassword || (usesConnector && organization != null) || hasTde) && useSdk,
        ),
      ),
    [activeUserId$, decryption, deviceTrust, keyConnector, userKeyRotation],
  );
  const showChangeKdf = useObservable(showChangeKdf$, false);
  const showKeyRotation = useObservable(showKeyRotation$, false);

  const openApiKey = async (rotation: boolean) => {
    const entityId = await firstValueFrom(
      accounts.activeAccount$.pipe(map((account) => account?.id)),
    );
    if (!entityId) throw new Error("Active account not found");
    dialogs.open(ApiKeyDialog, {
      data: {
        keyType: "user",
        isRotation: rotation,
        entityId,
        postKey: rotation ? api.postUserRotateApiKey.bind(api) : api.postUserApiKey.bind(api),
        scope: "api",
        grantType: "client_credentials",
        apiKeyTitle: "apiKey",
        apiKeyWarning: "userApiKeyWarning",
        apiKeyDescription: rotation ? "apiKeyRotateDesc" : "userApiKeyDesc",
      },
    });
  };

  return (
    <div className="tw-grid tw-gap-16 tw-mt-6">
      {showChangeKdf && <ChangeKdf />}
      {showKeyRotation && <KeyRotationSection />}
      <section>
        <Typography as="h2" variant="h2">
          {t("apiKey")}
        </Typography>
        <Typography variant="body1">{t("userApiKeyDesc")}</Typography>
        <div className="tw-flex tw-gap-2">
          <Button type="button" onClick={(): void => void openApiKey(false)}>
            {t("viewApiKey")}
          </Button>
          <Button type="button" onClick={(): void => void openApiKey(true)}>
            {t("rotateApiKey")}
          </Button>
        </div>
      </section>
    </div>
  );
}
