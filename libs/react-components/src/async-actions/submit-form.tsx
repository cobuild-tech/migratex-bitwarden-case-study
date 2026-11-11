import {
  createContext,
  FormEvent,
  FormHTMLAttributes,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { firstValueFrom } from "rxjs";

import {
  FunctionReturningAwaitable,
  functionToObservable,
  useAsyncErrorReporter,
} from "./async-action";

export type SubmitFormState = {
  /** The submit handler is running. */
  loading: boolean;
  /** Submitting is blocked: while loading, while an action button runs, or while the form is disabled. */
  disabled: boolean;
  /** Called by action buttons in the form (`bitFormButton` + `bitAction`) as they start and stop. */
  setActionLoading: (loading: boolean) => void;
};

const SubmitFormContext = createContext<SubmitFormState | null>(null);

/** The surrounding `SubmitForm`'s state, or `null` outside one. */
export function useSubmitForm(): SubmitFormState | null {
  return useContext(SubmitFormContext);
}

export type SubmitFormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit"> & {
  /** `[bitSubmit]`: runs on submit; the form is disabled until it settles. */
  onSubmit: FunctionReturningAwaitable;
  /**
   * The form's status (`"VALID"`, `"INVALID"`, `"PENDING"`, `"DISABLED"`). As with
   * `statusChanges`, the first value is ignored; every later change sets `disabled` to whether
   * it is `"DISABLED"`, even mid-submit.
   */
  formStatus?: string;
  /** Shorthand for `formStatus` when only the disabled state is known. */
  formDisabled?: boolean;
  allowDisabledFormSubmit?: boolean;
};

/**
 * The React counterpart of `form[formGroup][bitSubmit]`. Buttons inside it with `formButton` follow
 * its state as `bitFormButton` does.
 *
 * Like the directive, `disabled` is one value that the last event sets: a form status change, the
 * start or end of a submit, or the start or end of an action button.
 */
export function SubmitForm({
  onSubmit,
  formStatus,
  formDisabled = false,
  allowDisabledFormSubmit = false,
  children,
  ...rest
}: SubmitFormProps) {
  const [loading, setLoading] = useState(false);
  const [disabled, setDisabled] = useState(false);
  const run = useRef(0);
  const mounted = useRef(true);
  const reportError = useAsyncErrorReporter("submit");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setDisabledBoth = (value: boolean) => {
    if (mounted.current) {
      setDisabled(value);
    }
  };

  const setLoadingBoth = (value: boolean) => {
    setDisabledBoth(value);
    if (mounted.current) {
      setLoading(value);
    }
  };

  // The `statusChanges` subscription: it doesn't emit the starting status, and each change sets
  // `disabled`, reading `allowDisabledFormSubmit` only then.
  const status = formStatus ?? (formDisabled ? "DISABLED" : "VALID");
  const [prevStatus, setPrevStatus] = useState(status);
  if (status !== prevStatus) {
    setPrevStatus(status);
    setDisabled(allowDisabledFormSubmit ? false : status === "DISABLED");
  }

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (disabled) {
      return;
    }

    // Runs the sync part of the handler first, so it can check validity before the form disables.
    const awaitable = functionToObservable(onSubmit);
    setLoadingBoth(true);

    // switchMap: a newer submit supersedes one still running, so only the latest settles the form.
    // Loading ends at the handler's first emission or completion.
    const id = ++run.current;
    firstValueFrom(awaitable, { defaultValue: undefined })
      .catch(reportError)
      .finally(() => {
        if (id === run.current) {
          setLoadingBoth(false);
        }
      });
  };

  const state = useMemo<SubmitFormState>(
    () => ({ loading, disabled, setActionLoading: setDisabledBoth }),
    [loading, disabled],
  );

  return (
    <SubmitFormContext.Provider value={state}>
      {/* Angular's forms module adds `novalidate` to every form (`ɵNgNoValidate`), so the CL's own
          validation shows instead of the browser's. */}
      <form noValidate {...rest} onSubmit={handleSubmit}>
        {children}
      </form>
    </SubmitFormContext.Provider>
  );
}
