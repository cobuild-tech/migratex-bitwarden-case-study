import { effect, Injector, Signal, untracked } from "@angular/core";
import { useCallback, useSyncExternalStore } from "react";

/**
 * Reads an Angular signal from React and re-renders when it changes. The login UIs
 * (`KeeperInlineAuthUi`, `LastPassInlineAuthUi`) keep their state in signals; this lets the React
 * card follow them without rewriting them.
 */
export function useSignalValue<T>(source: Signal<T>, injector: Injector): T {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const ref = effect(
        () => {
          source();
          onChange();
        },
        { injector, manualCleanup: true },
      );
      return () => ref.destroy();
    },
    [source, injector],
  );
  return useSyncExternalStore(subscribe, () => untracked(source));
}
