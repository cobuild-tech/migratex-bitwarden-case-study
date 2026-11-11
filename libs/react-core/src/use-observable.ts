import { useMemo, useState, useSyncExternalStore } from "react";
import { Observable } from "rxjs";

type Snapshot<T> = { value: T; hasError: false } | { value: T; hasError: true; error: unknown };

function createObservableStore<T>(source$: Observable<T>, initialValue: T) {
  let snapshot: Snapshot<T> = { value: initialValue, hasError: false };

  // Read any synchronous emission (BehaviorSubject, shareReplay, state providers) up front, so
  // the first render shows the current value the way Angular's `| async` does.
  source$
    .subscribe({
      next: (value) => (snapshot = { value, hasError: false }),
      error: (error: unknown) => (snapshot = { value: snapshot.value, hasError: true, error }),
    })
    .unsubscribe();

  return {
    subscribe(onChange: () => void) {
      const subscription = source$.subscribe({
        next: (value) => {
          if (snapshot.hasError || !Object.is(value, snapshot.value)) {
            snapshot = { value, hasError: false };
            onChange();
          }
        },
        error: (error: unknown) => {
          snapshot = { value: snapshot.value, hasError: true, error };
          onChange();
        },
      });
      return () => subscription.unsubscribe();
    },
    getSnapshot: () => snapshot,
  };
}

/**
 * Subscribes to an observable for as long as the component is mounted and returns its latest
 * value; the React counterpart of `| async` and `toSignal`. Errors are rethrown during render,
 * so they reach the nearest error boundary.
 *
 * Pass a stable observable: a service property, or one built in `useMemo`. A new observable on
 * every render resubscribes on every render.
 *
 * The source is subscribed twice: once during render to read its current value, and again for
 * updates. That is free for the hot, replaying observables services expose, but a cold
 * observable with side effects (a request per subscription) would run them twice.
 */
export function useObservable<T>(source$: Observable<T>, initialValue: T): T {
  const [initial] = useState(initialValue);
  const store = useMemo(() => createObservableStore(source$, initial), [source$, initial]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot);
  if (snapshot.hasError) {
    throw snapshot.error;
  }
  return snapshot.value;
}
