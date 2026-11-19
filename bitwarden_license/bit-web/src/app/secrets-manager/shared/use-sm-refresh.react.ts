import { useEffect, useState } from "react";
import { Observable } from "rxjs";

/**
 * Converts the existing Secrets Manager service Subjects into a React reload key. The services
 * stay shared with Angular during coexistence; every subscription is released on unmount.
 */
export function useSmRefresh(sources: readonly Observable<unknown>[]): number {
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const subscriptions = sources.map((source) =>
      source.subscribe(() => setRefresh((current) => current + 1)),
    );
    return () => subscriptions.forEach((subscription) => subscription.unsubscribe());
  }, [sources]);

  return refresh;
}
