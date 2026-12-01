import { mock, MockProxy } from "jest-mock-extended";
import { createElement } from "react";
import { firstValueFrom, of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { OrganizationMetadataServiceAbstraction } from "@bitwarden/common/billing/abstractions/organization-metadata.service.abstraction";
import { OrganizationBillingMetadataResponse } from "@bitwarden/common/billing/models/response/organization-billing-metadata.response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { Utils } from "@bitwarden/common/platform/misc/utils";
import { StateProvider } from "@bitwarden/common/platform/state";
import {
  FakeAccountService,
  FakeStateProvider,
  mockAccountServiceWith,
} from "@bitwarden/common/spec";
import { OrganizationId, UserId } from "@bitwarden/common/types/guid";
import {
  OrganizationInviteLinkService,
  OrganizationInviteLinkView,
} from "@bitwarden/organization-invite-link";
import { DialogService } from "@bitwarden/react-components";

import { OrganizationMembersService } from "../../../app/admin-console/organizations/members/services/organization-members-service/organization-members.service";
import { renderWithServices } from "../../billing/billing-test-utils";

import { InviteLinkCalloutDialog, InviteLinkCalloutDialogResult } from "./bulk-dialogs";
import { MemberDialogResult } from "./edit-member-dialog";
import { INVITE_LINK_CALLOUT_DISMISSED_KEY, useInviteLinkCallout } from "./use-invite-link-callout";

const openInviteDialog = jest.fn();
jest.mock("./use-member-dialogs", () => ({ useMemberDialogs: () => ({ openInviteDialog }) }));

/** Port of `invite-link-callout.service.spec.ts` (the Angular `InviteLinkCalloutService`). */
describe("useInviteLinkCallout", () => {
  const userId = Utils.newGuid() as UserId;
  const originUrl = "/organizations/org-1/vault";
  let accountService: FakeAccountService;
  let stateProvider: FakeStateProvider;
  let configService: MockProxy<ConfigService>;
  let organizationMembersService: MockProxy<OrganizationMembersService>;
  let organizationMetadataService: MockProxy<OrganizationMetadataServiceAbstraction>;
  let organizationInviteLinkService: MockProxy<OrganizationInviteLinkService>;
  let dialogService: MockProxy<DialogService>;
  let navigate: jest.Mock;

  const mockBillingMetadata = {
    organizationOccupiedSeats: 5,
    isOnSecretsManagerStandalone: false,
  } as OrganizationBillingMetadataResponse;

  const createOrganization = (overrides: Partial<Organization> = {}): Organization =>
    ({
      id: Utils.newGuid() as OrganizationId,
      canManageUsers: true,
      useInviteLinks: true,
      ...overrides,
    }) as Organization;

  const stubDialogClosed = (result: unknown) =>
    dialogService.open.mockReturnValue({ closed: of(result) } as never);

  function renderCallout() {
    let callout!: ReturnType<typeof useInviteLinkCallout>;
    function Probe() {
      callout = useInviteLinkCallout();
      return null;
    }
    const rendered = renderWithServices(
      createElement(Probe),
      [
        [AccountService, accountService],
        [StateProvider, stateProvider],
        [ConfigService, configService],
        [OrganizationMembersService, organizationMembersService],
        [OrganizationMetadataServiceAbstraction, organizationMetadataService],
        [OrganizationInviteLinkService, organizationInviteLinkService],
        [DialogService, dialogService],
      ],
      {},
      {},
      { createHref: () => `#${originUrl}` },
    );
    navigate = rendered.navigate;
    return callout;
  }

  beforeEach(() => {
    accountService = mockAccountServiceWith(userId);
    stateProvider = new FakeStateProvider(accountService);
    configService = mock<ConfigService>();
    configService.getFeatureFlag.mockResolvedValue(true);
    openInviteDialog.mockReset().mockResolvedValue(MemberDialogResult.Saved);
    organizationMembersService = mock<OrganizationMembersService>();
    organizationMembersService.loadUsers.mockResolvedValue([]);
    organizationMetadataService = mock<OrganizationMetadataServiceAbstraction>();
    organizationMetadataService.getOrganizationMetadata$.mockReturnValue(of(mockBillingMetadata));
    organizationInviteLinkService = mock<OrganizationInviteLinkService>();
    organizationInviteLinkService.inviteLink$.mockReturnValue(of(undefined));
    dialogService = mock<DialogService>();
  });

  it("isDismissed$ is false for an organization with no dismissal state", async () => {
    const callout = renderCallout();

    await expect(
      firstValueFrom(callout.isDismissed$(Utils.newGuid() as OrganizationId)),
    ).resolves.toBe(false);
  });

  it("isDismissed$ is true after dismiss(orgId)", async () => {
    const callout = renderCallout();
    const orgId = Utils.newGuid() as OrganizationId;

    await callout.dismiss(orgId);

    await expect(firstValueFrom(callout.isDismissed$(orgId))).resolves.toBe(true);
  });

  it("dismiss() is idempotent", async () => {
    const callout = renderCallout();
    const orgId = Utils.newGuid() as OrganizationId;

    await callout.dismiss(orgId);
    await callout.dismiss(orgId);

    await expect(
      firstValueFrom(stateProvider.getUser(userId, INVITE_LINK_CALLOUT_DISMISSED_KEY).state$),
    ).resolves.toEqual([orgId]);
  });

  it("showIfEligible() does nothing when the admin cannot manage users", async () => {
    await renderCallout().showIfEligible(createOrganization({ canManageUsers: false }));

    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it("showIfEligible() does nothing when the organization does not use invite links", async () => {
    await renderCallout().showIfEligible(createOrganization({ useInviteLinks: false }));

    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it("showIfEligible() does nothing when the organization was already dismissed", async () => {
    const callout = renderCallout();
    const organization = createOrganization();
    await callout.dismiss(organization.id);

    await callout.showIfEligible(organization);

    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it("showIfEligible() does nothing when the feature flag is off", async () => {
    configService.getFeatureFlag.mockResolvedValue(false);

    await renderCallout().showIfEligible(createOrganization());

    expect(dialogService.open).not.toHaveBeenCalled();
  });

  it("showIfEligible() opens the splash and dismisses it when the admin skips", async () => {
    const callout = renderCallout();
    const organization = createOrganization();
    stubDialogClosed(InviteLinkCalloutDialogResult.Skip);

    await callout.showIfEligible(organization);

    expect(dialogService.open).toHaveBeenCalledWith(InviteLinkCalloutDialog, {
      disableClose: true,
    });
    await expect(firstValueFrom(callout.isDismissed$(organization.id))).resolves.toBe(true);
    expect(openInviteDialog).not.toHaveBeenCalled();
    expect(navigate).not.toHaveBeenCalled();
  });

  it("showIfEligible() skips the splash and dismisses for good when an invite link exists", async () => {
    const callout = renderCallout();
    const organization = createOrganization();
    organizationInviteLinkService.inviteLink$.mockReturnValue(
      of(Object.assign(new OrganizationInviteLinkView({} as never), { id: "link-1" })),
    );

    await callout.showIfEligible(organization);

    expect(dialogService.open).not.toHaveBeenCalled();
    await expect(firstValueFrom(callout.isDismissed$(organization.id))).resolves.toBe(true);
  });

  it("showIfEligible() runs the guided invite on 'show me how' and returns to the origin page", async () => {
    const callout = renderCallout();
    const organization = createOrganization();
    stubDialogClosed(InviteLinkCalloutDialogResult.ShowMeHow);

    await callout.showIfEligible(organization);

    expect(dialogService.open).toHaveBeenCalledTimes(1);
    await expect(firstValueFrom(callout.isDismissed$(organization.id))).resolves.toBe(true);
    expect(navigate).toHaveBeenNthCalledWith(1, ["organizations", organization.id, "members"]);
    expect(organizationMetadataService.getOrganizationMetadata$).toHaveBeenCalledWith(
      organization.id,
    );
    expect(organizationMembersService.loadUsers).toHaveBeenCalledWith(organization);
    expect(openInviteDialog).toHaveBeenCalledWith(organization, mockBillingMetadata, [], true);
    expect(navigate).toHaveBeenLastCalledWith(originUrl);
  });
});
