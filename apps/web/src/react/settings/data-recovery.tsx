import { MouseEvent, useMemo, useRef, useState } from "react";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { CipherEncryptionService } from "@bitwarden/common/vault/abstractions/cipher-encryption.service";
import { FolderApiServiceAbstraction } from "@bitwarden/common/vault/abstractions/folder/folder-api.service.abstraction";
import { KeyService, UserAsymmetricKeysRegenerationService } from "@bitwarden/key-management";

import { EncryptService } from "@bitwarden/legacy-crypto";
import { buildFlightRecorderCsvExport, LogService } from "@bitwarden/logging";
import { FlightRecorderService } from "@bitwarden/logging-angular/flight-recorder.service";
import {
  Breadcrumb,
  Breadcrumbs,
  Button,
  DialogService,
  Link,
  Typography,
} from "@bitwarden/react-components";
import { useI18n, useNavigate, useObservable, useService } from "@bitwarden/react-core";

import { LogRecorder } from "../../app/key-management/data-recovery/log-recorder";
import { AttachmentStep } from "../../app/key-management/data-recovery/steps/attachment-step";
import {
  CipherStep,
  FolderStep,
  PrivateKeyStep,
} from "../../app/key-management/data-recovery/steps";
import { SyncStep } from "../../app/key-management/data-recovery/steps/sync-step";
import { UserInfoStep } from "../../app/key-management/data-recovery/steps/user-info-step";
import {
  RecoveryStep,
  RecoveryWorkingData,
} from "../../app/key-management/data-recovery/steps/recovery-step";
import { WebHeader } from "../web-header";

export const StepStatus = Object.freeze({
  NotStarted: 0,
  InProgress: 1,
  Completed: 2,
  Failed: 3,
} as const);
export type StepStatus = (typeof StepStatus)[keyof typeof StepStatus];

type StepState = {
  title: string;
  status: StepStatus;
  message?: string;
  oldAttachmentCipherIds?: string[];
};

/** React port of `app-download-event-logs`. */
export function DownloadEventLogs() {
  const { t } = useI18n();
  const flightRecorder = useService(FlightRecorderService);
  const downloads = useService(FileDownloadService);
  const download = async () => {
    const events = await flightRecorder.read();
    downloads.download(buildFlightRecorderCsvExport(events));
  };
  return (
    <>
      <Typography as="p" variant="body1">
        {t("troubleshootingDiagnosticReport")}{" "}
        <Link
          href="https://bitwarden.com/contact/"
          target="_blank"
          rel="noopener noreferrer"
          endIcon="bwi-external-link"
        >
          {t("bitwardenSupport")}
        </Link>
      </Typography>
      {/* Angular binds `(click)`, not `[bitAction]`: no loading state. */}
      <Button
        type="button"
        buttonType="primary"
        onClick={() => {
          void download();
        }}
      >
        {t("download")}
      </Button>
    </>
  );
}

function stepTextClass(status: StepStatus): string {
  return [
    status === StepStatus.Failed && "tw-text-danger",
    status === StepStatus.Completed && "tw-text-success",
    status === StepStatus.InProgress && "tw-text-primary-600 tw-font-semibold",
    status === StepStatus.NotStarted && "tw-text-secondary-500",
  ]
    .filter(Boolean)
    .join(" ");
}

function StepIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case StepStatus.Failed:
      return <i className="bwi bwi-close tw-text-danger" aria-hidden="true"></i>;
    case StepStatus.Completed:
      return <i className="bwi bwi-check tw-text-success" aria-hidden="true"></i>;
    case StepStatus.InProgress:
      return <i className="bwi bwi-spinner bwi-spin tw-text-primary-600" aria-hidden="true"></i>;
    default:
      return <i className="bwi bwi-circle tw-text-secondary-300" aria-hidden="true"></i>;
  }
}

/** React port of `app-data-recovery` (`key-management/data-recovery/data-recovery.component.ts`). */
export function DataRecoveryPage() {
  const { t } = useI18n();
  const i18n = useService(I18nService);
  const api = useService(ApiService);
  const accounts = useService(AccountService);
  const keys = useService(KeyService);
  const folderApi = useService(FolderApiServiceAbstraction);
  const cipherEncryption = useService(CipherEncryptionService);
  const dialogs = useService(DialogService);
  const keyRegeneration = useService(UserAsymmetricKeysRegenerationService);
  const encrypt = useService(EncryptService);
  const log = useService(LogService);
  const downloads = useService(FileDownloadService);
  const config = useService(ConfigService);
  const navigate = useNavigate();

  const vfo1$ = useMemo(() => config.getFeatureFlag$(FeatureFlag.VFO1Foundation), [config]);
  const showBreadcrumbs = useObservable(vfo1$, false);

  // One logger and step list per page instance, like the component's fields.
  const [logger] = useState(() => new LogRecorder(log));
  const [recoverySteps] = useState<RecoveryStep[]>(() => [
    new UserInfoStep(accounts, keys),
    new SyncStep(api),
    new PrivateKeyStep(keyRegeneration, dialogs as never),
    new FolderStep(folderApi, dialogs as never),
    new CipherStep(api, cipherEncryption, dialogs as never, encrypt),
    new AttachmentStep(i18n),
  ]);
  const workingData = useRef<RecoveryWorkingData | null>(null);
  // Signal reads are synchronous; mirror `status()` in a ref for the re-entrancy guards.
  const statusRef = useRef<StepStatus>(StepStatus.NotStarted);

  const [status, setStatusState] = useState<StepStatus>(StepStatus.NotStarted);
  const [hasStarted, setHasStarted] = useState(false);
  const [diagnosticsCompleted, setDiagnosticsCompleted] = useState(false);
  const [recoveryCompleted, setRecoveryCompleted] = useState(false);
  const [hasIssues, setHasIssues] = useState(false);
  // Angular mutates the same step objects and re-sets a copied array; keep that list in a ref.
  const [initialSteps] = useState<StepState[]>(() =>
    recoverySteps.map((step) => ({ title: t(step.title), status: StepStatus.NotStarted })),
  );
  const stepsRef = useRef<StepState[]>(initialSteps);
  const [steps, setSteps] = useState<StepState[]>(initialSteps);

  const setStatus = (value: StepStatus) => {
    statusRef.current = value;
    setStatusState(value);
  };

  const runDiagnosticsInternal = async () => {
    const data = workingData.current;
    if (!data) {
      logger.record("No working data available");
      return;
    }
    const currentSteps = stepsRef.current;
    let hasAnyFailures = false;

    for (let i = 0; i < recoverySteps.length; i++) {
      const step = recoverySteps[i];
      currentSteps[i].status = StepStatus.InProgress;
      setSteps([...currentSteps]);

      logger.record(`Running diagnostics for step: ${step.title}`);
      try {
        const success = await step.runDiagnostics(data, logger);
        currentSteps[i].status = success ? StepStatus.Completed : StepStatus.Failed;
        currentSteps[i].message = step.message;
        currentSteps[i].oldAttachmentCipherIds = step.oldAttachmentCipherIds;
        if (!success) hasAnyFailures = true;
        setSteps([...currentSteps]);
        logger.record(`Diagnostics completed for step: ${step.title}`);
      } catch (error) {
        currentSteps[i].status = StepStatus.Failed;
        currentSteps[i].message = (error as Error).message;
        currentSteps[i].oldAttachmentCipherIds = undefined;
        setSteps([...currentSteps]);
        logger.record(
          `Diagnostics failed for step: ${step.title} with error: ${(error as Error).message}`,
        );
        hasAnyFailures = true;
      }
    }

    logger.record(
      hasAnyFailures ? "Diagnostics completed with errors" : "Diagnostics completed successfully",
    );
    setHasIssues(recoverySteps.some((step) => step.canRecover(data)));
  };

  const runDiagnostics = async () => {
    if (statusRef.current === StepStatus.InProgress) return;
    setHasStarted(true);
    setStatus(StepStatus.InProgress);
    setDiagnosticsCompleted(false);

    logger.record("Starting diagnostics...");
    workingData.current = {
      userId: null,
      userKey: null,
      isPrivateKeyCorrupt: false,
      ciphers: [],
      folders: [],
    };

    await runDiagnosticsInternal();

    setStatus(StepStatus.Completed);
    setDiagnosticsCompleted(true);
  };

  const runRecovery = async () => {
    const data = workingData.current;
    if (statusRef.current === StepStatus.InProgress || !data) return;
    setStatus(StepStatus.InProgress);
    setRecoveryCompleted(false);
    logger.record("Starting recovery process...");

    try {
      for (const step of recoverySteps) {
        if (step.canRecover(data)) {
          logger.record(`Running recovery for step: ${step.title}`);
          await step.runRecovery(data, logger);
        }
      }
      logger.record("Recovery process completed");
      setRecoveryCompleted(true);

      logger.record("Re-running diagnostics to verify recovery...");
      await runDiagnosticsInternal();

      setStatus(StepStatus.Completed);
    } catch (error) {
      logger.record(`Recovery process cancelled or failed: ${(error as Error).message}`);
      setStatus(StepStatus.Failed);
    }
  };

  const saveDiagnosticLogs = () => {
    const logs = logger.getLogs();
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    downloads.download({
      fileName: `data-recovery-logs-${timestamp}.txt`,
      blobData: logs.join("\n"),
      blobOptions: { type: "text/plain" },
    });
    logger.record("Diagnostic logs saved");
  };

  const isVisible = (index: number) =>
    (index === 0 && hasStarted) ||
    (index > 0 &&
      (steps[index - 1].status === StepStatus.Completed ||
        steps[index - 1].status === StepStatus.Failed));

  return (
    <>
      {showBreadcrumbs ? (
        <WebHeader
          title={t("troubleshooting")}
          breadcrumbs={
            <Breadcrumbs>
              <Breadcrumb icon="bwi-cog" onClick={() => void navigate("/settings")}>
                {t("settings")}
              </Breadcrumb>
              <Breadcrumb active>{t("troubleshooting")}</Breadcrumb>
            </Breadcrumbs>
          }
        />
      ) : (
        <Typography as="h1" variant="h1" className="tw-mt-6">
          {t("troubleshooting")}
        </Typography>
      )}
      <DownloadEventLogs />

      <h2 className="tw-mt-16 tw-mb-2 tw-pb-2.5">{t("dataRecoveryTitle")}</h2>

      <div className="tw-max-w-lg">
        <Typography as="p" variant="body1" className="tw-mb-4">
          {t("dataRecoveryDescription")}
        </Typography>

        {!diagnosticsCompleted && !recoveryCompleted && (
          <Button type="button" buttonType="primary" action={runDiagnostics} className="tw-mb-6">
            {t("runDiagnostics")}
          </Button>
        )}

        <div className="tw-space-y-3 tw-mb-6">
          {steps.map((step, index) =>
            isVisible(index) ? (
              <div key={index} className="tw-flex tw-items-start tw-gap-3">
                <div className="tw-mt-1">
                  <StepIcon status={step.status} />
                </div>
                <div>
                  <span className={stepTextClass(step.status)}>{step.title}</span>
                  {step.message && (
                    <Typography as="p" variant="body2" className="tw-mb-0 tw-text-danger">
                      {step.message}
                    </Typography>
                  )}
                  {!!step.oldAttachmentCipherIds?.length && (
                    <ul className="tw-mb-0 tw-mt-1 tw-max-h-40 tw-list-none tw-space-y-1 tw-overflow-y-auto tw-pl-0">
                      {step.oldAttachmentCipherIds.map((cipherId) => (
                        <li key={cipherId}>
                          <Link
                            href={`#/vault?itemId=${encodeURIComponent(cipherId)}&action=edit`}
                            onClick={(event: MouseEvent<HTMLAnchorElement>) => {
                              event.preventDefault();
                              void navigate("/vault", {
                                queryParams: { itemId: cipherId, action: "edit" },
                              });
                            }}
                          >
                            {cipherId}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            ) : null,
          )}
        </div>

        {diagnosticsCompleted && (
          <div className="tw-flex tw-gap-3">
            {hasIssues && !recoveryCompleted && (
              <Button
                type="button"
                buttonType="primary"
                disabled={status === StepStatus.InProgress}
                action={runRecovery}
              >
                {t("repairIssues")}
              </Button>
            )}
            <Button
              type="button"
              buttonType="secondary"
              action={saveDiagnosticLogs}
              startIcon="bwi-download"
            >
              {t("saveDiagnosticLogs")}
            </Button>
          </div>
        )}
      </div>
    </>
  );
}
