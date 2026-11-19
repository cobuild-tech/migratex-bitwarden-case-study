import { effect, Injector, Signal, untracked } from "@angular/core";
import { useCallback, useSyncExternalStore } from "react";

import { useService } from "@bitwarden/react-core";

/**
 * Reads an Angular signal from React and re-renders when it changes. Vault services that stay
 * Angular (`VaultBatchBarService`, `CoachmarkService`) keep their state in signals; this lets the
 * React views follow them. The watching `effect` runs on the root injector the page is hosted under.
 *
 * Same approach as the importer's `useSignalValue`.
 */
export function useSignalValue<T>(source: Signal<T>): T {
  const injector = useService(Injector);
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
