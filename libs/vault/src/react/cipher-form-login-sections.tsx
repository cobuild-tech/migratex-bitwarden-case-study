import { formatDate } from "@angular/common";
import { ChangeEvent, KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { filter, lastValueFrom, map, NEVER, of } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { AutofillSettingsServiceAbstraction } from "@bitwarden/common/autofill/services/autofill-settings.service";
import { DomainSettingsService } from "@bitwarden/common/autofill/services/domain-settings.service";
import { AutotypeFeatureFlagState } from "@bitwarden/common/desktop-native/enums/autotype-feature-flag-state.enum";
import { autotypeFeatureFlagState$ } from "@bitwarden/common/desktop-native/services/autotype-feature-flags";
import { EventCollectionService, EventType } from "@bitwarden/common/dirt/event-logs";
import { ClientType, DeviceType } from "@bitwarden/common/enums";
import { UriMatchStrategySetting } from "@bitwarden/common/models/domain/domain-service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { Fido2CredentialView } from "@bitwarden/common/vault/models/view/fido2-credential.view";
import {
  Hint,
  announce,
  Button,
  Card,
  DialogService,
  FormField,
  IconButton,
  IconTile,
  Input,
  Link,
  Menu,
  MenuItem,
  MenuTrigger,
  PasswordInputToggle,
  Popover,
  PopoverTrigger,
  SectionHeader,
  Select,
  SimpleDialog,
  ToastService,
  Typography,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useObservable, useOptionalService, useService } from "@bitwarden/react-core";

import { CipherFormGenerationService } from "../cipher-form/abstractions/cipher-form-generation.service";
import { TotpCaptureService } from "../cipher-form/abstractions/totp-capture.service";
import { DESKTOP_APP_URI_PREFIX } from "../models/desktop-app-uri.constants";

import {
  AutofillOptionsValue,
  autofillOnPageLoadOptions,
  DeletePasskeyDialogResult,
  initialAutofillValue,
  initialLoginValue,
  isAdvancedMatch,
  ADVANCED_MATCH_WARNING,
  LoginDetailsValue,
  loginViewHiddenFields,
  moveUri,
  patchAutofillOptions,
  patchLoginDetails,
  shouldLogLoginReveal,
  UriField,
  uriLabel as computeUriLabel,
  uriMatchHints,
  uriMatchOptions,
} from "./cipher-form-login-data";
import { useCipherFormContainer } from "./cipher-form-store";

const SECTION_CLASS = "tw-mb-5 bit-compact:tw-mb-4";

// ---------------------------------------------------------------------------------------------
// Delete passkey dialog
// ---------------------------------------------------------------------------------------------

/** React port of `vault-delete-passkey-dialog`. */
export function DeletePasskeyDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<DeletePasskeyDialogResult>();
  return (
    <SimpleDialog
      icon={<IconTile icon="bwi-error" variant="danger" size="lg" />}
      title={t("deletePasskey")}
      content={t("deletePasskeyConfirmation")}
      footer={
        <>
          <Button
            id="delete-passkey-dialog_button_delete"
            type="button"
            buttonType="danger"
            onClick={() => {
              void ref.close(DeletePasskeyDialogResult.Delete);
            }}
          >
            {t("delete")}
          </Button>
          <Button
            id="delete-passkey-dialog_button_cancel"
            type="button"
            buttonType="secondary"
            onClick={() => {
              void ref.close(DeletePasskeyDialogResult.Cancel);
            }}
          >
            {t("cancel")}
          </Button>
        </>
      }
    />
  );
}

/** `DeletePasskeyDialogComponent.open(dialogService)`. */
export function openDeletePasskeyDialog(dialogService: Pick<DialogService, "open">) {
  return dialogService.open<DeletePasskeyDialogResult>(DeletePasskeyDialog);
}

// ---------------------------------------------------------------------------------------------
// Login details
// ---------------------------------------------------------------------------------------------

/** React port of `vault-login-details-section` (renders the autofill options after it). */
export function LoginDetailsSection() {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const { config, originalCipherView } = container;
  const i18n = useService(I18nService);
  const generation = useService(CipherFormGenerationService);
  const audit = useService(AuditService);
  const toast = useService(ToastService);
  const events = useService(EventCollectionService);
  const dialogs = useService(DialogService);
  const totpCapture = useOptionalService(TotpCaptureService);

  const [init] = useState(() => initialLoginValue(config, container.getInitialCipherView()));
  const [value, setValue] = useState<LoginDetailsValue>(init.value);
  const [fido2Credentials, setFido2Credentials] = useState<
    Fido2CredentialView[] | null | undefined
  >(init.fido2Credentials);
  const [newPasswordGenerated, setNewPasswordGenerated] = useState(false);

  // Angular's `patchValue` in `ngOnInit` emits, so the cipher is patched on init too.
  useEffect(() => {
    container.patchCipher((cipher) => patchLoginDetails(cipher, value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const viewHiddenFields = loginViewHiddenFields(originalCipherView);
  const formOff = config.mode === "partial-edit" || container.formDisabled;
  const usernameEnabled = !formOff;
  const passwordEnabled = !formOff && viewHiddenFields;
  const totpEnabled = passwordEnabled;
  const canCaptureTotp = !!totpCapture?.canCaptureTotp(window) && totpEnabled;
  const hasPasskey = fido2Credentials != null && fido2Credentials.length > 0;

  const set = (field: keyof LoginDetailsValue) => (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.currentTarget.value;
    setValue((v) => ({ ...v, [field]: next }));
  };

  const logVisibleEvent = async (visible: boolean, event: EventType) => {
    if (!shouldLogLoginReveal(visible, config)) {
      return;
    }
    await events.collect(
      event,
      config.originalCipher.id,
      false,
      config.originalCipher.organizationId,
    );
  };

  const captureTotp = async () => {
    if (!canCaptureTotp || !totpCapture) {
      return;
    }
    try {
      const totp = await totpCapture.captureTotpSecret();
      if (totp) {
        setValue((v) => ({ ...v, totp }));
        toast.showToast({
          variant: "success",
          title: null as unknown as string,
          message: t("totpCaptureSuccess"),
        });
      }
    } catch {
      toast.showToast({
        variant: "error",
        title: t("errorOccurred"),
        message: t("totpCaptureError"),
      });
    }
  };

  const removePasskey = async () => {
    const ref = openDeletePasskeyDialog(dialogs);
    const result = await lastValueFrom(ref.closed, { defaultValue: undefined });
    if (result !== DeletePasskeyDialogResult.Delete) {
      return;
    }
    setFido2Credentials(null);
    container.patchCipher((cipher) => {
      cipher.login.fido2Credentials = null as unknown as Fido2CredentialView[];
      return cipher;
    });
  };

  const generatePassword = async () => {
    const password = await generation.generatePassword();
    if (password) {
      setValue((v) => ({ ...v, password }));
      setNewPasswordGenerated(true);
    }
  };

  const generateUsername = async () => {
    const username = await generation.generateUsername(container.website as string);
    if (username) {
      setValue((v) => ({ ...v, username }));
    }
  };

  const checkPassword = async () => {
    const password = value.password;
    if (password == null || password === "") {
      return;
    }
    const matches = await audit.passwordLeaked(password);
    if (matches > 0) {
      toast.showToast({
        variant: "warning",
        title: null as unknown as string,
        message: t("passwordExposed", matches.toString()),
      });
    } else {
      toast.showToast({
        variant: "success",
        title: null as unknown as string,
        message: t("passwordSafe"),
      });
    }
  };

  // `<bit-hint>`: a JSX hint is not wrapped by `asHint`, so wrap it here.
  const passwordHint = passwordEnabled ? (
    <Hint>
      {newPasswordGenerated ? (
        t("securePasswordGenerated")
      ) : (
        <>
          <span className="tw-sr-only">
            {t("useGeneratorHelpTextPartOne")} {t("useGeneratorHelpTextPartTwo")}
          </span>
          <span aria-hidden="true">
            {t("useGeneratorHelpTextPartOne")} <i className="bwi bwi-generate" aria-hidden="true" />{" "}
            {t("useGeneratorHelpTextPartTwo")}
          </span>
        </>
      )}
    </Hint>
  ) : undefined;

  const passwordSuffix = [
    passwordEnabled && (value.password?.length ?? 0) > 0 ? (
      <IconButton
        key="check"
        type="button"
        icon="bwi-check-circle"
        data-testid="check-password-button"
        label={t("checkPassword")}
        action={checkPassword}
      />
    ) : null,
    viewHiddenFields ? (
      <PasswordInputToggle
        key="toggle"
        data-testid="toggle-password-visibility"
        onToggledChange={(v) =>
          void logVisibleEvent(v, EventType.Cipher_ClientToggledPasswordVisible)
        }
      />
    ) : null,
    passwordEnabled ? (
      <IconButton
        key="generate"
        type="button"
        icon="bwi-generate"
        data-testid="generate-password-button"
        label={t("generatePassword")}
        action={generatePassword}
      />
    ) : null,
  ].filter(Boolean);

  const totpSuffix = [
    viewHiddenFields ? (
      <PasswordInputToggle
        key="toggle"
        data-testid="toggle-totp-visibility"
        onToggledChange={(v) =>
          void logVisibleEvent(v, EventType.Cipher_ClientToggledTOTPSeedVisible)
        }
      />
    ) : null,
    canCaptureTotp ? (
      <IconButton
        key="capture"
        type="button"
        icon="bwi-camera"
        data-testid="capture-totp-button"
        label={t("totpCapture")}
        action={captureTotp}
      />
    ) : null,
  ].filter(Boolean);

  const creationDate = fido2Credentials?.[0]?.creationDate;
  const passkeyValue = `${t("dateCreated")} ${
    creationDate == null ? "" : formatDate(creationDate, "short", i18n.translationLocale)
  }`;

  return (
    <>
      <section className={SECTION_CLASS}>
        <SectionHeader>
          <Typography as="h2" variant="h6">
            {t("loginCredentials")}
          </Typography>
        </SectionHeader>
        <Card>
          <FormField
            controlId="loginUsername"
            label={t("username")}
            suffix={
              usernameEnabled ? (
                <IconButton
                  type="button"
                  icon="bwi-generate"
                  data-testid="generate-username-button"
                  label={t("generateUsername")}
                  action={generateUsername}
                />
              ) : undefined
            }
          >
            <Input
              value={value.username ?? ""}
              disabled={!usernameEnabled}
              onChange={set("username")}
            />
          </FormField>

          <FormField
            controlId="loginPassword"
            label={t("password")}
            hint={passwordHint}
            suffix={passwordSuffix.length ? passwordSuffix : undefined}
          >
            <Input
              type="password"
              className="tw-font-mono"
              value={value.password ?? ""}
              disabled={!passwordEnabled}
              onChange={set("password")}
            />
          </FormField>

          {hasPasskey && (
            <FormField
              controlId="loginPasskey"
              label={t("typePasskey")}
              readOnly
              suffix={
                usernameEnabled && viewHiddenFields ? (
                  <IconButton
                    type="button"
                    icon="bwi-minus-circle"
                    buttonType="dangerGhost"
                    data-testid="remove-passkey-button"
                    label={t("removePasskey")}
                    action={removePasskey}
                  />
                ) : undefined
              }
            >
              <Input readOnly value={passkeyValue} data-testid="passkey-field" />
            </FormField>
          )}

          <FormField
            controlId="loginTotp"
            disableMargin
            label={
              <>
                {t("authenticatorKey")}{" "}
                <PopoverTrigger
                  popover={
                    <Popover title={t("totpHelperTitle")}>
                      <p className="tw-mb-0">
                        {t(canCaptureTotp ? "totpHelperWithCapture" : "totpHelper")}
                      </p>
                    </Popover>
                  }
                >
                  <Link
                    as="button"
                    type="button"
                    startIcon="bwi-question-circle"
                    title={t("learnMoreAboutAuthenticators")}
                    aria-label={t("learnMoreAboutAuthenticators")}
                  />
                </PopoverTrigger>
              </>
            }
            suffix={totpSuffix.length ? totpSuffix : undefined}
          >
            <Input
              type="password"
              className="tw-font-mono"
              value={value.totp ?? ""}
              disabled={!totpEnabled}
              onChange={set("totp")}
            />
          </FormField>
        </Card>
      </section>
      <AutofillOptionsSection />
    </>
  );
}

// ---------------------------------------------------------------------------------------------
// Advanced URI option dialog
// ---------------------------------------------------------------------------------------------

export type AdvancedUriOptionDialogParams = {
  contentKey: string;
  onCancel: () => void;
  onContinue: () => void;
};

/** React port of `AdvancedUriOptionDialogComponent`. */
export function AdvancedUriOptionDialog() {
  const { t } = useI18n();
  const ref = useDialogRef<boolean>();
  const params = useDialogData<AdvancedUriOptionDialogParams>();
  const platform = useService(PlatformUtilsService);
  return (
    <SimpleDialog
      icon={
        <i
          className="bwi tw-text-3xl bwi-exclamation-triangle tw-text-warning"
          aria-hidden="true"
        />
      }
      title={t("warningCapitalized")}
      content={
        <div className="tw-mb-1">
          <p className="tw-mb-1 tw-hyphens-none">
            {t(params.contentKey)}
            <br />
            <Link
              as="button"
              type="button"
              linkType="primary"
              onClick={(event) => {
                event.preventDefault();
                platform.launchUri("https://bitwarden.com/help/uri-match-detection/");
              }}
            >
              {t("uriMatchWarningDialogLink")}
            </Link>
          </p>
        </div>
      }
      footer={
        <>
          <Button
            type="button"
            buttonType="primary"
            onClick={() => {
              params.onContinue?.();
              void ref.close(true);
            }}
          >
            {t("continue")}
          </Button>
          <Button
            type="button"
            buttonType="secondary"
            onClick={() => {
              params.onCancel?.();
              void ref.close(false);
            }}
          >
            {t("cancel")}
          </Button>
        </>
      }
    />
  );
}

export function openAdvancedUriOptionDialog(
  dialogService: Pick<DialogService, "open">,
  params: AdvancedUriOptionDialogParams,
) {
  return dialogService.open<boolean, AdvancedUriOptionDialogParams>(AdvancedUriOptionDialog, {
    data: params,
    disableClose: true,
  });
}

// ---------------------------------------------------------------------------------------------
// URI option
// ---------------------------------------------------------------------------------------------

export type UriOptionProps = {
  value: UriField;
  onChange: (value: UriField) => void;
  index: number;
  canReorder: boolean;
  canRemove: boolean;
  disabled?: boolean;
  defaultMatchDetection?: UriMatchStrategySetting | null;
  showAppLabel?: boolean;
  onRemove?: () => void;
  onReorderKeyDown?: (event: KeyboardEvent<HTMLButtonElement>) => void;
};

/** React port of `vault-autofill-uri-option`. */
export function UriOption({
  value,
  onChange,
  index,
  canReorder,
  canRemove,
  disabled = false,
  defaultMatchDetection = null,
  showAppLabel = false,
  onRemove,
  onReorderKeyDown,
}: UriOptionProps) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  const [showMatchDetection, setShowMatchDetection] = useState(false);
  const options = useMemo(
    () => uriMatchOptions(t, defaultMatchDetection),
    [t, defaultMatchDetection],
  );
  const label = computeUriLabel(t, value.uri, index, showAppLabel);
  const match = value.matchDetection ?? null;
  const hints = uriMatchHints(match);

  const changeMatch = (next: UriMatchStrategySetting | null | undefined) => {
    const previous = match;
    const current = next ?? null;
    onChange({ ...value, matchDetection: current });
    if (previous === current || !isAdvancedMatch(current)) {
      return;
    }
    openAdvancedUriOptionDialog(dialogs, {
      contentKey: ADVANCED_MATCH_WARNING[current as UriMatchStrategySetting] as string,
      onContinue: () => onChange({ ...value, matchDetection: current }),
      onCancel: () => onChange({ ...value, matchDetection: previous }),
    });
  };

  return (
    <div
      data-uri-option=""
      className="tw-flex tw-flex-col tw-p-3 -tw-mx-3 tw-gap-4 tw-bg-background tw-text-main tw-rounded-lg first:-tw-mt-3 last-of-type:tw-mb-0"
    >
      <div className={"tw-flex tw-flex-1" + (showMatchDetection ? " !tw-mb-1" : "")}>
        <FormField
          disableMargin
          className="tw-flex-1 !tw-pt-0"
          label={label}
          suffix={[
            <IconButton
              key="toggle"
              type="button"
              icon={showMatchDetection ? "bwi-cog-f" : "bwi-cog"}
              label={t(
                showMatchDetection
                  ? "hideMatchDetectionNoPlaceholder"
                  : "showMatchDetectionNoPlaceholder",
              )}
              data-testid="toggle-match-detection-button"
              onClick={() => setShowMatchDetection((s) => !s)}
            />,
            ...(canRemove
              ? [
                  <IconButton
                    key="remove"
                    type="button"
                    icon="bwi-minus-circle"
                    buttonType="dangerGhost"
                    label={t("deleteWebsite")}
                    data-testid="remove-uri-button"
                    onClick={() => onRemove?.()}
                  />,
                ]
              : []),
          ]}
        >
          <Input
            data-uri-input=""
            value={value.uri ?? ""}
            disabled={disabled}
            onChange={(event: ChangeEvent<HTMLInputElement>) =>
              onChange({ ...value, uri: event.currentTarget.value })
            }
          />
        </FormField>
        {canReorder && (
          <div className="tw-flex tw-items-center tw-ml-1.5 tw-self-end tw-min-h-10">
            <IconButton
              role="application"
              type="button"
              icon="bwi-drag-and-drop"
              className="!tw-py-0 !tw-px-1"
              label={t("reorderToggleButton", label)}
              data-testid="reorder-toggle-button"
              onKeyDown={(event) => onReorderKeyDown?.(event)}
            />
          </div>
        )}
      </div>
      {showMatchDetection && (
        <FormField
          className="!tw-mb-0"
          label={t("matchDetection")}
          hint={
            <Hint>
              {t(hints[0])}
              {hints.length > 1 && (
                <>
                  {" "}
                  <b>{t("warningCapitalized")}:</b> {t(hints[1])}
                </>
              )}
            </Hint>
          }
        >
          <Select
            data-testid="match-detection-select"
            items={options}
            value={match}
            disabled={disabled}
            onChange={changeMatch}
          />
        </FormField>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------
// Autofill options
// ---------------------------------------------------------------------------------------------

let nextUriRowKey = 0;
const uriRowKey = () => nextUriRowKey++;

/** React port of `vault-autofill-options`. */
export function AutofillOptionsSection() {
  const { t } = useI18n();
  const container = useCipherFormContainer();
  const { config } = container;
  const domainSettings = useService(DomainSettingsService);
  const autofillSettings = useService(AutofillSettingsServiceAbstraction);
  const platform = useService(PlatformUtilsService);
  const configService = useService(ConfigService);

  type UriRow = UriField & { reactKey: number };
  type KeyedAutofillOptionsValue = Omit<AutofillOptionsValue, "uris"> & { uris: UriRow[] };
  const [value, setValue] = useState<KeyedAutofillOptionsValue>(() => {
    const initial = initialAutofillValue(
      config,
      container.getInitialCipherView(),
      container.initializedWithCachedCipher(),
    );
    return {
      ...initial,
      uris: initial.uris.map((uri) => ({ ...uri, reactKey: uriRowKey() })),
    };
  });
  // `updateUriFields` (reorder) writes `match ?? null` and leaves autofill-on-page-load alone.
  const nullMatch = useRef(false);
  const focusNew = useRef(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const reorder = nullMatch.current;
    nullMatch.current = false;
    container.patchCipher((cipher) => patchAutofillOptions(cipher, value, reorder));
    if (focusNew.current) {
      focusNew.current = false;
      void announce(t("websiteAdded"), "polite").then(() => {
        const inputs = listRef.current?.querySelectorAll<HTMLInputElement>("[data-uri-input]");
        inputs?.[inputs.length - 1]?.focus();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const partialEdit = config.mode === "partial-edit";
  const disabled = partialEdit || container.formDisabled;

  const defaultMatch$ = useMemo(
    () =>
      domainSettings.resolvedDefaultUriMatchStrategy$.pipe(
        filter(() => platform.getClientType() == ClientType.Browser),
      ),
    [domainSettings, platform],
  );
  const defaultMatchDetection = useObservable<UriMatchStrategySetting | null>(defaultMatch$, null);
  const autofillOnPageLoadEnabled = useObservable(autofillSettings.autofillOnPageLoad$, false);
  const autofillDefault = useObservable<boolean | undefined>(
    autofillSettings.autofillOnPageLoadDefault$ ?? NEVER,
    undefined,
  );
  const options = useMemo(
    () => autofillOnPageLoadOptions(t, autofillDefault),
    [t, autofillDefault],
  );
  const showAddApp$ = useMemo(
    () =>
      platform.getDevice() === DeviceType.WindowsDesktop
        ? autotypeFeatureFlagState$(configService).pipe(
            map((state) => state === AutotypeFeatureFlagState.Ga),
          )
        : of(false),
    [platform, configService],
  );
  const showAddAppDropdown = useObservable(showAddApp$, false);

  const addUri = (field: UriField = { uri: null, matchDetection: null }, focus = false) => {
    focusNew.current = focus;
    setValue((v) => ({
      ...v,
      uris: [...v.uris, { ...field, reactKey: uriRowKey() }],
    }));
  };
  const removeUri = (index: number) =>
    setValue((v) => ({ ...v, uris: v.uris.filter((_, i) => i !== index) }));
  const updateUri = (index: number, field: UriField) =>
    setValue((v) => ({
      ...v,
      uris: v.uris.map((u, i) => (i === index ? { ...u, ...field } : u)),
    }));
  const reorder = (from: number, to: number) => {
    nullMatch.current = true;
    setValue((v) => ({ ...v, uris: moveUri(v.uris, from, to) }));
  };

  const count = value.uris.length;
  const onKeyDown = async (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const direction =
      event.key === "ArrowUp" && index !== 0
        ? "Up"
        : event.key === "ArrowDown" && index !== count - 1
          ? "Down"
          : null;
    if (!direction) {
      return;
    }
    const target = event.currentTarget;
    const currentIndex = index + (direction === "Up" ? -1 : 1);
    event.preventDefault();
    await announce(
      t(`reorderField${direction}`, t("websiteUri"), currentIndex + 1, count),
      "assertive",
    );
    reorder(index, currentIndex);
    requestAnimationFrame(() => target.focus());
  };

  const dragFrom = useRef<number | null>(null);
  const dragDisabled = count <= 1 || disabled;
  const addClass = autofillOnPageLoadEnabled ? "tw-mb-6" : undefined;

  return (
    <section className={SECTION_CLASS}>
      <SectionHeader>
        <Typography as="h2" variant="h6">
          {t("autofillOptions")}
        </Typography>
      </SectionHeader>
      <Card>
        <div ref={listRef}>
          {value.uris.map((uri, i) => (
            <div
              key={uri.reactKey}
              draggable={!dragDisabled}
              onDragStart={() => {
                dragFrom.current = i;
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => {
                if (dragFrom.current != null && dragFrom.current !== i) {
                  reorder(dragFrom.current, i);
                }
                dragFrom.current = null;
              }}
            >
              <UriOption
                value={uri}
                onChange={(next) => updateUri(i, next)}
                index={i}
                disabled={disabled}
                canReorder={count > 1 && !disabled}
                canRemove={count > 1 && !disabled}
                defaultMatchDetection={defaultMatchDetection}
                showAppLabel={showAddAppDropdown}
                onRemove={() => removeUri(i)}
                onReorderKeyDown={(event) => void onKeyDown(event, i)}
              />
            </div>
          ))}
        </div>
        {!disabled &&
          (showAddAppDropdown ? (
            <MenuTrigger
              menu={
                <Menu>
                  <MenuItem type="button" onClick={() => addUri(undefined, true)}>
                    {t("website")}
                  </MenuItem>
                  <MenuItem
                    type="button"
                    onClick={() =>
                      addUri({ uri: DESKTOP_APP_URI_PREFIX, matchDetection: null }, true)
                    }
                  >
                    {t("app")}
                  </MenuItem>
                </Menu>
              }
            >
              <Link
                as="button"
                type="button"
                linkType="primary"
                startIcon="bwi-plus"
                className={addClass}
              >
                {t("addWebsiteOrApp")}
              </Link>
            </MenuTrigger>
          ) : (
            <Link
              as="button"
              type="button"
              linkType="primary"
              startIcon="bwi-plus"
              className={addClass}
              onClick={() => addUri(undefined, true)}
            >
              {t("addWebsite")}
            </Link>
          ))}
        {autofillOnPageLoadEnabled && (
          <FormField disableMargin controlId="autofillOnPageLoad" label={t("autoFillOnPageLoad")}>
            <Select
              items={options}
              value={value.autofillOnPageLoad ?? null}
              disabled={disabled}
              onChange={(next) => setValue((v) => ({ ...v, autofillOnPageLoad: next ?? null }))}
            />
          </FormField>
        )}
      </Card>
    </section>
  );
}
