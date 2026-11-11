import { ReactNode, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { firstValueFrom, from, lastValueFrom, map, switchMap } from "rxjs";

import { AccountDeletionService } from "@bitwarden/angular/auth/account-deletion/account-deletion.service";
import { LogoutService, UserDecryptionOptionsServiceAbstraction } from "@bitwarden/auth/common";
import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountApiService } from "@bitwarden/common/auth/abstractions/account-api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { AvatarService } from "@bitwarden/common/auth/abstractions/avatar.service";
import { TokenService } from "@bitwarden/common/auth/abstractions/token.service";
import { UserVerificationService } from "@bitwarden/common/auth/abstractions/user-verification/user-verification.service.abstraction";
import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";
import { SetVerifyDevicesRequest } from "@bitwarden/common/auth/models/request/set-verify-devices.request";
import { UpdateProfileRequest } from "@bitwarden/common/auth/models/request/update-profile.request";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { ChangeEmailService } from "@bitwarden/common/auth/services/change-email/change-email.service";
import { TwoFactorService } from "@bitwarden/common/auth/two-factor";
import { Verification } from "@bitwarden/common/auth/types/verification";
import { assertNonNullish } from "@bitwarden/common/auth/utils";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { ProfileResponse } from "@bitwarden/common/models/response/profile.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { UserId } from "@bitwarden/common/types/guid";
import { UserPublicKey } from "@bitwarden/common/types/key";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { KeyService } from "@bitwarden/key-management";
import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import {
  Avatar,
  AvatarDefaultColors,
  AvatarSize,
  Banner,
  BitForm,
  Breadcrumb,
  Breadcrumbs,
  Button,
  Callout,
  Container,
  defaultAvatarColors,
  Dialog,
  DialogService,
  FormField,
  Icon,
  Input,
  Link,
  PasswordInputToggle,
  ToastService,
  Typography,
  ValidatorFn,
  Validators,
  cx,
  useBitField,
  useBitForm,
  useDialogData,
  useDialogRef,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { PurgeVaultComponent } from "../../app/vault/settings/purge-vault.component";
import { UserVerificationFormInput } from "../auth/user-verification-form-input";
import { WebHeader } from "../web-header";

/** `UserNamePipe` */
export function userName(user?: { name?: string | null; email?: string | null }): string | null {
  if (user == null) return null;
  if (user.name == null && user.email == null) return null;
  return user.name == null || user.name.trim() === "" ? (user.email ?? null) : user.name;
}

/** React port of `dynamic-avatar`. */
export function DynamicAvatar({
  id,
  text,
  title,
  size = "base",
}: {
  id?: string;
  text?: string;
  title?: string;
  size?: AvatarSize;
}) {
  const avatar = useService(AvatarService);
  const color = useObservable<string | null>(avatar.avatarColor$, null);
  return (
    <span title={title}>
      <Avatar text={text} size={size} color={color ?? undefined} id={id} title={title} />
    </span>
  );
}

/** React port of `app-account-fingerprint`. */
export function AccountFingerprint({
  fingerprintMaterial,
  publicKeyBuffer,
  fingerprintLabel,
}: {
  fingerprintMaterial: string;
  publicKeyBuffer: Uint8Array;
  fingerprintLabel: string;
}) {
  const { t } = useI18n();
  const legacyCompatKeyService = useService(LegacyCompatKeyService);
  const [fingerprint, setFingerprint] = useState<string | undefined>(undefined);

  // `ngOnInit` runs once; later input changes are not re-read.
  useEffect(() => {
    let current = true;
    void legacyCompatKeyService
      .getFingerprint(fingerprintMaterial, publicKeyBuffer)
      .then((words) => {
        if (current) setFingerprint(words.join("-"));
      });
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [legacyCompatKeyService]);

  return (
    <>
      <hr />
      {fingerprint && (
        <p>
          {fingerprintLabel}:{" "}
          <a
            href="https://bitwarden.com/help/fingerprint-phrase/"
            target="_blank"
            rel="noreferrer"
            title={t("learnMoreAboutYourAccountFingerprintPhrase")}
            aria-label={t("learnMoreAboutYourAccountFingerprintPhrase")}
          >
            <Icon name="bwi-question-circle" />
          </a>
          <br />
          <code className="tw-text-code">{fingerprint}</code>
        </p>
      )}
    </>
  );
}

/** React port of `app-danger-zone`. */
export function DangerZone({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <Typography as="h1" variant="h1" className="tw-mt-16 tw-pb-2.5 !tw-text-danger">
        {t("dangerZone")}
      </Typography>
      <div className="tw-rounded tw-border tw-border-solid tw-border-danger-600 tw-p-5">
        <div className="tw-grid tw-auto-rows-fr @2xl:tw-grid-cols-2 @3xl:tw-flex tw-gap-2 @2xl:tw-gap-4 @3xl:tw-gap-2">
          {children}
        </div>
      </div>
    </>
  );
}

/** React port of `selectable-avatar`. */
export function SelectableAvatar({
  id,
  text,
  title,
  color,
  selected = false,
  onSelect,
}: {
  id?: string;
  text?: string;
  title?: string;
  color: string;
  selected?: boolean;
  onSelect: (color: string) => void;
}) {
  const classes = [
    "tw-rounded-full tw-inline-block",
    "tw-cursor-pointer",
    "tw-outline",
    "tw-outline-solid",
    "tw-outline-offset-1",
    ...(selected
      ? ["tw-outline-[3px]", "tw-outline-primary-600"]
      : [
          "tw-outline-0",
          "hover:tw-outline-1",
          "hover:tw-outline-primary-300",
          "focus:tw-outline-2",
          "focus:tw-outline-primary-600",
        ]),
  ];
  return (
    <span
      title={title}
      tabIndex={0}
      className={classes.join(" ")}
      onClick={() => onSelect(color)}
      onKeyUp={(e) => {
        if (e.key === "Enter") onSelect(color);
      }}
    >
      <Avatar text={text} size="2xl" color={color} id={id} title={title} />
    </span>
  );
}

type NamedAvatarColor = { name: string; color: string; selected?: boolean };

/**
 * The state of `ChangeAvatarDialogComponent`, as a plain class so the toggle and custom-picker
 * ordering matches Angular step for step. `onChange` asks React to re-render.
 */
export class AvatarSelectionModel {
  palette: NamedAvatarColor[];
  customColorSelected = false;
  currentSelection: string | null = null;
  customColor: string | null = null;
  customTextColor = "#000000";
  private debounce?: ReturnType<typeof setTimeout>;

  constructor(
    t: (key: string) => string,
    private readonly onChange: () => void,
  ) {
    this.palette = AvatarDefaultColors.map((color) => ({
      color: defaultAvatarColors[color],
      name: t(color === "brand" ? "blue" : color),
    }));
  }

  /** `customColor$.next` with the `debounceTime(200)` subscription. */
  nextCustomColor(color: string | null) {
    this.customColor = color;
    this.onChange();
    clearTimeout(this.debounce);
    this.debounce = setTimeout(() => {
      if (color == null) return;
      this.customTextColor = Utils.pickTextColorBasedOnBgColor(color);
      this.customColorSelected = true;
      this.currentSelection = color;
      this.onChange();
    }, 200);
  }

  setSelection(input: string | null) {
    this.palette.filter((x) => x.selected).forEach((c) => (c.selected = false));
    this.onChange();
    if (input == null) return;
    const color = input.toLowerCase();
    this.customColorSelected = false;
    // Allow for toggle
    if (this.currentSelection === color) {
      this.currentSelection = null;
    } else {
      const index = this.palette.findIndex((c) => c.color === color);
      if (index !== -1) {
        this.palette[index].selected = true;
        this.currentSelection = color;
      } else {
        this.nextCustomColor(color);
      }
    }
    this.onChange();
  }

  /** `showCustomPicker`, minus the click on the hidden color input. */
  showCustomPicker() {
    this.customColorSelected = true;
    this.onChange();
    this.setSelection(this.customColor);
  }

  destroy() {
    clearTimeout(this.debounce);
  }
}

/** React port of `ChangeAvatarDialogComponent`. */
export function ChangeAvatarDialog() {
  const { t } = useI18n();
  const { profile } = useDialogData<{ profile: ProfileResponse }>();
  const ref = useDialogRef();
  const avatar = useService(AvatarService);
  const toast = useService(ToastService);
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const pickerRef = useRef<HTMLInputElement>(null);
  const [model] = useState(() => new AvatarSelectionModel(t, rerender));

  useEffect(() => {
    let current = true;
    void firstValueFrom(avatar.avatarColor$).then((color) => {
      if (current) model.setSelection(color);
    });
    return () => {
      current = false;
      model.destroy();
    };
  }, [avatar, model]);

  const showCustomPicker = () => {
    pickerRef.current?.click();
    model.showCustomPicker();
  };

  const submit = async () => {
    const selection = model.currentSelection;
    const isValidHex = Utils.validateHexColor(selection as string);
    const isValidSelection = selection == null || isValidHex;
    if (isValidSelection) {
      await avatar.setAvatarColor(selection as string);
      await ref.close();
      toast.showToast({ variant: "success", title: null as never, message: t("avatarUpdated") });
    } else {
      toast.showToast({ variant: "error", title: null as never, message: t("errorOccurred") });
    }
  };

  const text = userName(profile) ?? "";

  return (
    <Dialog
      size="large"
      title={t("customizeAvatar")}
      footer={
        <>
          <Button type="submit" buttonType="primary" action={submit}>
            {t("save")}
          </Button>
          <Button type="button" buttonType="secondary" onClick={(): void => void ref.close()}>
            {t("close")}
          </Button>
        </>
      }
    >
      <p className="tw-text-lg">{t("pickAnAvatarColor")}</p>
      <div className="tw-flex tw-flex-wrap tw-justify-center tw-gap-8">
        {model.palette.map((c) => (
          <SelectableAvatar
            key={c.color}
            selected={!!c.selected}
            title={c.name}
            text={text}
            color={c.color}
            onSelect={() => model.setSelection(c.color)}
          />
        ))}
        <span>
          <span
            tabIndex={0}
            onKeyUp={(e) => {
              if (e.key === "Enter") showCustomPicker();
            }}
            onClick={showCustomPicker}
            title={t("customColor")}
            className={cx(
              model.customColorSelected &&
                "!tw-outline-[3px] tw-outline-primary-600 hover:tw-outline-[3px] hover:tw-outline-primary-600",
              "tw-relative tw-flex tw-size-16 tw-cursor-pointer tw-place-content-center tw-rounded-full tw-border tw-border-solid tw-border-secondary-600 tw-outline tw-outline-0 tw-outline-offset-1 hover:tw-outline-1 hover:tw-outline-primary-300 focus:tw-outline-2 focus:tw-outline-primary-600",
            )}
            style={{ backgroundColor: model.customColor ?? undefined }}
          >
            <Icon
              name="bwi-pencil"
              style={{ color: model.customTextColor }}
              className="!tw-text-muted tw-m-auto tw-text-3xl"
            />
            <input
              tabIndex={-1}
              className="tw-absolute tw-bottom-0 tw-right-0 tw-size-px tw-border-none tw-bg-transparent tw-opacity-0"
              ref={pickerRef}
              type="color"
              value={model.customColor ?? "#000000"}
              onChange={(e) => model.nextCustomColor(e.currentTarget.value)}
            />
          </span>
        </span>
      </div>
    </Dialog>
  );
}

/** React port of `DeauthorizeSessionsComponent`. */
export function DeauthorizeSessionsDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const api = useService(ApiService);
  const userVerification = useService(UserVerificationService);
  const logout = useService(LogoutService);
  const accounts = useService(AccountService);
  const log = useService(LogService);
  const toast = useService(ToastService);
  const form = useBitForm<{ verification?: Verification }>({ mode: "all" });
  const verificationRef = useRef<Verification | undefined>(undefined);
  const [invalidSecret, setInvalidSecret] = useState(false);

  const submit = async () => {
    try {
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      const request = await userVerification.buildRequest(verificationRef.current!);
      await api.postSecurityStamp(request);
      toast.showToast({
        variant: "success",
        title: t("sessionsDeauthorized"),
        message: t("logBackIn"),
      });
      await logout.logout(userId, "deauthorizedSessions");
    } catch (e) {
      log.error(e);
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("deauthorizeSessions")}
        footer={
          <>
            <Button formButton type="submit" buttonType="danger">
              {t("deauthorizeSessions")}
            </Button>
            <Button
              formButton
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close()}
            >
              {t("close")}
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t("deauthorizeSessionsDesc")}
        </Typography>
        <Callout type="warning">{t("deauthorizeSessionsWarning")}</Callout>
        <UserVerificationFormInput
          onChange={(v) => (verificationRef.current = v)}
          invalidSecret={invalidSecret}
          onInvalidSecretChange={setInvalidSecret}
        />
      </Dialog>
    </BitForm>
  );
}

/** React port of `SetAccountVerifyDevicesDialogComponent`. */
export function SetAccountVerifyDevicesDialog() {
  const { t } = useI18n();
  const ref = useDialogRef();
  const accounts = useService(AccountService);
  const accountApi = useService(AccountApiService);
  const userVerification = useService(UserVerificationService);
  const toast = useService(ToastService);
  const twoFactor = useService(TwoFactorService);
  // The default for new device verification is true.
  const verifyNewDeviceLogin = useObservable(accounts.accountVerifyNewDeviceLogin$, true);
  const [has2faConfigured, setHas2faConfigured] = useState(false);
  const [invalidSecret, setInvalidSecret] = useState(false);
  const form = useBitForm<{ verification?: Verification }>({ mode: "all" });
  const verificationRef = useRef<Verification | undefined>(undefined);

  useEffect(() => {
    let current = true;
    void twoFactor.getEnabledTwoFactorProviders().then((providers) => {
      if (current) setHas2faConfigured(providers.data.length > 0);
    });
    return () => {
      current = false;
    };
  }, [twoFactor]);

  const submit = async () => {
    try {
      const activeAccount = await firstValueFrom(accounts.activeAccount$);
      const request: SetVerifyDevicesRequest = await userVerification.buildRequest(
        verificationRef.current!,
        SetVerifyDevicesRequest,
      );
      // Set verify devices to the opposite of what it currently is.
      request.verifyDevices = !verifyNewDeviceLogin;
      await accountApi.setVerifyDevices(request);
      await accounts.setAccountVerifyNewDeviceLogin(activeAccount!.id, request.verifyDevices);
      await ref.close();
      toast.showToast({
        variant: "success",
        title: "",
        message: t("accountNewDeviceLoginProtectionSaved"),
      });
    } catch (e) {
      if (e instanceof ErrorResponse && e.statusCode === 400) {
        setInvalidSecret(true);
      }
      throw e;
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      <Dialog
        title={t("newDeviceLoginProtection")}
        footer={
          <>
            {verifyNewDeviceLogin ? (
              <Button formButton type="submit" buttonType="danger">
                {t("disable")}
              </Button>
            ) : (
              <Button formButton type="submit" buttonType="primary">
                {t("enable")}
              </Button>
            )}
            <Button
              formButton
              type="button"
              buttonType="secondary"
              onClick={(): void => void ref.close()}
            >
              {t("close")}
            </Button>
          </>
        }
      >
        <Typography as="p" variant="body1">
          {t(
            verifyNewDeviceLogin
              ? "turnOffNewDeviceLoginProtectionModalDesc"
              : "turnOnNewDeviceLoginProtectionModalDesc",
          )}
        </Typography>
        {verifyNewDeviceLogin && !has2faConfigured && (
          <Callout type="warning">{t("turnOffNewDeviceLoginProtectionWarning")}</Callout>
        )}
        <UserVerificationFormInput
          onChange={(v) => (verificationRef.current = v)}
          invalidSecret={invalidSecret}
          onInvalidSecretChange={setInvalidSecret}
        />
      </Dialog>
    </BitForm>
  );
}

/** React port of `app-verify-email`, for the vault banners (u30). */
export function VerifyEmail({
  onVerified,
  onDismiss,
}: {
  onVerified?: (verified: boolean) => void;
  onDismiss?: () => void;
}) {
  const { t } = useI18n();
  const api = useService(ApiService);
  const tokens = useService(TokenService);
  const toast = useService(ToastService);

  const send = async () => {
    await api.refreshIdentityToken();
    if (await tokens.getEmailVerified()) {
      onVerified?.(true);
      toast.showToast({ variant: "success", title: null as never, message: t("emailVerified") });
      return;
    }
    await api.postAccountVerifyEmail();
    toast.showToast({
      variant: "success",
      title: null as never,
      message: t("checkInboxForVerification"),
    });
  };

  return (
    <Banner variant="warning" onDismiss={() => onDismiss?.()}>
      {t("verifyEmailDesc")}{" "}
      <Link as="button" id="sendBtn" linkType="secondary" type="button" onClick={() => void send()}>
        {t("sendEmail")}
      </Link>
    </Banner>
  );
}

type ChangeEmailForm = {
  masterPassword: string | null;
  newEmail: string | null;
  emailOwnershipVerification: string | null;
};

/** React port of `app-change-email`. */
export function ChangeEmail() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const twoFactor = useService(TwoFactorService);
  const logout = useService(LogoutService);
  const toast = useService(ToastService);
  const changeEmail = useService(ChangeEmailService);
  const config = useService(ConfigService);

  const [userVerificationSuccessful, setUserVerificationSuccessful] = useState(false);
  const [showTwoFactorEmailWarning, setShowTwoFactorEmailWarning] = useState(false);
  const [userId, setUserId] = useState<UserId | undefined>(undefined);
  const selfService$ = useMemo(
    () => from(config.getFeatureFlag(FeatureFlag.PM30806_SelfServiceChangeEmailCommand)),
    [config],
  );
  const selfServiceChangeEmailEnabled = useObservable(selfService$, false);

  useEffect(() => {
    let current = true;
    void (async () => {
      const id = await firstValueFrom(getUserId(accounts.activeAccount$));
      if (!current) return;
      setUserId(id);
      const providers = await twoFactor.getEnabledTwoFactorProviders();
      if (!current) return;
      setShowTwoFactorEmailWarning(
        providers.data.some((p) => p.type === TwoFactorProviderType.Email && p.enabled),
      );
    })();
    return () => {
      current = false;
    };
  }, [accounts, twoFactor]);

  const form = useBitForm<ChangeEmailForm>({
    mode: "all",
    defaultValues: { masterPassword: "", newEmail: "", emailOwnershipVerification: "" },
  });

  // Disabled Angular controls do not validate, so each step's validators apply only while it is
  // enabled. Values stay readable while disabled, as `FormGroup.value` does for a disabled group.
  const step1: ValidatorFn[] = userVerificationSuccessful ? [] : [Validators.required];
  const step1Email: ValidatorFn[] = userVerificationSuccessful
    ? []
    : [Validators.required, Validators.email];
  const step2: ValidatorFn[] = userVerificationSuccessful ? [Validators.required] : [];
  const masterPassword = useBitField({
    control: form.control,
    name: "masterPassword",
    validators: step1,
  });
  const newEmail = useBitField({ control: form.control, name: "newEmail", validators: step1Email });
  const token = useBitField({
    control: form.control,
    name: "emailOwnershipVerification",
    validators: step2,
  });

  const resetFormsToInitialState = () => {
    form.reset({ masterPassword: null, newEmail: null, emailOwnershipVerification: null });
    setUserVerificationSuccessful(false);
  };

  const submit = async () => {
    if (userId == null) {
      throw new Error("Can't find user");
    }
    form.markAllAsTouched();
    if (!(await form.trigger())) {
      return;
    }

    const values = form.getValues();
    const email = values.newEmail?.trim().toLowerCase();
    const password = values.masterPassword;
    const ctx = "Could not update email.";
    assertNonNullish(email, "email", ctx);
    assertNonNullish(password, "password", ctx);

    if (!userVerificationSuccessful) {
      await changeEmail.requestEmailToken(password, email, userId);
      setUserVerificationSuccessful(true);
    } else {
      const emailOtp = values.emailOwnershipVerification;
      if (emailOtp == null) {
        throw new Error("Missing token");
      }
      await changeEmail.confirmEmailChange(password, email, emailOtp, userId);
      resetFormsToInitialState();
      if (selfServiceChangeEmailEnabled) {
        await accounts.setAccountEmail(userId, email);
        toast.showToast({ variant: "success", title: t("emailChanged"), message: "" });
      } else {
        toast.showToast({
          variant: "success",
          title: t("emailChanged"),
          message: t("logBackIn"),
        });
        await logout.logout(userId, "emailChanged");
      }
    }
  };

  return (
    <BitForm form={form} onSubmit={submit}>
      {showTwoFactorEmailWarning && (
        <Callout type="warning">{t("changeEmailTwoFactorWarning")}</Callout>
      )}
      <div className="@3xl:tw-w-1/2 tw-pr-2">
        <FormField
          label={t("masterPass")}
          control={masterPassword.control}
          controlId="change-email_input_masterPassword"
          suffix={<PasswordInputToggle type="button" />}
        >
          <Input
            id="change-email_input_masterPassword"
            type="password"
            disabled={userVerificationSuccessful}
            {...masterPassword.field}
            value={masterPassword.field.value ?? ""}
          />
        </FormField>
        <FormField
          label={t("newEmail")}
          control={newEmail.control}
          controlId="change-email_input_newEmail"
        >
          <Input
            id="change-email_input_newEmail"
            type="email"
            inputMode="email"
            disabled={userVerificationSuccessful}
            {...newEmail.field}
            value={newEmail.field.value ?? ""}
          />
        </FormField>
      </div>

      {userVerificationSuccessful && (
        <>
          <hr />
          <p>{t("changeEmailDesc", form.getValues("newEmail"))}</p>
          {!selfServiceChangeEmailEnabled && (
            <Callout type="warning">{t("loggedOutWarning")}</Callout>
          )}
          <div className="tw-w-1/2 tw-pr-2">
            <FormField
              label={t("code")}
              control={token.control}
              controlId="change-email_input_token"
            >
              <Input
                id="change-email_input_token"
                type="text"
                {...token.field}
                value={token.field.value ?? ""}
              />
            </FormField>
          </div>
        </>
      )}

      <div className="tw-flex tw-gap-2">
        <Button type="submit" buttonType="primary" formButton>
          {t(userVerificationSuccessful ? "changeEmail" : "continue")}
        </Button>
        {userVerificationSuccessful && (
          <Button type="button" onClick={resetFormsToInitialState}>
            {t("cancel")}
          </Button>
        )}
      </div>
    </BitForm>
  );
}

/** React port of `app-profile`. */
export function Profile() {
  const { t } = useI18n();
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const toast = useService(ToastService);
  const organizations = useService(OrganizationService);
  const keys = useService(KeyService);
  const log = useService(LogService);

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<ProfileResponse | undefined>(undefined);
  const [fingerprintMaterial, setFingerprintMaterial] = useState<string | undefined>(undefined);
  const [userPublicKey, setUserPublicKey] = useState<UserPublicKey | undefined>(undefined);

  const form = useBitForm<{ name: string }>({ mode: "all", defaultValues: { name: "" } });
  const name = useBitField({ control: form.control, name: "name" });

  const email$ = useMemo(
    () => accounts.activeAccount$.pipe(map((account) => account?.email ?? "")),
    [accounts],
  );
  const email = useObservable<string | undefined>(email$, undefined);
  const managing$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) => organizations.organizations$(userId)),
        map((orgs) => orgs.find((o) => o.userIsClaimedByOrganization === true)),
      ),
    [accounts, organizations],
  );
  const managingOrganization = useObservable<Organization | undefined>(managing$, undefined);

  useEffect(() => {
    let current = true;
    void (async () => {
      const loaded = await api.getProfile();
      if (!current) return;
      setProfile(loaded);
      const userId = await firstValueFrom(getUserId(accounts.activeAccount$));
      if (!current) return;
      setFingerprintMaterial(userId);
      const publicKey = (await firstValueFrom(keys.userPublicKey$(userId))) as UserPublicKey;
      if (!current) return;
      if (publicKey == null) {
        log.error(
          "[ProfileComponent] No public key available for the user: " +
            userId +
            " fingerprint can't be displayed.",
        );
      } else {
        setUserPublicKey(publicKey);
      }
      form.setValue("name", loaded.name);
      setLoading(false);
    })();
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, accounts, keys, log]);

  const openChangeAvatar = async () => {
    if (profile == null) return;
    dialogs.open(ChangeAvatarDialog, { data: { profile } });
  };

  const submit = async () => {
    await api.putProfile(new UpdateProfileRequest(form.getValues("name")));
    toast.showToast({ variant: "success", message: t("accountUpdated") });
  };

  const avatarText = userName({ name: name.field.value, email }) ?? undefined;

  return (
    <>
      {loading && (
        <div>
          <Icon name="bwi-spinner" className="bwi-spin tw-text-muted" ariaLabel={t("loading")} />
        </div>
      )}
      {profile && !loading && (
        <BitForm form={form} onSubmit={submit}>
          <div className="tw-grid tw-grid-cols-12 tw-gap-6">
            <div className="tw-col-span-12 @3xl:tw-col-span-6">
              <FormField label={t("name")} control={name.control}>
                <Input {...name.field} value={name.field.value ?? ""} />
              </FormField>
              <FormField label={t("email")} readOnly>
                <Input value={email ?? ""} readOnly />
              </FormField>
            </div>
            <div className="tw-col-span-12 @3xl:tw-col-span-6 tw-row-start-1 @3xl:tw-row-start-auto">
              <div className="tw-mb-3 tw-flex tw-align-middle tw-items-center">
                <DynamicAvatar text={avatarText} id={profile.id} size="2xl" />
                <Button
                  startIcon="bwi-pencil-square"
                  className="tw-ml-3"
                  type="button"
                  buttonType="secondary"
                  formButton
                  action={openChangeAvatar}
                >
                  {t("customize")}
                </Button>
              </div>
              {managingOrganization && (
                <div>
                  {t("accountIsOwnedMessage", managingOrganization.name)}{" "}
                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href="https://bitwarden.com/help/claimed-accounts"
                  >
                    <Icon name="bwi-question-circle" />
                  </a>
                </div>
              )}
              {fingerprintMaterial && userPublicKey && (
                <AccountFingerprint
                  fingerprintMaterial={fingerprintMaterial}
                  publicKeyBuffer={userPublicKey}
                  fingerprintLabel={t("yourAccountsFingerprint")}
                />
              )}
            </div>
          </div>
          <Button formButton type="submit" buttonType="primary">
            {t("save")}
          </Button>
        </BitForm>
      )}
    </>
  );
}

/** React port of `AccountComponent` (`#/settings/account`). */
export function AccountPage() {
  const { t } = useI18n();
  const accounts = useService(AccountService);
  const dialogs = useService(DialogService);
  const angularDialogs = useService(AngularDialogService);
  const decryptionOptions = useService(UserDecryptionOptionsServiceAbstraction);
  const organizations = useService(OrganizationService);
  const accountDeletion = useService(AccountDeletionService);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);

  const userId$ = useMemo(() => getUserId(accounts.activeAccount$), [accounts]);
  const notClaimed$ = useMemo(
    () =>
      userId$.pipe(
        switchMap((userId) => organizations.organizations$(userId)),
        map((orgs) => !orgs.some((o) => o.userIsClaimedByOrganization === true)),
      ),
    [userId$, organizations],
  );
  const hasMasterPassword$ = useMemo(
    () => userId$.pipe(switchMap((userId) => decryptionOptions.hasMasterPasswordById$(userId))),
    [userId$, decryptionOptions],
  );
  // `| async` yields null until ngOnInit wires the observables.
  const showChangeEmail = useObservable<boolean | null>(hasMasterPassword$, null);
  const showPurgeAndDelete = useObservable<boolean | null>(notClaimed$, null);
  const verifyNewDeviceLogin = useObservable(accounts.accountVerifyNewDeviceLogin$, true);

  const deauthorizeSessions = async () => {
    const ref = dialogs.open(DeauthorizeSessionsDialog);
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };
  const purgeVault = async () => {
    const ref = PurgeVaultComponent.open(angularDialogs);
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };
  const deleteAccount = async () => {
    await accountDeletion.openDeleteAccountFlow();
  };
  const setNewDeviceLoginProtection = async () => {
    const ref = dialogs.open(SetAccountVerifyDevicesDialog);
    await lastValueFrom(ref.closed, { defaultValue: undefined });
  };

  const breadcrumbs = showBreadcrumbs ? (
    <Breadcrumbs>
      <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
        {t("settings")}
      </Breadcrumb>
      <Breadcrumb active>{t("myAccount")}</Breadcrumb>
    </Breadcrumbs>
  ) : undefined;

  return (
    <>
      <WebHeader title={t("myAccount")} breadcrumbs={breadcrumbs} />
      <Container>
        <Profile />
        {showChangeEmail && (
          <div className="tw-mt-16">
            <Typography as="h1" variant="h1">
              {t("changeEmail")}
            </Typography>
            <ChangeEmail />
          </div>
        )}
        <DangerZone>
          {verifyNewDeviceLogin ? (
            <Button type="button" buttonType="danger" action={setNewDeviceLoginProtection}>
              {t("turnOffNewDeviceLoginProtection")}
            </Button>
          ) : (
            <Button type="button" buttonType="secondary" action={setNewDeviceLoginProtection}>
              {t("turnOnNewDeviceLoginProtection")}
            </Button>
          )}
          <Button
            type="button"
            buttonType="danger"
            onClick={(): void => void deauthorizeSessions()}
          >
            {t("deauthorizeSessions")}
          </Button>
          {showPurgeAndDelete && (
            <Button type="button" buttonType="danger" action={purgeVault}>
              {t("purgeVault")}
            </Button>
          )}
          {showPurgeAndDelete && (
            <Button type="button" buttonType="danger" action={deleteAccount}>
              {t("deleteAccount")}
            </Button>
          )}
        </DangerZone>
      </Container>
    </>
  );
}
