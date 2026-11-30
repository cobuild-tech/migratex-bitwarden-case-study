import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { forwardRef, ReactElement, useImperativeHandle } from "react";
import { BehaviorSubject, of } from "rxjs";

import { ApiService } from "@bitwarden/common/abstractions/api.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { OrganizationManagementPreferencesService } from "@bitwarden/common/admin-console/abstractions/organization-management-preferences/organization-management-preferences.service";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingAccountProfileStateService } from "@bitwarden/common/billing/abstractions/account/billing-account-profile-state.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import { LegacyCompatKeyService } from "@bitwarden/legacy-crypto";
import { DialogScope, DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";

import { EmergencyAccessService } from "../../app/auth/emergency-access";
import { EmergencyAccessStatusType } from "../../app/auth/emergency-access/enums/emergency-access-status-type";
import { EmergencyAccessType } from "../../app/auth/emergency-access/enums/emergency-access-type";
import {
  GranteeEmergencyAccess,
  GrantorEmergencyAccess,
} from "../../app/auth/emergency-access/models/emergency-access";

import {
  EmergencyAccessAddEditDialog,
  EmergencyAccessConfirmDialog,
  EmergencyAccessPage,
  EmergencyAccessTakeoverDialog,
  EmergencyAccessViewPage,
  EmergencyViewDialog,
  emergencyViewTitleKey,
  userName,
} from "./emergency-access";

type HostProps = {
  outputs?: Record<string, (value: unknown) => void>;
  onComponentRef?: (instance: unknown) => void;
};
const hostCalls: HostProps[] = [];
const fakeInputPassword = { submit: jest.fn() };
jest.mock("../auth/input-password", () => ({
  InputPassword: forwardRef(function MockInputPassword(props: Record<string, unknown>, ref) {
    hostCalls.push({ outputs: props as HostProps["outputs"] });
    useImperativeHandle(ref, () => fakeInputPassword);
    return null;
  }),
}));
jest.mock("../web-header", () => ({
  WebHeader: ({ children }: { children?: ReactElement }) => children ?? null,
}));
jest.mock("@bitwarden/vault/react/vault-icon", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-icon"),
  PremiumBadge: () => null,
  VaultIcon: () => null,
}));

const t = (key: string, ...args: unknown[]) =>
  [key, ...args.filter((arg) => arg != null && arg !== "")].join(":");

function grantee(overrides: Partial<GranteeEmergencyAccess> = {}) {
  return Object.assign(new GranteeEmergencyAccess(), {
    id: "ea-1",
    granteeId: "grantee-1",
    name: "Alice",
    email: "alice@example.com",
    type: EmergencyAccessType.View,
    status: EmergencyAccessStatusType.Invited,
    waitTimeDays: 7,
    avatarColor: null,
    ...overrides,
  });
}

function grantor(overrides: Partial<GrantorEmergencyAccess> = {}) {
  return Object.assign(new GrantorEmergencyAccess(), {
    id: "ea-2",
    grantorId: "grantor-1",
    name: "Bob",
    email: "bob@example.com",
    type: EmergencyAccessType.Takeover,
    status: EmergencyAccessStatusType.Confirmed,
    waitTimeDays: 14,
    avatarColor: null,
    ...overrides,
  });
}

function createContext({
  trusted = [] as GranteeEmergencyAccess[],
  granted = [] as GrantorEmergencyAccess[],
  premium = true,
  owner = false,
  autoConfirm = false as boolean | null,
} = {}) {
  const emergencyAccess = {
    getEmergencyAccessTrusted: jest.fn().mockResolvedValue(trusted),
    getEmergencyAccessGranted: jest.fn().mockResolvedValue(granted),
    getEmergencyAccess: jest.fn(),
    invite: jest.fn().mockResolvedValue(undefined),
    update: jest.fn().mockResolvedValue(undefined),
    reinvite: jest.fn().mockResolvedValue(undefined),
    confirm: jest.fn().mockResolvedValue(undefined),
    delete: jest.fn().mockResolvedValue(undefined),
    requestAccess: jest.fn().mockResolvedValue(undefined),
    approve: jest.fn().mockResolvedValue(undefined),
    reject: jest.fn().mockResolvedValue(undefined),
    takeover: jest.fn().mockResolvedValue(undefined),
    getGrantorPolicies: jest.fn().mockResolvedValue([]),
    getViewOnlyCiphers: jest.fn().mockResolvedValue([]),
  };
  const dialogs = {
    open: jest.fn(() => ({ closed: of(undefined) })),
    openSimpleDialog: jest.fn().mockResolvedValue(true),
  };
  const toast = { showToast: jest.fn() };
  const log = { error: jest.fn() };
  const premium$ = new BehaviorSubject(premium);
  const preferences = {
    autoConfirmFingerPrints: {
      state$: of(autoConfirm),
      set: jest.fn().mockResolvedValue(undefined),
    },
  };
  const services = new Map<unknown, unknown>([
    [I18nService, { t }],
    [AccountService, { activeAccount$: of({ id: "user-1", email: "me@example.com" }) }],
    [EmergencyAccessService, emergencyAccess],
    [OrganizationService, { organizations$: jest.fn(() => of([{ isOwner: owner }])) }],
    [BillingAccountProfileStateService, { hasPremiumFromAnySource$: jest.fn(() => premium$) }],
    [OrganizationManagementPreferencesService, preferences],
    [ApiService, { getUserPublicKey: jest.fn().mockResolvedValue({ publicKey: "AAAA" }) }],
    [ConfigService, { getFeatureFlag$: jest.fn(() => of(false)) }],
    [PolicyService, { masterPasswordPolicyOptions$: jest.fn(() => of({ minLength: 12 })) }],
    [LegacyCompatKeyService, { getFingerprint: jest.fn().mockResolvedValue(["a", "b", "c"]) }],
    [DialogService, dialogs],
    [ToastService, toast],
    [LogService, log],
  ]);
  const locator: ServiceLocator = {
    get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
    getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
      (services.get(token) ?? null) as T | null,
  };
  const navigate = jest.fn().mockResolvedValue(true);
  return {
    locator,
    navigate,
    services,
    emergencyAccess,
    dialogs,
    toast,
    log,
    preferences,
    premium$,
  };
}

type Context = ReturnType<typeof createContext>;

function renderWith(ui: ReactElement, context: Context, params: Record<string, string> = {}) {
  render(
    <ServicesProvider locator={context.locator}>
      <NavigationProvider
        navigation={{ navigate: context.navigate, params$: of(params), queryParams$: of({}) }}
      >
        {ui}
      </NavigationProvider>
    </ServicesProvider>,
  );
  return context;
}

function inDialog(ui: ReactElement, data: unknown) {
  const close = jest.fn().mockResolvedValue({ closed: true });
  const ref = { close, disableClose: false, isDrawer: false, ariaModal: true };
  return {
    close,
    ui: (
      <DialogScope dialogRef={ref as never} data={data}>
        {ui}
      </DialogScope>
    ),
  };
}

function menuItem(label: string) {
  const item = screen
    .getAllByText(label)
    .map((el) => el.closest("button"))
    .find((button) => button?.closest("[role=menu]") != null);
  if (!item) throw new Error(`Menu item not found: ${label}`);
  return item;
}

function isDisabled(label: string) {
  return screen.getByText(label).closest("button")!.getAttribute("aria-disabled") === "true";
}

async function openMenu(rowText: string) {
  const row = (await screen.findByText(rowText)).closest("tr")!;
  fireEvent.click(
    row.querySelector("button[aria-label='options']") ?? row.querySelector("button")!,
  );
}

beforeEach(() => {
  hostCalls.length = 0;
  fakeInputPassword.submit.mockReset();
});

describe("userName", () => {
  it("matches UserNamePipe", () => {
    expect(userName(null)).toBeNull();
    expect(userName({})).toBeNull();
    expect(userName({ name: " ", email: "e" })).toBe("e");
    expect(userName({ name: "N", email: "e" })).toBe("N");
  });
});

describe("EmergencyAccessPage", () => {
  it("shows the spinner, then empty states, the owner warning and a disabled invite without premium", async () => {
    const context = createContext({ premium: false, owner: true });
    renderWith(<EmergencyAccessPage />, context);
    expect(await screen.findByText("noTrustedContacts")).toBeTruthy();
    expect(screen.getByText("noGrantedAccess")).toBeTruthy();
    expect(screen.getByText("emergencyAccessOwnerWarning")).toBeTruthy();
    expect(isDisabled("addEmergencyContact")).toBe(true);
  });

  it("renders status and access badges for both tables", async () => {
    const context = createContext({
      trusted: [
        grantee({ status: EmergencyAccessStatusType.Accepted }),
        grantee({
          id: "ea-3",
          email: "c@example.com",
          name: "",
          status: EmergencyAccessStatusType.RecoveryApproved,
          type: EmergencyAccessType.Takeover,
        }),
      ],
      granted: [grantor({ status: EmergencyAccessStatusType.RecoveryInitiated })],
    });
    renderWith(<EmergencyAccessPage />, context);
    expect(await screen.findByText("alice@example.com")).toBeTruthy();
    expect(screen.getByText("needsConfirmation")).toBeTruthy();
    expect(screen.getAllByText("emergencyAccessRecoveryApproved")).toHaveLength(1);
    expect(screen.getByText("emergencyAccessRecoveryInitiated")).toBeTruthy();
    expect(screen.getAllByText("takeover").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Alice").length).toBeGreaterThan(0);
  });

  it("opens the add dialog with read-only data and reloads after save", async () => {
    const context = createContext();
    context.dialogs.open.mockReturnValueOnce({ closed: of("saved") } as never);
    renderWith(<EmergencyAccessPage />, context);
    await screen.findByText("noTrustedContacts");
    await waitFor(() => expect(isDisabled("addEmergencyContact")).toBe(false));
    fireEvent.click(screen.getByText("addEmergencyContact"));
    await waitFor(() =>
      expect(context.dialogs.open).toHaveBeenCalledWith(EmergencyAccessAddEditDialog, {
        data: { name: null, emergencyAccessId: undefined, readOnly: false },
      }),
    );
    await waitFor(() =>
      expect(context.emergencyAccess.getEmergencyAccessTrusted).toHaveBeenCalledTimes(2),
    );
  });

  it("removes a contact after the edit dialog reports deleted", async () => {
    const contact = grantee();
    const context = createContext({ trusted: [contact] });
    context.dialogs.open.mockReturnValueOnce({ closed: of("deleted") } as never);
    renderWith(<EmergencyAccessPage />, context);
    fireEvent.click(await screen.findByText("alice@example.com"));
    await waitFor(() => expect(context.emergencyAccess.delete).toHaveBeenCalledWith("ea-1"));
    expect(context.dialogs.openSimpleDialog).toHaveBeenCalledWith({
      title: "Alice",
      content: { key: "removeUserConfirmation" },
      type: "warning",
    });
    expect(await screen.findByText("noTrustedContacts")).toBeTruthy();
    expect(context.toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "removedUserId:Alice" }),
    );
  });

  it("keeps the contact when removal is declined", async () => {
    const context = createContext({ trusted: [grantee()] });
    context.dialogs.openSimpleDialog.mockResolvedValue(false);
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("remove"));
    await waitFor(() => expect(context.dialogs.openSimpleDialog).toHaveBeenCalled());
    expect(context.emergencyAccess.delete).not.toHaveBeenCalled();
  });

  it("reinvites an invited contact", async () => {
    const context = createContext({ trusted: [grantee()] });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("resendInvitation"));
    await waitFor(() =>
      expect(context.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "hasBeenReinvited:alice@example.com" }),
      ),
    );
    expect(context.emergencyAccess.reinvite).toHaveBeenCalledWith("ea-1");
  });

  it("confirms through the fingerprint dialog and marks the contact confirmed", async () => {
    const context = createContext({
      trusted: [grantee({ status: EmergencyAccessStatusType.Accepted })],
    });
    context.dialogs.open.mockReturnValueOnce({ closed: of("confirmed") } as never);
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("confirm"));
    await waitFor(() =>
      expect(context.emergencyAccess.confirm).toHaveBeenCalledWith(
        "ea-1",
        "grantee-1",
        expect.any(Uint8Array),
        "user-1",
      ),
    );
    expect(context.dialogs.open).toHaveBeenCalledWith(
      EmergencyAccessConfirmDialog,
      expect.objectContaining({
        data: expect.objectContaining({
          name: "Alice",
          emergencyAccessId: "ea-1",
          userId: "grantee-1",
        }),
      }),
    );
    await waitFor(() => expect(screen.queryByText("needsConfirmation")).toBeNull());
  });

  it("does not confirm when the fingerprint dialog is cancelled", async () => {
    const context = createContext({
      trusted: [grantee({ status: EmergencyAccessStatusType.Accepted })],
    });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("confirm"));
    await waitFor(() => expect(context.dialogs.open).toHaveBeenCalled());
    expect(context.emergencyAccess.confirm).not.toHaveBeenCalled();
  });

  it("auto-confirms without a dialog when fingerprints are auto-confirmed", async () => {
    const context = createContext({
      trusted: [grantee({ status: EmergencyAccessStatusType.Accepted })],
      autoConfirm: true,
    });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("confirm"));
    await waitFor(() => expect(context.emergencyAccess.confirm).toHaveBeenCalled());
    expect(context.dialogs.open).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(context.toast.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "hasBeenConfirmed:Alice" }),
      ),
    );
  });

  it("approves and rejects recovery requests in place", async () => {
    const contact = grantee({ status: EmergencyAccessStatusType.RecoveryInitiated });
    const context = createContext({ trusted: [contact] });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("alice@example.com");
    fireEvent.click(menuItem("approve"));
    await waitFor(() => expect(context.emergencyAccess.approve).toHaveBeenCalledWith("ea-1"));
    expect(context.dialogs.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        content: { key: "approveAccessConfirmation", placeholders: ["Alice", "view"] },
        acceptButtonText: { key: "approve" },
      }),
    );
    expect(await screen.findByText("emergencyAccessRecoveryApproved")).toBeTruthy();

    await openMenu("alice@example.com");
    fireEvent.click(menuItem("reject"));
    await waitFor(() => expect(context.emergencyAccess.reject).toHaveBeenCalledWith("ea-1"));
    await waitFor(() => expect(screen.queryByText("emergencyAccessRecoveryApproved")).toBeNull());
    expect(contact.status).toBe(EmergencyAccessStatusType.Confirmed);
  });

  it("requests access for a confirmed grantor", async () => {
    const context = createContext({ granted: [grantor()] });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("bob@example.com");
    fireEvent.click(menuItem("requestAccess"));
    await waitFor(() => expect(context.emergencyAccess.requestAccess).toHaveBeenCalledWith("ea-2"));
    expect(context.dialogs.openSimpleDialog).toHaveBeenCalledWith(
      expect.objectContaining({
        content: { key: "requestAccessConfirmation", placeholders: ["14"] },
      }),
    );
    expect(await screen.findByText("emergencyAccessRecoveryInitiated")).toBeTruthy();
  });

  it("opens takeover for approved takeover grants and toasts on done", async () => {
    const context = createContext({
      granted: [grantor({ status: EmergencyAccessStatusType.RecoveryApproved })],
    });
    context.dialogs.open.mockReturnValueOnce({ closed: of("done") } as never);
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("bob@example.com");
    expect(() => menuItem("view")).toThrow();
    fireEvent.click(menuItem("takeover"));
    await waitFor(() =>
      expect(context.dialogs.open).toHaveBeenCalledWith(EmergencyAccessTakeoverDialog, {
        data: { grantorName: "Bob", grantorEmail: "bob@example.com", emergencyAccessId: "ea-2" },
      }),
    );
    await waitFor(() =>
      expect(context.toast.showToast).toHaveBeenCalledWith({
        variant: "success",
        title: "",
        message: "passwordResetFor:Bob",
      }),
    );
  });

  it("navigates to the view page for approved view grants", async () => {
    const context = createContext({
      granted: [
        grantor({
          status: EmergencyAccessStatusType.RecoveryApproved,
          type: EmergencyAccessType.View,
        }),
      ],
    });
    renderWith(<EmergencyAccessPage />, context);
    await openMenu("bob@example.com");
    fireEvent.click(menuItem("view"));
    expect(context.navigate).toHaveBeenCalledWith("/settings/emergency-access/ea-2");
  });
});

describe("EmergencyAccessAddEditDialog", () => {
  it("invites with the default 7-day wait time", async () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessAddEditDialog />, {
      name: null,
      emergencyAccessId: undefined,
      readOnly: false,
    });
    renderWith(dialog.ui, context);
    expect(screen.getByText("inviteEmergencyContact")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/email/), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByText("save"));
    await waitFor(() =>
      expect(context.emergencyAccess.invite).toHaveBeenCalledWith(
        "new@example.com",
        EmergencyAccessType.View,
        7,
      ),
    );
    expect(dialog.close).toHaveBeenCalledWith("saved");
  });

  it("does not submit an invalid email", async () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessAddEditDialog />, {
      name: null,
      emergencyAccessId: undefined,
      readOnly: false,
    });
    renderWith(dialog.ui, context);
    fireEvent.change(screen.getByLabelText(/email/), { target: { value: "nope" } });
    fireEvent.click(screen.getByText("save"));
    await act(async () => {});
    expect(context.emergencyAccess.invite).not.toHaveBeenCalled();
    expect(dialog.close).not.toHaveBeenCalled();
  });

  it("loads and updates an existing contact, and can request deletion", async () => {
    const context = createContext();
    context.emergencyAccess.getEmergencyAccess.mockResolvedValue({
      email: "alice@example.com",
      waitTimeDays: 30,
      type: EmergencyAccessType.Takeover,
    });
    const dialog = inDialog(<EmergencyAccessAddEditDialog />, {
      name: "Alice",
      emergencyAccessId: "ea-1",
      readOnly: false,
    });
    renderWith(dialog.ui, context);
    expect(screen.getByText("editEmergencyContact")).toBeTruthy();
    expect(screen.queryByText("inviteEmergencyContactDesc")).toBeNull();
    await waitFor(() =>
      expect(context.emergencyAccess.getEmergencyAccess).toHaveBeenCalledWith("ea-1"),
    );
    await act(async () => {});
    fireEvent.click(screen.getByText("save"));
    await waitFor(() =>
      expect(context.emergencyAccess.update).toHaveBeenCalledWith(
        "ea-1",
        EmergencyAccessType.Takeover,
        30,
      ),
    );
    expect(context.toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ message: "editedUserId:Alice" }),
    );
    fireEvent.click(screen.getByLabelText("delete"));
    await waitFor(() => expect(dialog.close).toHaveBeenCalledWith("deleted"));
  });

  it("ignores params.readOnly, as the Angular component does (quirk)", () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessAddEditDialog />, {
      name: null,
      emergencyAccessId: undefined,
      readOnly: true,
    });
    renderWith(dialog.ui, context);
    expect(isDisabled("save")).toBe(false);
  });
});

describe("EmergencyAccessConfirmDialog", () => {
  it("shows the fingerprint and stores don't-ask-again before confirming", async () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessConfirmDialog />, {
      name: "Alice",
      userId: "grantee-1",
      emergencyAccessId: "ea-1",
      publicKey: new Uint8Array([1]),
    });
    renderWith(dialog.ui, context);
    expect(await screen.findByText("a-b-c")).toBeTruthy();
    fireEvent.click(document.querySelector("input[type=checkbox]")!);
    fireEvent.click(screen.getByText("confirm"));
    await waitFor(() => expect(dialog.close).toHaveBeenCalledWith("confirmed"));
    expect(context.preferences.autoConfirmFingerPrints.set).toHaveBeenCalledWith(true);
  });
});

describe("EmergencyAccessTakeoverDialog", () => {
  const data = { grantorName: "Bob", grantorEmail: "bob@example.com", emergencyAccessId: "ea-2" };

  it("submits the hosted password form and closes with done", async () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessTakeoverDialog />, data);
    renderWith(dialog.ui, context);
    await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByText("save"));
    expect(fakeInputPassword.submit).toHaveBeenCalled();

    const outputs = hostCalls[hostCalls.length - 1].outputs!;
    await act(async () => outputs.onPasswordFormSubmit({ newPassword: "pw" }));
    expect(context.emergencyAccess.takeover).toHaveBeenCalledWith(
      "ea-2",
      "pw",
      "bob@example.com",
      "user-1",
    );
    expect(dialog.close).toHaveBeenCalledWith("done");
  });

  it("still closes with done after a failed takeover, with an error toast", async () => {
    const context = createContext();
    context.emergencyAccess.takeover.mockRejectedValue(new Error("x"));
    const dialog = inDialog(<EmergencyAccessTakeoverDialog />, data);
    renderWith(dialog.ui, context);
    await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));
    const outputs = hostCalls[hostCalls.length - 1].outputs!;
    await act(async () => outputs.onPasswordFormSubmit({ newPassword: "pw" }));
    expect(context.toast.showToast).toHaveBeenCalledWith({
      variant: "error",
      title: "errorOccurred",
      message: "unexpectedError",
    });
    expect(dialog.close).toHaveBeenCalledWith("done");
  });

  it("disables save while the child form is submitting", async () => {
    const context = createContext();
    const dialog = inDialog(<EmergencyAccessTakeoverDialog />, data);
    renderWith(dialog.ui, context);
    await waitFor(() => expect(hostCalls.length).toBeGreaterThan(0));
    act(() => hostCalls[hostCalls.length - 1].outputs!.isSubmitting(true));
    expect(isDisabled("save")).toBe(true);
  });
});

describe("EmergencyAccessViewPage", () => {
  it("lists the grantor's ciphers and opens the view dialog", async () => {
    const context = createContext();
    const cipher = Object.assign(new CipherView(), {
      id: "c1",
      name: "GitHub",
      type: CipherType.Login,
    });
    context.emergencyAccess.getViewOnlyCiphers.mockResolvedValue([cipher]);
    renderWith(<EmergencyAccessViewPage />, context, { id: "ea-2" });
    fireEvent.click(await screen.findByText("GitHub"));
    expect(context.emergencyAccess.getViewOnlyCiphers).toHaveBeenCalledWith("ea-2", "user-1");
    expect(context.dialogs.open).toHaveBeenCalledWith(EmergencyViewDialog, {
      data: { cipher, emergencyAccessId: "ea-2" },
    });
  });
});

describe("emergencyViewTitleKey", () => {
  it("matches updateTitle", () => {
    expect(emergencyViewTitleKey(CipherType.Login)).toBe("viewItemHeaderLogin");
    expect(emergencyViewTitleKey(CipherType.SecureNote)).toBe("viewItemHeaderNote");
    expect(emergencyViewTitleKey(CipherType.SecureNote, true)).toBe("viewItemHeaderSecureNote");
    expect(emergencyViewTitleKey(CipherType.DriversLicense)).toBe("viewItemHeaderLicense");
  });
});
