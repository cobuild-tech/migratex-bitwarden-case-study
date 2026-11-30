import { firstValueFrom, map, Observable, of, switchMap } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { getUserId } from "@bitwarden/common/auth/services/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import {
  INVITE_LINK_CALLOUT_DISK,
  StateProvider,
  UserKeyDefinition,
} from "@bitwarden/common/platform/state";
import { OrganizationId } from "@bitwarden/common/types/guid";
import { OrganizationInviteLinkService } from "@bitwarden/organization-invite-link";
import { DialogService } from "@bitwarden/react-components";
import { useCurrentUrl, useNavigate, useService } from "@bitwarden/react-core";

import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";

import { InviteLinkCalloutDialog, InviteLinkCalloutDialogResult } from "./bulk-dialogs";
import { useMemberDialogs } from "./use-member-dialogs";

export const INVITE_LINK_CALLOUT_DISMISSED_KEY = new UserKeyDefinition<OrganizationId[]>(
  INVITE_LINK_CALLOUT_DISK,
  "inviteLinkCalloutDismissed",
  { deserializer: (value) => value, clearOn: [] },
);

/** React owner of the organization-layout invite-link splash and guided invite flow. */
export function useInviteLinkCallout() {
  const accounts = useService(AccountService);
  const config = useService(ConfigService);
  const state = useService(StateProvider);
  const members = useService(OrganizationMembersService);
  const metadata = useService(OrganizationMetadataServiceAbstraction);
  const inviteLinks = useService(OrganizationInviteLinkService);
  const dialogs = useService(DialogService);
  const memberDialogs = useMemberDialogs();
  const navigate = useNavigate();
  const currentUrl = useCurrentUrl();

  const isDismissed$ = (orgId: OrganizationId): Observable<boolean> =>
    accounts.activeAccount$.pipe(
      switchMap((account) =>
        account == null
          ? of(false)
          : state
              .getUserState$(INVITE_LINK_CALLOUT_DISMISSED_KEY, account.id)
              .pipe(map((ids) => ids?.includes(orgId) ?? false)),
      ),
    );

  const dismiss = async (orgId: OrganizationId): Promise<void> => {
    if (!orgId) return;
    const account = await firstValueFrom(accounts.activeAccount$);
    if (account == null) return;
    await state
      .getUser(account.id, INVITE_LINK_CALLOUT_DISMISSED_KEY)
      .update((ids) => (ids == null ? [orgId] : ids.includes(orgId) ? ids : [...ids, orgId]));
  };

  const showIfEligible = async (organization: Organization): Promise<void> => {
    if (
      !organization.canManageUsers ||
      !organization.useInviteLinks ||
      !(await config.getFeatureFlag(FeatureFlag.InviteLinkNotification)) ||
      (await firstValueFrom(isDismissed$(organization.id)))
    ) {
      return;
    }
    const userId = await firstValueFrom(accounts.activeAccount$.pipe(getUserId));
    const existing = await firstValueFrom(inviteLinks.inviteLink$(userId, organization.id));
    if (existing != null) {
      await dismiss(organization.id);
      return;
    }
    const ref = dialogs.open(InviteLinkCalloutDialog, { disableClose: true });
    const result = await firstValueFrom(ref.closed);
    await dismiss(organization.id);
    if (result !== InviteLinkCalloutDialogResult.ShowMeHow) return;

    const originUrl = currentUrl;
    await navigate(["organizations", organization.id, "members"]);
    const billingMetadata = await firstValueFrom(
      metadata.getOrganizationMetadata$(organization.id),
    );
    const allUsers = await members.loadUsers(organization);
    await memberDialogs.openInviteDialog(organization, billingMetadata, allUsers, true);
    await navigate(originUrl);
  };

  return { isDismissed$, dismiss, showIfEligible };
}
