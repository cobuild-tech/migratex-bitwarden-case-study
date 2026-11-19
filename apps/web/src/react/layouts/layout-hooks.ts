import { useEffect, useMemo } from "react";
import { map } from "rxjs";

import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { UserId } from "@bitwarden/common/types/guid";
import { useObservable, useService } from "@bitwarden/react-core";

/** `toSignal(configService.getFeatureFlag$(flag), { initialValue })`. */
export function useFeatureFlag(flag: FeatureFlag, initialValue = false): boolean {
  const config = useService(ConfigService);
  // Boolean flags only: anything else counts as off.
  const flag$ = useMemo(
    () => config.getFeatureFlag$(flag).pipe(map((value) => value === true)),
    [config, flag],
  );
  return useObservable(flag$, initialValue);
}

/** The active account's id; `undefined` until an account is active. */
export function useActiveUserId(): UserId | undefined {
  const accountService = useService(AccountService);
  const userId$ = useMemo(() => accountService.activeAccount$.pipe(getUserId), [accountService]);
  return useObservable<UserId | undefined>(userId$, undefined);
}

/**
 * Adds a class to `<body>` while mounted (frontend layout) or clears it on mount (every other
 * layout calls `document.body.classList.remove("layout_frontend")` in its constructor/`ngOnInit`).
 */
export function useBodyClass(className: string, present: boolean): void {
  useEffect(() => {
    document.body.classList.toggle(className, present);
    return () => {
      if (present) {
        document.body.classList.remove(className);
      }
    };
  }, [className, present]);
}
