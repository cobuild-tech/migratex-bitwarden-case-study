import { effect, EnvironmentInjector, Injector, Signal, untracked } from "@angular/core";
import { useCallback, useSyncExternalStore } from "react";

import { useService } from "@bitwarden/react-core";

/**
 * Reads an Angular signal from React and re-renders when it changes.
 *
 * React reads the signal itself (`getSnapshot`), so a render always sees the signal's current
 * value and re-renders only when that value changes (`Object.is`). The Angular effect only
 * notifies React. It is created on the route's environment injector, which makes it a root
 * effect: a view effect on the route host's node injector ran inside Angular change detection
 * and pushed buffered values into React during every pass, which looped (QA: "Maximum update
 * depth exceeded" on v2 tab / drawer changes).
 */
export function useSignalValue<T>(source: Signal<T>): T {
  const injector = useService(Injector);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const watcher = effect(
        () => {
          source();
          untracked(onChange);
        },
        { injector: injector.get(EnvironmentInjector), manualCleanup: true },
      );
      return () => watcher.destroy();
    },
    [source, injector],
  );
  return useSyncExternalStore(subscribe, () => source());
}
