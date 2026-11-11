import { EnvironmentInjector, runInInjectionContext } from "@angular/core";
import { AbstractControl } from "@angular/forms";
import { useEffect, useRef, useState } from "react";
import { firstValueFrom } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import {
  DialogService,
  runValidators,
  useControlState,
  ValidatorFn,
  Validators,
} from "@bitwarden/react-components";
import { useService } from "@bitwarden/react-core";

import { KeeperDirectImportUpgradeService } from "../../components/import-controls/direct/keeper/keeper-direct-import-upgrade.service";
import {
  keeperEmailFormatValidator,
  keeperEmailRequiredValidator,
} from "../../components/import-controls/direct/keeper/keeper-email-validators";
import { KeeperInlineAuthUi } from "../../components/import-controls/direct/keeper/keeper-inline-auth-ui";
import {
  lastPassEmailFormatValidator,
  lastPassEmailRequiredValidator,
} from "../../components/import-controls/direct/lastpass/lastpass-email-validators";
import { LastPassInlineAuthUi } from "../../components/import-controls/direct/lastpass/lastpass-inline-auth-ui";
import { ImportOutcome } from "../../components/import-controls/import-outcome";
import {
  keeperImportGate,
  shouldSubmitAfterDialog,
} from "../../components/keeper/keeper-import-gate";
import { keeperValidationErrorI18nKey } from "../../components/keeper/keeper-validation-error";
import { LastPassDirectImportService } from "../../components/lastpass/lastpass-direct-import.service";
import { lastPassValidationErrorI18nKey } from "../../components/lastpass/lastpass-validation-error";
import { KeeperRegion } from "../../importers/keeper/access";
import { ImportResult } from "../../models";
import { ImportUpgradeServiceAbstraction } from "../../services";
import { PartialImportDialog, PartialImportDialogData } from "../dialogs";

import { useSignalValue } from "./use-signal-value";

/** The current phase of a direct importer flow. */
export type DirectStep = "intro" | "credentials";

/** Adapts one of the Angular email validators (which only read `control.value`). */
function adapt(
  validator: (control: AbstractControl) => Record<string, unknown> | null,
): ValidatorFn {
  return ({ value }) => validator({ value } as AbstractControl);
}

/** An email field with its validators and the login failure a runner can put on it, the way
 *  Angular's `setErrors` does: shown until the value changes or the form is re-validated. */
function useEmailField(validators: ValidatorFn[], disabled: boolean) {
  const [value, setValueState] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [touchAll, setTouchAll] = useState(0);
  const all: ValidatorFn[] = [
    () => (loginError != null ? { errors: { message: loginError } } : null),
    ...validators,
  ];
  const control = useControlState({ value, validators: all, disabled, touchAllVersion: touchAll });
  return {
    value,
    control,
    setValue: (next: string) => {
      setValueState(next);
      setLoginError(null);
    },
    reset: () => {
      setValueState("");
      setLoginError(null);
      control.state.markAsUntouched?.();
    },
    clearLoginError: () => setLoginError(null),
    /** The real validators only: what `updateValueAndValidity()` leaves before submit. */
    invalid: () => runValidators(validators, { value }) != null,
    fail: (message: string) => {
      setLoginError(message);
      setTouchAll((count) => count + 1);
    },
    touch: () => setTouchAll((count) => count + 1),
  };
}

export type DirectImport = ReturnType<typeof useDirectImport>;

/** State and runners for the direct (vendor login) mode of `ImportControls`; the React counterpart
 *  of `ImportControlsComponent`'s direct branches and the Keeper/LastPass direct import runners. */
export function useDirectImport({
  importType,
  onCredentialsStep,
  importCsv,
}: {
  importType: string;
  /** `primaryMode() === "direct" && directStep() === "credentials"`, from the caller. */
  onCredentialsStep: (step: DirectStep) => boolean;
  importCsv: (csv: string) => Promise<ImportResult>;
}) {
  const i18n = useService(I18nService);
  const log = useService(LogService);
  const dialogs = useService(DialogService);
  const importService = useService(ImportUpgradeServiceAbstraction);
  const keeperService = useService(KeeperDirectImportUpgradeService);
  const lastPassService = useService(LastPassDirectImportService);
  const injector = useService(EnvironmentInjector);

  // Per card, as Angular provides them on `ImportControlsComponent`.
  const [keeperUi] = useState(() =>
    runInInjectionContext(injector, () => new KeeperInlineAuthUi()),
  );
  const [lastPassUi] = useState(() =>
    runInInjectionContext(injector, () => new LastPassInlineAuthUi()),
  );

  const keeperStage = useSignalValue(keeperUi.stage, injector);
  const keeperScreen = useSignalValue(keeperUi.screen, injector);
  const keeperBusy = useSignalValue(keeperUi.busy, injector);
  const keeperWaiting = useSignalValue(keeperUi.waiting, injector);
  const keeperImporting = useSignalValue(keeperUi.importing, injector);
  const keeperLoginActive = useSignalValue(keeperUi.loginActive, injector);
  const keeperSubtitle = useSignalValue(keeperUi.subtitleKey, injector);
  const lastPassStage = useSignalValue(lastPassUi.stage, injector);
  const lastPassScreen = useSignalValue(lastPassUi.screen, injector);
  const lastPassBusy = useSignalValue(lastPassUi.busy, injector);
  const lastPassWaiting = useSignalValue(lastPassUi.waiting, injector);
  const lastPassImporting = useSignalValue(lastPassUi.importing, injector);
  const lastPassLoginActive = useSignalValue(lastPassUi.loginActive, injector);
  const lastPassSubtitle = useSignalValue(lastPassUi.subtitleKey, injector);

  const isKeeper = importType === "keeper";
  const isLastPass = importType === "lastpasscsv";

  const [step, setStep] = useState<DirectStep>("intro");
  const credentials = onCredentialsStep(step);

  // Custom validators first so their messages win; Validators.required kept so the asterisk renders.
  const [keeperValidators] = useState<ValidatorFn[]>(() => [
    adapt(keeperEmailRequiredValidator(i18n)),
    Validators.required,
    adapt(keeperEmailFormatValidator(i18n)),
  ]);
  const [lastPassValidators] = useState<ValidatorFn[]>(() => [
    adapt(lastPassEmailRequiredValidator(i18n)),
    Validators.required,
    adapt(lastPassEmailFormatValidator(i18n)),
  ]);
  const keeperEmail = useEmailField(keeperValidators, !(credentials && isKeeper));
  const lastPassEmail = useEmailField(lastPassValidators, !(credentials && isLastPass));
  const [keeperRegion, setKeeperRegion] = useState<KeeperRegion>(KeeperRegion.Us);
  const [includeSharedFolders, setIncludeSharedFolders] = useState(false);

  const startOverRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    keeperUi.registerStartOver(() => startOverRef.current());
    lastPassUi.registerStartOver(() => startOverRef.current());
    return () => {
      keeperUi.registerStartOver(undefined);
      keeperUi.leave();
      lastPassUi.registerStartOver(undefined);
      lastPassUi.leave();
    };
  }, [keeperUi, lastPassUi]);

  const runKeeper = async (): Promise<ImportOutcome> => {
    // Captured now: a later login replaces the current session, and this one must not read it.
    const session = keeperUi.session;
    let handled: Awaited<ReturnType<KeeperDirectImportUpgradeService["handleImport"]>>;
    try {
      handled = await keeperService.handleImport(keeperEmail.value, keeperRegion, session);
    } catch (error) {
      // Leaving mid-login cancels it; that isn't a login failure to show on the email field.
      if (session.userLeft()) {
        return { kind: "cancelled" };
      }
      log.error(`Keeper importer error: ${error}`);
      // The card already showed this failure as a toast.
      if (session.errorReported()) {
        return { kind: "cancelled" };
      }
      keeperEmail.fail(i18n.t(keeperValidationErrorI18nKey(error)));
      return { kind: "cancelled" };
    }

    // The login can still finish after the user left, if no further prompt was needed.
    if (session.userLeft()) {
      return { kind: "cancelled" };
    }
    session.beginImport();

    const { result, errors } = handled;
    const { needsConfirmation, canImport } = keeperImportGate(result, errors);
    if (needsConfirmation) {
      const dialog = dialogs.open<boolean, PartialImportDialogData>(PartialImportDialog, {
        data: { errors, canImport },
      });
      const confirmed = await firstValueFrom(dialog.closed);
      if (!shouldSubmitAfterDialog(canImport, confirmed)) {
        return { kind: "cancelled" };
      }
    }

    return {
      kind: "imported",
      result: await importService.importImportResult(result, undefined, undefined, false),
    };
  };

  const runLastPass = async (): Promise<ImportOutcome> => {
    // Captured now: a later login replaces the current session, and this one must not read it.
    const session = lastPassUi.session;
    let csv: string;
    try {
      csv = await lastPassService.handleImport(
        lastPassEmail.value,
        includeSharedFolders ?? false,
        session,
      );
    } catch (error) {
      // Leaving mid-login cancels it; that isn't a login failure to show.
      if (session.userLeft) {
        return { kind: "cancelled" };
      }
      log.error(`LP importer error: ${error}`);
      const messageKey = lastPassValidationErrorI18nKey(error);
      // A rejected password never gets here (it is asked for again), so this is the account.
      if (messageKey === "incorrectUsernameOrPassword") {
        lastPassEmail.fail(i18n.t(messageKey));
      } else {
        lastPassUi.fail(session, messageKey);
      }
      return { kind: "cancelled" };
    }

    // The login can still finish after the user left, if no further prompt was needed.
    if (session.userLeft) {
      return { kind: "cancelled" };
    }
    session.beginImport();

    return { kind: "imported", result: await importCsv(csv) };
  };

  return {
    keeperUi,
    lastPassUi,
    isKeeper,
    isLastPass,
    step,
    setStep,
    keeperStage,
    keeperScreen,
    lastPassStage,
    lastPassScreen,
    keeperEmail,
    lastPassEmail,
    keeperRegion,
    setKeeperRegion,
    includeSharedFolders,
    setIncludeSharedFolders,
    keeperBusy,
    lastPassBusy,
    /** A direct importer is writing the vault, so there is nothing left to cancel. */
    importing: keeperImporting || lastPassImporting,
    /** Continue shows its spinner while a direct-import request is in flight. */
    busy: keeperBusy || lastPassBusy,
    waiting: keeperWaiting || lastPassWaiting,
    keeperLoginActive,
    lastPassLoginActive,
    subtitleKey: isLastPass ? lastPassSubtitle : keeperSubtitle,
    /** The caller's start-over, used after a fatal login error. */
    setStartOver: (startOver: () => void) => {
      startOverRef.current = startOver;
    },
    runKeeper,
    runLastPass,
  };
}
