import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, throwError } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { OrganizationDomainsService } from "@bitwarden/common/admin-console/abstractions/organization-domain/organization-domains.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationUserType } from "@bitwarden/common/admin-console/enums";
import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ProductTierType } from "@bitwarden/common/billing/enums";
import { EventCollectionService } from "@bitwarden/common/dirt/event-logs";
import { FeatureFlag } from "@bitwarden/common/enums/feature-flag.enum";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DefaultServerSettingsService } from "@bitwarden/common/platform/services/default-server-settings.service";
import { DialogScope, ToastService } from "@bitwarden/react-components";
import {
  OrganizationInviteLinkService,
  OrganizationInviteLinkView,
} from "@bitwarden/organization-invite-link";

import { GroupApiService } from "../../../app/admin-console/organizations/core";
import { MemberActionsService } from "../../../app/admin-console/organizations/members/services/member-actions/member-actions.service";
import { renderWithServices } from "../../billing/billing-test-utils";

import {
  ByLinkTab,
  ByLinkTabTour,
  InviteMembersDialog,
  InviteMembersDialogParams,
  InviteMembersFormValues,
  inviteRequestPermissions,
  parseInviteLinkDomains,
} from "./invite-members-dialog";
import { MemberDialogResult } from "./edit-member-dialog";

const organizationId = "00000000-0000-0000-0000-000000000001" as never;
const userId = "00000000-0000-0000-0000-000000000002" as never;

function makeLink(supportsConfirmation = true): OrganizationInviteLinkView {
  return Object.assign(new OrganizationInviteLinkView({} as never), {
    id: "link-1",
    organizationId,
    allowedDomains: ["example.com"],
    supportsConfirmation,
    creationDate: "2025-01-15T10:30:00Z",
    url: "https://vault.bitwarden.com/#/join/org-1",
  });
}

function setupLink({
  link,
  autoConfirm = true,
  verifiedDomains = [] as string[],
  domainsError,
  confirmationError,
}: {
  link?: OrganizationInviteLinkView;
  autoConfirm?: boolean;
  verifiedDomains?: string[];
  domainsError?: unknown;
  confirmationError?: unknown;
} = {}) {
  const link$ = new BehaviorSubject<OrganizationInviteLinkView | undefined>(link);
  const service = {
    inviteLink$: jest.fn().mockReturnValue(link$.asObservable()),
    create: jest.fn().mockResolvedValue(undefined),
    updateAllowedDomains: jest.fn().mockResolvedValue(undefined),
    setInviteConfirmation: confirmationError
      ? jest.fn().mockRejectedValue(confirmationError)
      : jest.fn().mockResolvedValue(undefined),
    refresh: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const verifiedDomains$ = jest
    .fn()
    .mockReturnValue(domainsError ? throwError(() => domainsError) : of(verifiedDomains));
  const showError = jest.fn();
  const logError = jest.fn();
  const copyToClipboard = jest.fn();
  const collect = jest.fn().mockResolvedValue(undefined);
  const showToast = jest.fn();
  const getFeatureFlag$ = jest.fn().mockReturnValue(of(autoConfirm));
  renderWithServices(createElement(ByLinkTab, { organizationId }), [
    [AccountService, { activeAccount$: of({ id: userId }) }],
    [OrganizationInviteLinkService, service],
    [OrganizationDomainsService, { verifiedDomains$ }],
    [ToastService, { showToast }],
    [LogService, { error: logError }],
    [PlatformUtilsService, { isSelfHost: () => false, copyToClipboard }],
    [EventCollectionService, { collect }],
    [DefaultServerSettingsService, { isEmailVerificationDisabled$: of(false) }],
    [
      ConfigService,
      {
        getFeatureFlag$,
      },
    ],
    [ValidationService, { showError }],
  ]);
  return {
    link$,
    service,
    verifiedDomains$,
    showError,
    logError,
    copyToClipboard,
    collect,
    showToast,
    getFeatureFlag$,
  };
}

function linkField(testId: string) {
  return screen.getByTestId(testId) as HTMLInputElement;
}

describe("invite helpers", () => {
  it("parses domains and clears permissions for non-custom roles", () => {
    expect(parseInviteLinkDomains(" example.com, , other.com ")).toEqual([
      "example.com",
      "other.com",
    ]);
    const values = {
      type: OrganizationUserType.User,
      permissions: { manageUsers: true },
    } as InviteMembersFormValues;
    expect(inviteRequestPermissions(values).manageUsers).toBeFalsy();
  });

  it("copies every custom permission except the parent-only checkbox", () => {
    const values = {
      type: OrganizationUserType.Custom,
      permissions: {
        manageAllCollections: true,
        createNewCollections: true,
        editAnyCollection: true,
        deleteAnyCollection: true,
        accessEventLogs: true,
        accessImportExport: true,
        accessReports: true,
        manageGroups: true,
        manageSso: true,
        managePolicies: true,
        manageUsers: true,
        manageResetPassword: true,
        manageAccessRules: true,
        manageRotation: true,
      },
    } as InviteMembersFormValues;
    const permissions = inviteRequestPermissions(values);
    expect(permissions.manageUsers).toBe(true);
    expect(permissions.manageRotation).toBe(true);
    expect(
      (permissions as unknown as { manageAllCollections?: boolean }).manageAllCollections,
    ).toBe(undefined);
  });
});

describe("ByLinkTab", () => {
  it("prefills verified domains only when no link exists", async () => {
    const { verifiedDomains$ } = setupLink({ verifiedDomains: ["example.com", "other.com"] });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com, other.com"));
    expect(verifiedDomains$).toHaveBeenCalledWith(userId, organizationId);
  });

  it("keeps the dialog usable when verified-domain prefill fails", async () => {
    const { logError } = setupLink({ domainsError: new Error("404") });
    await waitFor(() => expect(logError).toHaveBeenCalled());
    expect(linkField("allowedDomains").value).toBe("");
  });

  it("uses an existing link without requesting verified domains", async () => {
    const { verifiedDomains$ } = setupLink({ link: makeLink() });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com"));
    expect(verifiedDomains$).not.toHaveBeenCalled();
    expect(linkField("inviteLink").value).toContain("#/join/");
  });

  it("creates a first link with the feature-gated confirmation setting", async () => {
    const { service } = setupLink({ autoConfirm: true });
    fireEvent.change(linkField("allowedDomains"), { target: { value: "acme.com, acme.eu" } });
    fireEvent.click(screen.getByTestId("saveDomains").closest("button")!);
    await waitFor(() =>
      expect(service.create).toHaveBeenCalledWith(
        userId,
        organizationId,
        ["acme.com", "acme.eu"],
        true,
      ),
    );
  });

  it("updates only domains for an existing link", async () => {
    const { service } = setupLink({ link: makeLink(false) });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com"));
    fireEvent.change(linkField("allowedDomains"), { target: { value: "acme.com" } });
    fireEvent.click(screen.getByTestId("saveDomains").closest("button")!);
    await waitFor(() =>
      expect(service.updateAllowedDomains).toHaveBeenCalledWith(userId, organizationId, [
        "acme.com",
      ]),
    );
    expect(service.create).not.toHaveBeenCalled();
  });

  it("rejects comma-only domains before calling the service", async () => {
    const { service } = setupLink();
    fireEvent.change(linkField("allowedDomains"), { target: { value: " , , " } });
    const save = screen.getByTestId("saveDomains").closest("button")!;
    expect(save.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(save);
    await act(async () => undefined);
    expect(service.create).not.toHaveBeenCalled();
    expect(service.updateAllowedDomains).not.toHaveBeenCalled();
  });

  it("syncs the admin-confirmation switch from the server even with unsaved domain edits", async () => {
    const { link$ } = setupLink({ link: makeLink(true), autoConfirm: true });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com"));
    fireEvent.change(linkField("allowedDomains"), { target: { value: "edited.com" } });
    act(() => link$.next(makeLink(false)));
    await waitFor(() =>
      expect((document.querySelector("bit-switch input") as HTMLInputElement).checked).toBe(true),
    );
    expect(linkField("allowedDomains").value).toBe("edited.com");
  });

  it("disables copy while allowed domains have unsaved edits", async () => {
    setupLink({ link: makeLink() });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com"));
    const copy = () => screen.getByLabelText("copyLink").closest("button")!;
    expect(copy().getAttribute("aria-disabled")).toBeNull();
    fireEvent.change(linkField("allowedDomains"), { target: { value: "edited.com" } });
    await waitFor(() => expect(copy().getAttribute("aria-disabled")).toBe("true"));
  });

  it("hides the link field when the link has no url", async () => {
    setupLink({ link: Object.assign(makeLink(), { url: "" }) });
    await waitFor(() => expect(linkField("allowedDomains").value).toBe("example.com"));
    expect(screen.queryByTestId("inviteLink")).toBeNull();
    expect(screen.queryByText("enterAllowedDomainsToGenerateInviteLink")).toBeNull();
  });

  it("saves the inverse admin-confirmation value and rolls back errors", async () => {
    const failure = new Error("server said no");
    const { service, showError, getFeatureFlag$ } = setupLink({
      link: makeLink(true),
      autoConfirm: true,
      confirmationError: failure,
    });
    expect(getFeatureFlag$).toHaveBeenCalledWith(FeatureFlag.InviteLinkAutoConfirm);
    const toggle = await waitFor(() => {
      const input = document.querySelector("bit-switch input");
      expect(input).toBeTruthy();
      return input as HTMLInputElement;
    });
    expect((toggle as HTMLInputElement).checked).toBe(false);
    fireEvent.click(toggle);
    await waitFor(() =>
      expect(service.setInviteConfirmation).toHaveBeenCalledWith(userId, organizationId, false),
    );
    await waitFor(() => expect((toggle as HTMLInputElement).checked).toBe(false));
    expect(showError).toHaveBeenCalledWith(failure);
  });

  it("hides admin confirmation when the flag is off", async () => {
    setupLink({ link: makeLink(), autoConfirm: false });
    await waitFor(() => expect(linkField("inviteLink")).toBeTruthy());
    expect(screen.queryByRole("switch")).toBeNull();
  });

  it("hides admin confirmation until a link exists", async () => {
    setupLink();
    await waitFor(() => expect(linkField("allowedDomains")).toBeTruthy());
    expect(document.querySelector("bit-switch input")).toBeNull();
  });

  it.each([
    [true, false],
    [false, true],
  ])(
    "renders admin confirmation from the link (supportsConfirmation %s → checked %s) without calling the server",
    async (supportsConfirmation, checked) => {
      const { service } = setupLink({ link: makeLink(supportsConfirmation) });
      await waitFor(() =>
        expect((document.querySelector("bit-switch input") as HTMLInputElement).checked).toBe(
          checked,
        ),
      );
      expect(service.setInviteConfirmation).not.toHaveBeenCalled();
    },
  );

  it("creates the first link without confirmation support when the flag is off", async () => {
    const { service } = setupLink({ autoConfirm: false });
    fireEvent.change(linkField("allowedDomains"), { target: { value: "example.com" } });
    fireEvent.click(screen.getByTestId("saveDomains").closest("button")!);
    await waitFor(() =>
      expect(service.create).toHaveBeenCalledWith(userId, organizationId, ["example.com"], false),
    );
  });

  it("reports a rejected save through the validation path", async () => {
    const { service, showError } = setupLink();
    const failure = new Error("At least one allowed domain is required.");
    service.create.mockRejectedValue(failure);
    fireEvent.change(linkField("allowedDomains"), { target: { value: "example.com" } });
    fireEvent.click(screen.getByTestId("saveDomains").closest("button")!);
    await waitFor(() => expect(showError).toHaveBeenCalledWith(failure));
  });

  it.each([
    [true, true, true],
    [false, true, false],
    [true, false, false],
  ])(
    "regenerates a link (supportsConfirmation %s, flag %s) with confirmation %s",
    async (supportsConfirmation, autoConfirm, expected) => {
      const { service } = setupLink({ link: makeLink(supportsConfirmation), autoConfirm });
      await waitFor(() => expect(linkField("inviteLink")).toBeTruthy());
      fireEvent.click(screen.getByLabelText("regenerateInviteLink"));
      await waitFor(() =>
        expect(service.refresh).toHaveBeenCalledWith(userId, organizationId, expected),
      );
    },
  );

  it("copies with telemetry and regenerates with the current confirmation flow", async () => {
    const { service, copyToClipboard, collect } = setupLink({ link: makeLink(false) });
    await waitFor(() => expect(linkField("inviteLink")).toBeTruthy());
    fireEvent.click(screen.getByLabelText("copyLink"));
    await waitFor(() => expect(copyToClipboard).toHaveBeenCalledWith(makeLink().url));
    expect(collect).toHaveBeenCalledWith(expect.anything(), undefined, false, organizationId);
    fireEvent.click(screen.getByLabelText("regenerateInviteLink"));
    await waitFor(() =>
      expect(service.refresh).toHaveBeenCalledWith(userId, organizationId, false),
    );
  });
});

function buildOrganization(overrides: Partial<Organization> = {}) {
  return {
    id: organizationId,
    seats: 100,
    productTierType: ProductTierType.Enterprise,
    useGroups: false,
    useInviteLinks: false,
    useCustomPermissions: true,
    useSecretsManager: false,
    usePam: false,
    canEditAnyCollection: true,
    permissions: { manageUsers: true },
    ...overrides,
  } as Organization;
}

function setupDialog(organization = buildOrganization()) {
  const ref = { close: jest.fn().mockResolvedValue(undefined) };
  const invite = jest.fn().mockResolvedValue({ success: true });
  const showToast = jest.fn();
  const params: InviteMembersDialogParams = {
    organizationId,
    isOnSecretsManagerStandalone: false,
    occupiedSeatCount: 0,
    allOrganizationUsers: [],
  };
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data: params },
      createElement(InviteMembersDialog),
    ),
    [
      [AccountService, { activeAccount$: of({ id: userId }) }],
      [OrganizationService, { organizations$: () => of([organization]) }],
      [CollectionAdminService, { collectionAdminViews$: () => of([]) }],
      [GroupApiService, { getAllDetails: jest.fn().mockResolvedValue([]) }],
      [MemberActionsService, { invite }],
      [ToastService, { showToast }],
      [
        ConfigService,
        {
          getFeatureFlag: jest.fn().mockResolvedValue(false),
          getFeatureFlag$: jest.fn().mockReturnValue(of(false)),
        },
      ],
    ],
  );
  return { ref, invite, showToast };
}

describe("InviteMembersDialog", () => {
  const emailInput = () => document.getElementById("emails") as HTMLInputElement;

  it.each([
    ["a@example.com, b@example.com", ["a@example.com", "b@example.com"]],
    ["a@example.com, b@example.com,", ["a@example.com", "b@example.com"]],
    [", a@example.com,, b@example.com , ", ["a@example.com", "b@example.com"]],
  ])("normalizes invite input %s", async (raw, expected) => {
    const { invite, ref } = setupDialog();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    fireEvent.change(emailInput(), { target: { value: raw } });
    fireEvent.click(screen.getByText("invite").closest("button")!);
    await waitFor(() => expect(invite).toHaveBeenCalled());
    expect(invite.mock.calls[0][1].emails).toEqual(expected);
    expect(ref.close).toHaveBeenCalledWith(MemberDialogResult.Saved);
  });

  it("does not invite comma-only input", async () => {
    const { invite } = setupDialog();
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    fireEvent.change(emailInput(), { target: { value: ",," } });
    fireEvent.submit(emailInput().closest("form")!);
    await act(async () => undefined);
    expect(invite).not.toHaveBeenCalled();
  });

  it("keeps the dialog open and shows the service error", async () => {
    const { invite, ref, showToast } = setupDialog();
    invite.mockResolvedValue({ success: false, error: "no seats" });
    await waitFor(() => expect(screen.queryByLabelText("loading")).toBeNull());
    fireEvent.change(emailInput(), { target: { value: "a@example.com" } });
    fireEvent.click(screen.getByText("invite").closest("button")!);
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({ variant: "error", message: "no seats" }),
    );
    expect(ref.close).not.toHaveBeenCalled();
  });
});

describe("ByLinkTabTour", () => {
  afterEach(() => jest.useRealTimers());

  it("renders inert example data and delays the first coach mark", () => {
    jest.useFakeTimers();
    const finished = jest.fn();
    renderWithServices(<ByLinkTabTour onFinished={finished} />, []);
    expect(document.querySelector("[inert]")).toBeTruthy();
    expect(linkField("allowedDomains").value).toContain("acme.com");
    expect(linkField("inviteLink").value).toContain("example");
    expect(screen.queryByText("setYourAllowedDomains")).toBeNull();
    act(() => jest.advanceTimersByTime(250));
    expect(screen.getByText("setYourAllowedDomains")).toBeTruthy();
  });

  it("advances, goes back, and finishes only after step three", async () => {
    jest.useFakeTimers();
    const finished = jest.fn();
    renderWithServices(<ByLinkTabTour onFinished={finished} />, []);
    act(() => jest.advanceTimersByTime(250));
    fireEvent.click(screen.getByText("next"));
    expect(await screen.findByText("adjustTheLink")).toBeTruthy();
    fireEvent.click(screen.getByText("back"));
    expect(await screen.findByText("setYourAllowedDomains")).toBeTruthy();
    fireEvent.click(screen.getByText("next"));
    fireEvent.click(await screen.findByText("next"));
    expect(await screen.findByText("shareTheLinkAnywhere")).toBeTruthy();
    expect(finished).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("finish"));
    expect(finished).toHaveBeenCalledTimes(1);
  });
});
