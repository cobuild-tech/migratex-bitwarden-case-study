import { useMemo } from "react";
import { catchError, of, switchMap } from "rxjs";

import {
  getOrganizationById,
  OrganizationService,
} from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/react-components";
import { useObservable, useParams, useService } from "@bitwarden/react-core";

/** Keep the shared SM list event-log permission lookup aligned with the Angular lists. */
export function useViewEventsAllowed(): boolean {
  const { organizationId } = useParams();
  const accounts = useService(AccountService);
  const organizations = useService(OrganizationService);
  const toast = useService(ToastService);
  const log = useService(LogService);

  const allowed$ = useMemo(
    () =>
      accounts.activeAccount$.pipe(
        getUserId,
        switchMap((userId) =>
          organizations.organizations$(userId).pipe(getOrganizationById(organizationId)),
        ),
        switchMap((organization) => of(organization.canAccessEventLogs)),
        catchError((error: unknown) => {
          if (typeof error === "string") {
            toast.showToast({ message: error, variant: "error", title: "" });
          } else {
            log.error(error);
          }
          return of(false);
        }),
      ),
    [accounts, log, organizationId, organizations, toast],
  );

  return useObservable(allowed$, false);
}
