import { useCallback, useEffect, useRef, useState } from "react";
import { from, lastValueFrom, Observable, of, throwError } from "rxjs";

import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { useOptionalService } from "@bitwarden/react-core";

export type FunctionReturningAwaitable =
  (() => unknown) | (() => Promise<unknown>) | (() => Observable<unknown>);

/**
 * `Utils.isPromise`, copied: importing `Utils` pulls Node-only globals (`TextDecoder`) into every
 * consumer of this library.
 */
function isPromise(obj: unknown): obj is Promise<unknown> {
  const candidate = obj as { then?: unknown; catch?: unknown } | null | undefined;
  return (
    candidate != undefined &&
    typeof candidate["then"] === "function" &&
    typeof candidate["catch"] === "function"
  );
}

/** Ported from libs/components/src/utils/function-to-observable.ts. */
export function functionToObservable(func: FunctionReturningAwaitable): Observable<unknown> {
  let awaitable: unknown;
  try {
    awaitable = func();
  } catch (error) {
    return throwError(() => error);
  }

  if (isPromise(awaitable)) {
    return from(awaitable);
  }

  if (awaitable instanceof Observable) {
    return awaitable;
  }

  return of(awaitable);
}

/** Reports a failed async action the way the CL directives do: log it, then show it. */
export function useAsyncErrorReporter(kind: "action" | "submit") {
  const validationService = useOptionalService(ValidationService);
  const logService = useOptionalService(LogService);
  return useCallback(
    (err: unknown) => {
      logService?.error(`Async ${kind} exception: ${err}`);
      validationService?.showError(err);
    },
    [kind, logService, validationService],
  );
}

/**
 * The React counterpart of `[bitAction]`: runs `handler` and reports `loading` until it settles.
 * Errors are logged through `LogService` and shown through `ValidationService` when they are
 * provided. `run(blocked)` does nothing while a run is in progress or when `blocked` is true.
 *
 * Angular drops the subscription on destroy. Here an observable handler keeps running after
 * unmount (as a promise handler does in both); only the state update is skipped.
 */
export function useAsyncAction(handler: FunctionReturningAwaitable | undefined) {
  const [loading, setLoading] = useState(false);
  const loadingRef = useRef(false);
  const mounted = useRef(true);
  const reportError = useAsyncErrorReporter("action");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const setLoadingBoth = (value: boolean) => {
    loadingRef.current = value;
    if (mounted.current) {
      setLoading(value);
    }
  };

  const run = (blocked = false) => {
    if (!handler || loadingRef.current || blocked) {
      return;
    }

    setLoadingBoth(true);
    lastValueFrom(functionToObservable(handler), { defaultValue: undefined })
      .catch(reportError)
      .finally(() => setLoadingBoth(false));
  };

  return { loading, run };
}
