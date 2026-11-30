import {
  BehaviorSubject,
  concatMap,
  firstValueFrom,
  map,
  merge,
  Observable,
  shareReplay,
  Subscription,
  switchMap,
  take,
} from "rxjs";

import { OrganizationUserStatusType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { OrganizationBillingMetadataResponse } from "@bitwarden/common/billing/models/response/organization-billing-metadata.response";
import { EnvironmentService } from "@bitwarden/common/platform/abstractions/environment.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { TableDataSource, ToastService } from "@bitwarden/react-components";
import {
  BillingConstraintService,
  SeatLimitAction,
} from "@bitwarden/web-vault/app/billing/members/billing-constraint/billing-constraint.service";
import { OrganizationWarningsService } from "@bitwarden/web-vault/app/billing/organizations/warnings/services/organization-warnings.service";

import { OrganizationUserView } from "../../../app/admin-console/organizations/core/views/organization-user.view";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import {
  MemberActionResult,
  OrganizationUserBulkResult,
} from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.types";
import { MemberExportService } from "../../../app/admin-console/organizations/members/services/member-export/member-export.service";
import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";

import { AccountRecoveryDialogResultType } from "./account-recovery-dialog";
import { MemberDialogResult, MemberDialogTab } from "./edit-member-dialog";
import { memberName } from "./member-helpers";
import {
  checkAllVisible,
  checkedMembers,
  checkedMembersInVisibleOrder,
  checkedMembersWithLimit,
  limitAndUncheckExcess,
  MaxCheckedCount,
  MemberSelection,
  peopleFilter,
} from "./members-page-logic";
import { MemberDialogs } from "./use-member-dialogs";

export const SEARCH_DEBOUNCE_MS = 200;

export type MembersPageDeps = {
  i18n: I18nService;
  validation: ValidationService;
  log: LogService;
  toast: ToastService;
  warnings: OrganizationWarningsService;
  actions: MemberActionsService;
  billingConstraint: BillingConstraintService;
  membersService: OrganizationMembersService;
  organizationMetadata: OrganizationMetadataServiceAbstraction;
  environment: EnvironmentService;
  memberExport: MemberExportService;
};

export type MembersPageSnapshot = {
  members: OrganizationUserView[];
  selection: MemberSelection;
  /** `statusToggle`; `undefined` is the "All" view (every member who is not revoked). */
  status: OrganizationUserStatusType | undefined;
  /** `searchControl.value` as typed. */
  searchText: string;
  /** The search text after the 200 ms debounce, which the table filter uses. */
  search: string;
  firstLoaded: boolean;
};

/**
 * Framework-free port of `MembersComponent`'s state and actions. The React page renders the
 * snapshot and forwards events; keeping the mutable table source and the async action flows
 * here mirrors the Angular component one-to-one and keeps the page within the React Compiler
 * rules (no refs or mutations reachable from render).
 */
export class MembersPageStore {
  readonly dataSource = new TableDataSource<OrganizationUserView>();
  private readonly state: BehaviorSubject<MembersPageSnapshot>;
  readonly state$: Observable<MembersPageSnapshot>;
  private dialogs: MemberDialogs | undefined;
  private billingMetadata$: Observable<OrganizationBillingMetadataResponse> | undefined;
  private increasedBulkLimit = false;
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly deps: MembersPageDeps,
    initialSearch = "",
  ) {
    // `bitSortable="email" default`
    this.dataSource.sort = { column: "email", direction: "asc" };
    this.state = new BehaviorSubject<MembersPageSnapshot>({
      members: [],
      selection: new Set(),
      status: undefined,
      searchText: initialSearch,
      search: initialSearch,
      firstLoaded: false,
    });
    this.state$ = this.state.asObservable();
    this.dataSource.filter = peopleFilter(initialSearch, undefined);
  }

  get snapshot(): MembersPageSnapshot {
    return this.state.value;
  }

  /** The page passes the latest `useMemberDialogs()` openers on every render. */
  setDialogs(dialogs: MemberDialogs) {
    this.dialogs = dialogs;
  }

  private get openers(): MemberDialogs {
    if (this.dialogs == null) {
      throw new Error("MembersPageStore used before its dialogs were set");
    }
    return this.dialogs;
  }

  private patch(next: Partial<MembersPageSnapshot>) {
    this.state.next({ ...this.state.value, ...next });
  }

  /**
   * The Angular constructor's subscriptions: environment (bulk limit), billing metadata warm-up,
   * billing warning dialogs, and loading members whenever the organization emits, then opening
   * `viewEvents` for a confirmed member. Returns the teardown.
   */
  connect(organization$: Observable<Organization>, viewEvents?: string | null): () => void {
    const { environment, warnings, organizationMetadata } = this.deps;
    const subscription = new Subscription();

    subscription.add(
      environment.environment$
        .pipe(map((env) => env.isCloud()))
        .subscribe((cloud) => (this.increasedBulkLimit = cloud)),
    );

    this.billingMetadata$ = organization$.pipe(
      switchMap((organization) => organizationMetadata.getOrganizationMetadata$(organization.id)),
      shareReplay({ bufferSize: 1, refCount: false }),
    );
    // Stripe is slow, so kick this off in the background but without blocking page load.
    subscription.add(this.billingMetadata$.pipe(take(1)).subscribe());

    subscription.add(
      organization$
        .pipe(
          switchMap((organization) =>
            merge(
              warnings.showInactiveSubscriptionDialog$(organization),
              warnings.showSubscribeBeforeFreeTrialEndsDialog$(organization),
            ),
          ),
        )
        .subscribe(),
    );

    subscription.add(
      organization$
        .pipe(
          concatMap(async (organization) => {
            await this.load(organization);
            if (viewEvents != null) {
              const user = this.snapshot.members.find((u) => u.id === viewEvents);
              if (user?.status === OrganizationUserStatusType.Confirmed) {
                this.openEventsDialog(user, organization);
              }
            }
          }),
        )
        .subscribe(),
    );

    return () => {
      subscription.unsubscribe();
      clearTimeout(this.searchTimer);
    };
  }

  setSearchText(text: string) {
    this.patch({ searchText: text });
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.patch({ search: text });
      this.applyFilter();
    }, SEARCH_DEBOUNCE_MS);
  }

  setStatus(status: OrganizationUserStatusType | undefined) {
    this.patch({ status });
    this.applyFilter();
  }

  private applyFilter(search = this.snapshot.search) {
    this.dataSource.filter = peopleFilter(search, this.snapshot.status);
  }

  /**
   * `dataSource.data = ...`: new views come back unchecked. The Staged toggle is the only one
   * removed when empty, so a Staged view with no staged members falls back to All (PM-40482).
   */
  private setMembers(members: OrganizationUserView[], selection: MemberSelection = new Set()) {
    const status =
      this.snapshot.status === OrganizationUserStatusType.Staged &&
      !members.some((m) => m.status === OrganizationUserStatusType.Staged)
        ? undefined
        : this.snapshot.status;
    this.patch({ members, selection, status });
    this.applyFilter();
    this.dataSource.setData(members);
  }

  private setSelection(selection: MemberSelection) {
    this.patch({ selection });
  }

  toggleMember(user: OrganizationUserView) {
    const next = new Set(this.snapshot.selection);
    if (next.has(user.id)) {
      next.delete(user.id);
    } else {
      next.add(user.id);
    }
    this.setSelection(next);
  }

  checkAllFiltered(select: boolean) {
    this.setSelection(
      checkAllVisible(
        this.dataSource.filteredData,
        this.snapshot.selection,
        select,
        this.increasedBulkLimit,
      ),
    );
  }

  /** `(click)="isProcessing ? null : action()"`. */
  get isProcessing(): boolean {
    return this.deps.actions.isProcessing();
  }

  async load(organization: Organization) {
    const response = await this.deps.membersService.loadUsers(organization);
    // Apply the current (undebounced) search with the data, so the table never renders an
    // unfiltered frame while the debounce catches up.
    this.patch({ search: this.snapshot.searchText });
    this.setMembers(response);
    this.patch({ firstLoaded: true });
  }

  private removeUser(user: OrganizationUserView) {
    this.setMembers(
      this.snapshot.members.filter((u) => u !== user),
      this.snapshot.selection,
    );
  }

  private async billingMetadata(): Promise<OrganizationBillingMetadataResponse> {
    if (this.billingMetadata$ == null) {
      throw new Error("MembersPageStore used before connect");
    }
    return await firstValueFrom(this.billingMetadata$);
  }

  /**
   * Prompts to upgrade when the organization has no seat available and its plan cannot
   * autoscale: inviting a staged member and restoring a revoked one.
   */
  private async seatLimitBlocks(
    organization: Organization,
    action: SeatLimitAction = "invite",
  ): Promise<boolean> {
    const { billingConstraint } = this.deps;
    const seatLimitResult = billingConstraint.checkSeatLimit(
      organization,
      await this.billingMetadata(),
    );
    return await billingConstraint.seatLimitReached(seatLimitResult, organization, action);
  }

  /** `getCheckedUsersWithLimit(MaxCheckedCount)`. */
  private checkedWithLimit(): OrganizationUserView[] {
    const { members, selection } = checkedMembersWithLimit(
      this.snapshot.members,
      this.dataSource.filteredData,
      this.snapshot.selection,
      MaxCheckedCount,
      this.increasedBulkLimit,
    );
    if (selection !== this.snapshot.selection) {
      this.setSelection(selection);
    }
    return members;
  }

  async handleMemberActionResult(
    result: MemberActionResult,
    successKey: string,
    user: OrganizationUserView,
    sideEffect?: () => void | Promise<void>,
  ) {
    const { toast, log, i18n } = this.deps;
    if (result.success === false) {
      toast.showToast({ variant: "error", message: result.error });
      log.error(result.error);
      return;
    }
    if (result.success) {
      toast.showToast({
        variant: "success",
        message: i18n.t(successKey, memberName(user)),
      });
      if (sideEffect) {
        await sideEffect();
      }
    }
  }

  async remove(user: OrganizationUserView, organization: Organization) {
    if (!(await this.openers.openRemoveUserConfirmationDialog(user))) {
      return false;
    }
    const result = await this.deps.actions.removeUser(organization, user.id);
    await this.handleMemberActionResult(result, "removedUserId", user, () => this.removeUser(user));
  }

  async reinvite(user: OrganizationUserView, organization: Organization) {
    const result = await firstValueFrom(this.deps.actions.reinviteUser(organization, user.id));
    await this.handleMemberActionResult(result, "hasBeenReinvited", user);
  }

  async sendInvite(user: OrganizationUserView, organization: Organization) {
    if (await this.seatLimitBlocks(organization)) {
      return;
    }
    const result = await firstValueFrom(this.deps.actions.sendInvite(organization, user.id));
    await this.handleMemberActionResult(result, "hasBeenInvited", user, () =>
      this.load(organization),
    );
  }

  async confirm(user: OrganizationUserView, organization: Organization) {
    const { actions, log } = this.deps;
    const publicKey = await actions.getPublicKeyForConfirm(user);
    if (publicKey == null) {
      log.warning("Public key not found");
      return;
    }
    const result = await actions.confirmUser(user, publicKey, organization);
    await this.handleMemberActionResult(result, "hasBeenConfirmed", user, () =>
      this.load(organization),
    );
  }

  async revoke(user: OrganizationUserView, organization: Organization) {
    if (!(await this.openers.openRevokeUserConfirmationDialog(user))) {
      return false;
    }
    const result = await this.deps.actions.revokeUser(organization, user.id);
    await this.handleMemberActionResult(result, "revokedUserId", user, () =>
      this.load(organization),
    );
  }

  async restore(user: OrganizationUserView, organization: Organization) {
    if (await this.seatLimitBlocks(organization, "restore")) {
      return;
    }
    const result = await this.deps.actions.restoreUser(organization, user.id);
    await this.handleMemberActionResult(result, "restoredUserId", user, () =>
      this.load(organization),
    );
  }

  async deleteUser(user: OrganizationUserView, organization: Organization) {
    if (!(await this.openers.openDeleteUserConfirmationDialog(user, organization))) {
      return false;
    }
    const result = await this.deps.actions.deleteUser(organization, user.id);
    await this.handleMemberActionResult(result, "organizationUserDeleted", user, () =>
      this.removeUser(user),
    );
  }

  async invite(organization: Organization) {
    const billingMetadata = await this.billingMetadata();
    const { billingConstraint, organizationMetadata } = this.deps;
    const seatLimitResult = billingConstraint.checkSeatLimit(organization, billingMetadata);
    if (await billingConstraint.seatLimitReached(seatLimitResult, organization)) {
      return;
    }
    const result = await this.openers.openInviteDialog(
      organization,
      billingMetadata,
      this.snapshot.members,
    );
    if (result === MemberDialogResult.Saved) {
      await this.load(organization);
      organizationMetadata.refreshMetadataCache();
    }
  }

  async edit(
    user: OrganizationUserView,
    organization: Organization,
    initialTab: MemberDialogTab = MemberDialogTab.Details,
  ) {
    const billingMetadata = await this.billingMetadata();
    const result = await this.openers.openEditDialog(
      user,
      organization,
      billingMetadata,
      initialTab,
    );
    switch (result) {
      case MemberDialogResult.Deleted:
        this.removeUser(user);
        break;
      case MemberDialogResult.Saved:
      case MemberDialogResult.Revoked:
      case MemberDialogResult.Restored:
        await this.load(organization);
        break;
    }
  }

  async resetPassword(user: OrganizationUserView, organization: Organization) {
    const { toast, i18n, log } = this.deps;
    if (!user || !user.email || !user.id) {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("orgUserDetailsNotFound"),
      });
      log.error("Org user details not found when attempting account recovery");
      return;
    }
    const result = await this.openers.openAccountRecoveryDialog(user, organization);
    if (result === AccountRecoveryDialogResultType.Ok) {
      await this.load(organization);
    }
  }

  openEventsDialog(user: OrganizationUserView, organization: Organization) {
    this.openers.openEventsDialog(user, organization);
  }

  async bulkRemove(organization: Organization) {
    await this.openers.openBulkRemoveDialog(organization, this.checkedWithLimit());
    this.deps.organizationMetadata.refreshMetadataCache();
    await this.load(organization);
  }

  async bulkDelete(organization: Organization) {
    await this.openers.openBulkDeleteDialog(organization, this.checkedWithLimit());
    await this.load(organization);
  }

  async bulkRevokeOrRestore(isRevoking: boolean, organization: Organization) {
    if (!isRevoking && (await this.seatLimitBlocks(organization, "restore"))) {
      return;
    }
    await this.openers.openBulkRestoreRevokeDialog(
      organization,
      this.checkedWithLimit(),
      isRevoking,
    );
    await this.load(organization);
  }

  async bulkConfirm(organization: Organization) {
    await this.openers.openBulkConfirmDialog(organization, this.checkedWithLimit());
    await this.load(organization);
  }

  async bulkEnableSM(organization: Organization) {
    await this.openers.openBulkEnableSecretsManagerDialog(organization, this.checkedWithLimit());
    this.setSelection(new Set());
    await this.load(organization);
  }

  async bulkActivatePrivilegedControls(organization: Organization) {
    await this.openers.openBulkActivatePrivilegedControlsDialog(
      organization,
      this.checkedWithLimit(),
    );
    this.setSelection(new Set());
    await this.load(organization);
  }

  async bulkSendInvite(organization: Organization) {
    const { toast, i18n } = this.deps;
    const users = this.increasedBulkLimit
      ? checkedMembersInVisibleOrder(this.dataSource.filteredData, this.snapshot.selection)
      : checkedMembers(this.snapshot.members, this.snapshot.selection);

    const limited = limitAndUncheckExcess(
      users.filter((u) => u.canSendInvite),
      MaxCheckedCount,
      this.snapshot.selection,
    );
    if (limited.selection !== this.snapshot.selection) {
      this.setSelection(limited.selection);
    }
    const stagedUsers = limited.members;
    const invitedUsers = users.filter((u) => u.canReinvite);

    if (stagedUsers.length === 0 && invitedUsers.length === 0) {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: i18n.t("noSelectedUsersApplicable"),
      });
      return;
    }

    // Only the staged half consumes seats; a pure resend must not be blocked by the seat limit.
    if (stagedUsers.length > 0 && (await this.seatLimitBlocks(organization))) {
      return;
    }

    const invited = await this.sendStagedInvites(organization, stagedUsers);
    const reinvited = await this.resendInvites(organization, invitedUsers);
    const sentCount = invited.length + reinvited.length;

    if (sentCount > 0) {
      toast.showToast({
        variant: "success",
        message:
          sentCount === 1
            ? i18n.t("reinviteSuccessToast")
            : i18n.t("bulkReinviteSentToast", sentCount.toString()),
      });
    }

    this.setSelection(new Set());
    await this.load(organization);
  }

  /** Promotes staged members to invited; returns the members that were invited. */
  private async sendStagedInvites(
    organization: Organization,
    stagedUsers: OrganizationUserView[],
  ): Promise<OrganizationUserBulkResult[]> {
    if (stagedUsers.length === 0) {
      return [];
    }
    const { actions, toast, i18n } = this.deps;
    const result = await firstValueFrom(
      actions.bulkSendInvite(
        organization,
        stagedUsers.map((u) => u.id),
      ),
    );
    if (result.failed.length > 0) {
      toast.showToast({
        variant: "error",
        title: i18n.t("errorOccurred"),
        message: [...new Set(result.failed.map((failure) => failure.error))],
      });
    }
    return result.successful;
  }

  private async resendInvites(
    organization: Organization,
    invitedUsers: OrganizationUserView[],
  ): Promise<OrganizationUserBulkResult[]> {
    if (invitedUsers.length === 0) {
      return [];
    }
    const result = await firstValueFrom(this.deps.actions.bulkReinvite(organization, invitedUsers));
    if (result.successful.length === 0) {
      this.deps.validation.showError(result.failed);
    }
    return result.successful;
  }

  exportMembers() {
    const { memberExport, toast, i18n, validation } = this.deps;
    const result = memberExport.getMemberExport(this.snapshot.members);
    if (result.success) {
      toast.showToast({ variant: "success", message: i18n.t("dataExportSuccess") });
    }
    if (result.error != null) {
      validation.showError(result.error.message);
    }
  }
}
