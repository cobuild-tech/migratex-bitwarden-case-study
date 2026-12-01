import { ChangeEvent, FormEvent, ReactNode, useState, useSyncExternalStore } from "react";

import { OrganizationId } from "@bitwarden/common/types/guid";
import {
  Button,
  Callout,
  ControlState,
  Dialog,
  DialogRef,
  DialogService,
  FormControlGroup,
  FormField,
  Hint,
  IconButton,
  Input,
  Link,
  PasswordInputToggle,
  RadioButton,
  Select,
  SelectOption,
  Spinner,
  Typography,
  useControlState,
  useDialogData,
  useDialogRef,
  Validators,
} from "@bitwarden/react-components";
import { useI18n, useService } from "@bitwarden/react-core";

import type { KeeperImportMethod } from "../../components/keeper/import-keeper.component";
import { KEEPER_REGION_OPTIONS } from "../../components/keeper/keeper-region-options";
import { KeeperSsoTabMonitor } from "../../components/keeper/services/keeper-sso-tab-monitor";
import {
  Cancel,
  ClientOptions,
  DeviceApprovalChannel,
  DnaMethod,
  DuoMethod,
  KeeperRegion,
  PromptForPasswordOptions,
  ProvideApprovalCodeOptions,
  ProvideTwoFactorCodeOptions,
  Resend,
  TryAnother,
  TwoFactorMethod,
  Ui,
  Vault,
} from "../../importers/keeper/access";
import {
  KeeperDirectImporter,
  KeeperDirectImportResult,
} from "../../importers/keeper/keeper-direct-importer";

export { keeperValidationErrorI18nKey } from "../../components/keeper/keeper-validation-error";
export {
  keeperImportGate,
  shouldSubmitAfterDialog,
} from "../../components/keeper/keeper-import-gate";

/** Mirrors `KeeperAuthStage` from `KeeperDirectImportUIService`. */
export type KeeperAuthStage =
  | { kind: "idle" }
  | { kind: "selectApproval"; methods: DeviceApprovalChannel[] }
  | {
      kind: "approvalCode";
      method: DeviceApprovalChannel;
      variant: "email" | "push" | "admin";
      previousCodeRejected: boolean;
    }
  | { kind: "selectTwoFactor"; methods: TwoFactorMethod[] }
  | {
      kind: "twoFactorCode";
      method: TwoFactorMethod;
      needsInput: boolean;
      hidden: boolean;
      canResend: boolean;
      previousCodeRejected: boolean;
    }
  | { kind: "selectDuo"; methods: DuoMethod[]; phoneNumber: string }
  | { kind: "duoPush"; method: DuoMethod }
  | { kind: "selectDna"; methods: DnaMethod[] }
  | { kind: "dnaPush" }
  | { kind: "ssoToken" }
  | { kind: "password"; previousPasswordRejected: boolean }
  | { kind: "error"; message: string };

type PendingResolver = (value: unknown) => void;

/**
 * React-side equivalent of `KeeperDirectImportUIService`: the `Ui` the Keeper client drives. It
 * holds the current auth stage in a store the React auth dialog subscribes to, and opens that
 * dialog through the React `DialogService` on the first non-idle stage.
 */
export class KeeperAuthController implements Ui {
  private stage: KeeperAuthStage = { kind: "idle" };
  private email = "";
  private readonly listeners = new Set<() => void>();
  private dialogRef: DialogRef | undefined;
  private pendingResolver: PendingResolver | undefined;

  constructor(
    private readonly dialogs: DialogService,
    private readonly ssoTabMonitor: KeeperSsoTabMonitor,
    private readonly autoCaptureSsoToken: boolean,
  ) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  getStage = () => this.stage;
  getEmail = () => this.email;

  setEmail(email: string): void {
    this.email = email;
    this.emit();
  }

  private emit() {
    this.listeners.forEach((listener) => listener());
  }

  private setStage(next: KeeperAuthStage): void {
    this.stage = next;
    this.emit();
    if (next.kind !== "idle" && this.dialogRef === undefined) {
      this.dialogRef = this.dialogs.open<unknown, KeeperAuthController>(KeeperAuthDialog, {
        data: this,
        disableClose: true,
      });
    }
  }

  submit(value: unknown): void {
    this.resolvePending(value);
  }
  cancel(): void {
    this.resolvePending(Cancel);
  }
  resend(): void {
    this.resolvePending(Resend);
  }
  tryAnother(): void {
    this.resolvePending(TryAnother);
  }
  dismissError(): void {
    this.resolvePending(undefined);
  }

  reset(): void {
    this.stage = { kind: "idle" };
    this.email = "";
    this.emit();
    void this.dialogRef?.close();
    this.dialogRef = undefined;
  }

  private waitForUser<T>(): Promise<T> {
    return new Promise<T>((resolve) => {
      this.pendingResolver = resolve as PendingResolver;
    });
  }

  private resolvePending(value: unknown): void {
    const resolver = this.pendingResolver;
    this.pendingResolver = undefined;
    resolver?.(value);
  }

  async selectApprovalMethod(
    methods: DeviceApprovalChannel[],
  ): Promise<DeviceApprovalChannel | typeof Cancel> {
    if (methods.length === 0) return Cancel;
    if (methods.length === 1) return methods[0];
    this.setStage({ kind: "selectApproval", methods });
    return this.waitForUser();
  }

  async provideApprovalCode(
    method: DeviceApprovalChannel,
    options?: ProvideApprovalCodeOptions,
  ): Promise<string | typeof Cancel | typeof Resend | typeof TryAnother> {
    const variant: "email" | "push" | "admin" =
      method === DeviceApprovalChannel.Email
        ? "email"
        : method === DeviceApprovalChannel.AdminApproval
          ? "admin"
          : "push";
    this.setStage({
      kind: "approvalCode",
      method,
      variant,
      previousCodeRejected: options?.previousCodeRejected ?? false,
    });
    return this.waitForUser();
  }

  async selectTwoFactorMethod(
    methods: TwoFactorMethod[],
  ): Promise<TwoFactorMethod | typeof Cancel> {
    if (methods.length === 0) return Cancel;
    if (methods.length === 1) return methods[0];
    this.setStage({ kind: "selectTwoFactor", methods });
    return this.waitForUser();
  }

  async provideTwoFactorCode(
    method: TwoFactorMethod,
    options?: ProvideTwoFactorCodeOptions,
  ): Promise<string | typeof Cancel | typeof Resend | typeof TryAnother> {
    const needsInput =
      method === TwoFactorMethod.Totp ||
      method === TwoFactorMethod.Sms ||
      method === TwoFactorMethod.Duo ||
      method === TwoFactorMethod.Backup ||
      method === TwoFactorMethod.Rsa ||
      method === TwoFactorMethod.KeeperDna;
    this.setStage({
      kind: "twoFactorCode",
      method,
      needsInput,
      hidden: options?.hidden ?? false,
      canResend: options?.canResend ?? false,
      previousCodeRejected: options?.previousCodeRejected ?? false,
    });
    return this.waitForUser();
  }

  async selectDuoMethod(
    methods: DuoMethod[],
    phoneNumber: string,
  ): Promise<DuoMethod | typeof Cancel> {
    if (methods.length === 0) return Cancel;
    if (methods.length === 1) return methods[0];
    this.setStage({ kind: "selectDuo", methods, phoneNumber });
    return this.waitForUser();
  }

  async waitForDuoPush(method: DuoMethod): Promise<typeof Cancel | typeof TryAnother | void> {
    this.setStage({ kind: "duoPush", method });
    const result = await this.waitForUser<unknown>();
    if (result === Cancel || result === TryAnother) return result;
  }

  async selectDnaMethod(methods: DnaMethod[]): Promise<DnaMethod | typeof Cancel> {
    if (methods.length === 0) return Cancel;
    if (methods.length === 1) return methods[0];
    this.setStage({ kind: "selectDna", methods });
    return this.waitForUser();
  }

  async waitForDnaPush(): Promise<typeof Cancel | typeof TryAnother | void> {
    this.setStage({ kind: "dnaPush" });
    const result = await this.waitForUser<unknown>();
    if (result === Cancel || result === TryAnother) return result;
  }

  async ssoLogin(url: string): Promise<string | typeof Cancel> {
    if (this.autoCaptureSsoToken) {
      try {
        return await this.ssoTabMonitor.launchAndWaitForToken(url);
      } finally {
        this.ssoTabMonitor.cancel();
      }
    }
    this.setStage({ kind: "ssoToken" });
    void this.ssoTabMonitor.launchAndWaitForToken(url).catch((): void => undefined);
    try {
      return await this.waitForUser<string | typeof Cancel>();
    } finally {
      this.ssoTabMonitor.cancel();
    }
  }

  async promptForPassword(options?: PromptForPasswordOptions): Promise<string | typeof Cancel> {
    this.setStage({
      kind: "password",
      previousPasswordRejected: options?.previousPasswordRejected ?? false,
    });
    return this.waitForUser();
  }

  async showError(message: string): Promise<void> {
    this.setStage({ kind: "error", message });
    await this.waitForUser<unknown>();
  }

  // `KeeperDirectImportService.handleImport`, with this controller as the `Ui`.
  private inFlight: Promise<KeeperDirectImportResult> | undefined;

  handleImport(
    email: string,
    region: KeeperRegion,
    organizationId: OrganizationId | undefined,
  ): Promise<KeeperDirectImportResult> {
    if (this.inFlight !== undefined) return this.inFlight;
    this.setEmail(email);
    const options: ClientOptions = { ui: this, region };
    this.inFlight = (async () => {
      try {
        const vault = await Vault.open(email, options);
        const importer = new KeeperDirectImporter();
        if (organizationId !== undefined) importer.organizationId = organizationId;
        return importer.convertVaultToImportResult(vault);
      } finally {
        this.inFlight = undefined;
        this.reset();
      }
    })();
    return this.inFlight;
  }
}

// ---------------------------------------------------------------------------------------------
// Auth dialog (`KeeperAuthDialogComponent` + `keeper-auth-stage-view` + `keeper-stage-shell`)
// ---------------------------------------------------------------------------------------------

function StageShell({
  title,
  email,
  primaryLabel,
  onPrimary,
  secondaryLabel,
  onSecondary,
  onClose,
  loading = false,
  children,
}: {
  title: string;
  email?: string;
  primaryLabel?: string;
  onPrimary?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  onClose: () => void;
  loading?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  return (
    <Dialog
      disableAnimations
      title={title}
      subtitle={email ?? ""}
      headerEnd={
        <IconButton
          type="button"
          icon="bwi-close"
          buttonType="primaryGhost"
          size="default"
          label={t("close")}
          onClick={onClose}
        />
      }
      footer={
        <>
          {primaryLabel && (
            <Button buttonType="primary" type="button" loading={loading} onClick={onPrimary}>
              {primaryLabel}
            </Button>
          )}
          {secondaryLabel && (
            <Button buttonType="secondary" type="button" onClick={onSecondary}>
              {secondaryLabel}
            </Button>
          )}
        </>
      }
    >
      {children}
    </Dialog>
  );
}

const approvalLabel = (method: DeviceApprovalChannel) =>
  method === DeviceApprovalChannel.KeeperPush
    ? "keeperPush"
    : method === DeviceApprovalChannel.TwoFactor
      ? "twoFactorMethod"
      : method === DeviceApprovalChannel.AdminApproval
        ? "adminApproval"
        : "email";

const TWO_FACTOR_LABELS: Partial<Record<TwoFactorMethod, string>> = {
  [TwoFactorMethod.Totp]: "authenticatorAppTotp",
  [TwoFactorMethod.Sms]: "textMessageSms",
  [TwoFactorMethod.Duo]: "duoSecurity",
  [TwoFactorMethod.Rsa]: "rsaSecurId",
  [TwoFactorMethod.Backup]: "backupCodes",
  [TwoFactorMethod.U2f]: "securityKeyU2f",
  [TwoFactorMethod.WebAuthn]: "securityKeyWebAuthn",
  [TwoFactorMethod.KeeperPush]: "keeperPush",
  [TwoFactorMethod.KeeperDna]: "keeperDna",
};
const twoFactorLabel = (method: TwoFactorMethod) => TWO_FACTOR_LABELS[method] ?? "unknownMethod";

const DUO_LABELS: Partial<Record<DuoMethod, string>> = {
  [DuoMethod.Push]: "duoPush",
  [DuoMethod.Sms]: "textMessageSms",
  [DuoMethod.Voice]: "phoneCall",
  [DuoMethod.Passcode]: "passcode",
};
const duoLabel = (method: DuoMethod) => DUO_LABELS[method] ?? "unknownMethod";

const dnaLabel = (method: DnaMethod) =>
  method === DnaMethod.Push
    ? "pushNotification"
    : method === DnaMethod.Code
      ? "enterCodeManually"
      : "unknownMethod";

type TwoFactorCodeStage = Extract<KeeperAuthStage, { kind: "twoFactorCode" }>;
const twoFactorCodeTitle = (stage: TwoFactorCodeStage) =>
  stage.hidden
    ? "deviceApprovalNeeded"
    : !stage.needsInput
      ? "keeperMFARequired"
      : "verificationCode";
const twoFactorCodePrompt = (stage: TwoFactorCodeStage) => {
  if (stage.hidden) return "twoFactorCodePrompt";
  switch (stage.method) {
    case TwoFactorMethod.Totp:
      return "totpCodePrompt";
    case TwoFactorMethod.Sms:
      return "smsCodePrompt";
    case TwoFactorMethod.KeeperDna:
      return "keeperDnaCodePrompt";
    default:
      return "twoFactorCodePrompt";
  }
};

function MethodRadios<T>({
  methods,
  value,
  onChange,
  label,
  className,
}: {
  methods: T[];
  value: T | null;
  onChange: (value: T) => void;
  label: (method: T) => string;
  className?: string;
}) {
  const { t } = useI18n();
  return (
    <FormControlGroup
      as="bit-radio-group"
      block
      className={className}
      value={value}
      onChange={(next) => onChange(next as T)}
    >
      {methods.map((method) => (
        <RadioButton key={String(method)} value={method} label={t(label(method))} />
      ))}
    </FormControlGroup>
  );
}

/** React port of `KeeperAuthDialogComponent`; data is the `KeeperAuthController`. */
export function KeeperAuthDialog() {
  const controller = useDialogData<KeeperAuthController>();
  const stage = useSyncExternalStore(controller.subscribe, controller.getStage);
  const email = useSyncExternalStore(controller.subscribe, controller.getEmail);
  return <KeeperAuthStageView stage={stage} email={email} controller={controller} />;
}

function KeeperAuthStageView({
  stage,
  email,
  controller,
}: {
  stage: KeeperAuthStage;
  email: string;
  controller: KeeperAuthController;
}) {
  const { t } = useI18n();
  const dialogs = useService(DialogService);
  useDialogRef();

  const [code, setCode] = useState("");
  const [codeRejected, setCodeRejected] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordRejected, setPasswordRejected] = useState(false);
  const [ssoToken, setSsoToken] = useState("");
  const [method, setMethod] = useState<unknown>(null);
  const [passwordSubmitting, setPasswordSubmitting] = useState(false);

  const [codeTouchAll, setCodeTouchAll] = useState(0);
  const [passwordTouchAll, setPasswordTouchAll] = useState(0);
  const codeControl = useControlState({
    value: code,
    // Angular's `setErrors` replaces every error, so a rejection hides `required` on the cleared field.
    validators: codeRejected
      ? [() => ({ keeperCodeRejected: { message: t("invalidVerificationCode") } })]
      : [Validators.required],
    touchAllVersion: codeTouchAll,
  });
  const passwordControl = useControlState({
    value: password,
    validators: passwordRejected
      ? [() => ({ keeperPasswordRejected: { message: t("invalidMasterPassword") } })]
      : [Validators.required],
    touchAllVersion: passwordTouchAll,
  });
  const ssoControl = useControlState({ value: ssoToken, validators: [Validators.required] });

  // The stage-view `effect`: reset per-stage controls and mark rejections.
  const [previousStage, setPreviousStage] = useState<KeeperAuthStage | undefined>();
  if (previousStage !== stage) {
    setPreviousStage(stage);
    setPasswordSubmitting(false);
    if (
      (stage.kind === "selectApproval" ||
        stage.kind === "selectTwoFactor" ||
        stage.kind === "selectDuo" ||
        stage.kind === "selectDna") &&
      stage.methods.length > 0
    ) {
      setMethod(stage.methods[0]);
    }
    const codeStageRejected =
      (stage.kind === "approvalCode" && stage.previousCodeRejected) ||
      (stage.kind === "twoFactorCode" && stage.needsInput && stage.previousCodeRejected);
    if (codeStageRejected) {
      setCodeRejected(true);
      setCodeTouchAll((value) => value + 1);
    } else if (
      stage.kind === "approvalCode" ||
      (stage.kind === "twoFactorCode" && stage.needsInput)
    ) {
      setCode("");
      setCodeRejected(false);
    }
    if (stage.kind === "password" && stage.previousPasswordRejected) {
      setPasswordRejected(true);
      setPasswordTouchAll((value) => value + 1);
    } else if (stage.kind === "password") {
      setPassword("");
      setPasswordRejected(false);
    }
  }

  const cancel = () => controller.cancel();
  const tryAnother = () => controller.tryAnother();
  const resend = () => controller.resend();
  const confirmMethod = () => {
    if (method == null) return;
    controller.submit(method);
  };
  const submitCode = () => {
    const value = code.trim();
    if (!value) return;
    setCode("");
    setCodeRejected(false);
    controller.submit(value);
  };
  const submitPassword = () => {
    if (!password) return;
    const value = password;
    setPassword("");
    setPasswordRejected(false);
    setPasswordSubmitting(true);
    controller.submit(value);
  };
  const submitSsoToken = () => {
    const value = ssoToken.trim();
    if (!value) return;
    setSsoToken("");
    controller.submit(value);
  };
  const cancelAdminApproval = async () => {
    const confirmed = await dialogs.openSimpleDialog({
      title: { key: "approvalRequestWillBeCanceled" },
      content: { key: "pendingApprovalCancelConfirmation" },
      acceptButtonText: { key: "cancelRequest" },
      cancelButtonText: { key: "back" },
      type: "danger",
    });
    if (confirmed) controller.cancel();
  };
  const onForm = (handler: () => void) => (event: FormEvent) => {
    event.preventDefault();
    handler();
  };

  const codeField = () => (
    <form onSubmit={onForm(submitCode)}>
      <FormField disableMargin label={t("verificationCode")} control={codeControl.state}>
        <Input
          type="text"
          value={code}
          onChange={(event: ChangeEvent<HTMLInputElement>) => {
            setCode(event.currentTarget.value);
            setCodeRejected(false);
          }}
        />
      </FormField>
    </form>
  );
  const resendLink = (
    <Link
      as="button"
      type="button"
      linkType="primary"
      className="tw-mt-2 tw-text-xs"
      onClick={resend}
    >
      {t("resendCode")}
    </Link>
  );
  const spinnerBlock = (heading: string | null, text: string) => (
    <div className="tw-flex tw-flex-col tw-items-center">
      <Spinner className="tw-mb-4" />
      {heading && (
        <Typography as="h3" variant="h3">
          {heading}
        </Typography>
      )}
      <Typography as="p" variant="body1" className="tw-text-center">
        {text}
      </Typography>
    </div>
  );

  switch (stage.kind) {
    case "selectApproval":
      return (
        <StageShell
          title={t("deviceApprovalNeeded")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={confirmMethod}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <Typography as="p" variant="body1">
            {t("selectApprovalMethodDesc")}
          </Typography>
          <MethodRadios
            methods={stage.methods}
            value={method as DeviceApprovalChannel | null}
            onChange={setMethod}
            label={approvalLabel}
          />
        </StageShell>
      );
    case "approvalCode":
      if (stage.variant === "email") {
        return (
          <StageShell
            title={t("deviceApprovalNeeded")}
            email={email}
            primaryLabel={t("continue")}
            onPrimary={submitCode}
            secondaryLabel={t("tryAnotherMethod")}
            onSecondary={tryAnother}
            onClose={cancel}
          >
            <Typography as="p" variant="body1">
              {t("approvalEmailDesc")}
            </Typography>
            {codeField()}
            {resendLink}
          </StageShell>
        );
      }
      if (stage.variant === "admin") {
        return (
          <StageShell
            title={t("deviceApprovalNeeded")}
            email={email}
            primaryLabel={t("tryAnotherMethod")}
            onPrimary={tryAnother}
            secondaryLabel={t("cancel")}
            onSecondary={() => void cancelAdminApproval()}
            onClose={() => void cancelAdminApproval()}
          >
            {spinnerBlock(t("adminApprovalRequested"), t("adminDeviceApprovalPushDesc"))}
          </StageShell>
        );
      }
      return (
        <StageShell
          title={t("deviceApprovalNeeded")}
          email={email}
          primaryLabel={t("tryAnotherMethod")}
          onPrimary={tryAnother}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          {spinnerBlock(t("keeperPushSent"), t("otherDeviceApprovalPushDesc"))}
        </StageShell>
      );
    case "selectTwoFactor":
      return (
        <StageShell
          title={t("selectTwoFactorMethod")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={confirmMethod}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <MethodRadios
            methods={stage.methods}
            value={method as TwoFactorMethod | null}
            onChange={setMethod}
            label={twoFactorLabel}
          />
        </StageShell>
      );
    case "twoFactorCode":
      return (
        <StageShell
          title={t(twoFactorCodeTitle(stage))}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={stage.needsInput ? submitCode : () => controller.submit("")}
          secondaryLabel={t(stage.hidden ? "tryAnotherMethod" : "cancel")}
          onSecondary={stage.hidden ? tryAnother : cancel}
          onClose={cancel}
        >
          {stage.needsInput ? (
            <>
              <Typography as="p" variant="body1">
                {t(twoFactorCodePrompt(stage))}
              </Typography>
              {codeField()}
              {stage.canResend && resendLink}
            </>
          ) : (
            <Typography as="p" variant="body1">
              {t("mfaPushDesc")}
            </Typography>
          )}
        </StageShell>
      );
    case "selectDuo":
      return (
        <StageShell
          title={t("duoVerification")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={confirmMethod}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <Typography as="p" variant="body1">
            {stage.phoneNumber}
          </Typography>
          <MethodRadios
            className="tw-mt-4"
            methods={stage.methods}
            value={method as DuoMethod | null}
            onChange={setMethod}
            label={duoLabel}
          />
        </StageShell>
      );
    case "duoPush":
      return (
        <StageShell
          title={t("duoVerification")}
          email={email}
          primaryLabel={t("tryAnotherMethod")}
          onPrimary={tryAnother}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <Typography as="p" variant="body1">
            {t("duoPushWaiting")}
          </Typography>
        </StageShell>
      );
    case "selectDna":
      return (
        <StageShell
          title={t("keeperDnaVerification")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={confirmMethod}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <MethodRadios
            methods={stage.methods}
            value={method as DnaMethod | null}
            onChange={setMethod}
            label={dnaLabel}
          />
        </StageShell>
      );
    case "dnaPush":
      return (
        <StageShell
          title={t("keeperDnaVerification")}
          email={email}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          {spinnerBlock(null, t("keeperDnaPushWaiting"))}
        </StageShell>
      );
    case "ssoToken":
      return (
        <StageShell
          title={t("ssoAuthRequired")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={submitSsoToken}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
        >
          <Typography as="p" variant="body2">
            {t("keeperSsoDesc")}
          </Typography>
          <form onSubmit={onForm(submitSsoToken)}>
            <FormField disableMargin label={t("ssoToken")} control={ssoControl.state}>
              <Input
                type="text"
                value={ssoToken}
                onChange={(event: ChangeEvent<HTMLInputElement>) =>
                  setSsoToken(event.currentTarget.value)
                }
              />
            </FormField>
          </form>
        </StageShell>
      );
    case "password":
      return (
        <StageShell
          title={t("masterPassword")}
          email={email}
          primaryLabel={t("continue")}
          onPrimary={submitPassword}
          secondaryLabel={t("cancel")}
          onSecondary={cancel}
          onClose={cancel}
          loading={passwordSubmitting}
        >
          <Typography as="p" variant="body2">
            {t("keeperMasterPasswordPrompt")}
          </Typography>
          <form onSubmit={onForm(submitPassword)}>
            <FormField
              disableMargin
              label={t("masterPassword")}
              control={passwordControl.state}
              suffix={<PasswordInputToggle />}
            >
              <Input
                type="password"
                value={password}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  setPassword(event.currentTarget.value);
                  setPasswordRejected(false);
                }}
              />
            </FormField>
          </form>
        </StageShell>
      );
    case "error":
      return (
        <StageShell
          title={t("errorOccurred")}
          primaryLabel={t("ok")}
          onPrimary={() => controller.dismissError()}
          onClose={() => controller.dismissError()}
        >
          {/* Legacy quirk kept: the raw message is passed through i18n. */}
          <Callout type="danger">{t(stage.message)}</Callout>
        </StageShell>
      );
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Fields (`<import-keeper>`)
// ---------------------------------------------------------------------------------------------

export function KeeperFields({
  methods,
  method,
  onMethodChange,
  email,
  onEmailChange,
  emailControl,
  region,
  onRegionChange,
  importing,
}: {
  methods: KeeperImportMethod[];
  method: KeeperImportMethod;
  onMethodChange: (value: KeeperImportMethod) => void;
  email: string;
  onEmailChange: (value: string) => void;
  emailControl: ControlState;
  region: KeeperRegion;
  onRegionChange: (value: KeeperRegion) => void;
  importing: boolean;
}) {
  const { t } = useI18n();
  const labels: Record<KeeperImportMethod, string> = {
    direct: "directImporter",
    csv: "csv",
    json: "json",
  };
  return (
    <div>
      <FormField label={t("method")}>
        <Select
          value={method}
          onChange={(value) => onMethodChange((value as KeeperImportMethod) ?? method)}
        >
          {methods.map((value) => (
            <SelectOption key={value} value={value} label={t(labels[value])} />
          ))}
        </Select>
      </FormField>
      {method === "direct" && (
        <>
          <FormField
            label={t("keeperEmail")}
            control={emailControl}
            hint={<Hint>{t(importing ? "importingYourAccount" : "keeperEmailHint")}</Hint>}
          >
            <Input
              type="text"
              value={email}
              onChange={(event: ChangeEvent<HTMLInputElement>) => onEmailChange(event.target.value)}
            />
          </FormField>
          <FormField label={t("dataCenterLocation")}>
            <Select value={region} onChange={(value) => onRegionChange(value ?? KeeperRegion.Us)}>
              {KEEPER_REGION_OPTIONS.map((option) => (
                <SelectOption key={option.value} value={option.value} label={option.label} />
              ))}
            </Select>
          </FormField>
        </>
      )}
    </div>
  );
}
