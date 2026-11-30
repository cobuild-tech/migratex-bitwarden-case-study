import { of } from "rxjs";

import { Organization } from "@bitwarden/common/admin-console/models/domain/organization";
import { VerificationWithSecret } from "@bitwarden/common/auth/types/verification";

import { openUserVerificationDialog } from "../../auth/user-verification-dialog";

import { AccountRecoveryTrustDialog } from "./account-recovery-trust-dialog";
import { enrollAccountRecovery, EnrollAccountRecoveryDeps } from "./enroll-account-recovery";

jest.mock("../../auth/user-verification-dialog", () => ({
  openUserVerificationDialog: jest.fn(),
}));

const openVerification = openUserVerificationDialog as jest.MockedFunction<
  typeof openUserVerificationDialog
>;

const organization = { id: "org-1", name: "Acme", userId: "org-user-1" } as Organization;
const secret = { type: 0, secret: "hunter2" } as unknown as VerificationWithSecret;

function setup(options: { trusted?: boolean } = {}) {
  // `undefined` is a real case (the trust dialog was dismissed), so no destructuring default.
  const trusted = "trusted" in options ? options.trusted : true;
  const request = { masterPasswordHash: "hash" } as Record<string, unknown>;
  const deps = {
    dialogs: { open: jest.fn().mockReturnValue({ closed: of(trusted) }) },
    toast: { showToast: jest.fn() },
    i18n: { t: jest.fn((key: string) => key) },
    sync: { fullSync: jest.fn().mockResolvedValue(true) },
    log: { error: jest.fn() },
    userVerification: { buildRequest: jest.fn().mockResolvedValue(request) },
    resetPassword: { buildRecoveryKey: jest.fn().mockResolvedValue("recovery-key") },
    organizationUserApi: {
      putOrganizationUserResetPasswordEnrollment: jest.fn().mockResolvedValue(undefined),
    },
    organizationApi: { getKeys: jest.fn().mockResolvedValue({ publicKey: "AQID" }) },
    key: { userKey$: jest.fn().mockReturnValue(of({})) },
    account: { activeAccount$: of({ id: "user-1" }) },
  };
  return { deps, request, typed: deps as unknown as EnrollAccountRecoveryDeps };
}

/** Runs the dialog's custom verification function the way the dialog would. */
function verificationRunsThen(result: { userAction: "confirm" | "cancel"; success: boolean }) {
  let verificationError: unknown;
  openVerification.mockImplementation(async (_dialogs, options) => {
    const type = options?.verificationType;
    if (result.userAction === "confirm" && typeof type === "object") {
      try {
        await type.verificationFn(secret);
      } catch (e) {
        verificationError = e;
        return { userAction: "cancel", verificationSuccess: false };
      }
    }
    return { userAction: result.userAction, verificationSuccess: result.success };
  });
  return () => verificationError;
}

describe("enrollAccountRecovery", () => {
  afterEach(() => openVerification.mockReset());

  it("opens user verification with the enrollment title and warning", async () => {
    verificationRunsThen({ userAction: "cancel", success: false });
    const { typed, deps } = setup();

    await enrollAccountRecovery(typed, organization);

    expect(openVerification).toHaveBeenCalledWith(
      deps.dialogs,
      expect.objectContaining({
        title: "enrollAccountRecovery",
        calloutOptions: { text: "resetPasswordEnrollmentWarning", type: "warning" },
      }),
    );
    expect(deps.toast.showToast).not.toHaveBeenCalled();
    expect(deps.sync.fullSync).not.toHaveBeenCalled();
  });

  it("asks to trust the organization key, enrolls, toasts and syncs", async () => {
    verificationRunsThen({ userAction: "confirm", success: true });
    const { typed, deps, request } = setup();

    await enrollAccountRecovery(typed, organization);

    expect(deps.userVerification.buildRequest).toHaveBeenCalledWith(secret);
    const [component, config] = deps.dialogs.open.mock.calls[0];
    expect(component).toBe(AccountRecoveryTrustDialog);
    expect(config.data.name).toBe("Acme");
    expect(config.data.orgId).toBe("org-1");
    expect(Array.from(config.data.publicKey as Uint8Array)).toEqual([1, 2, 3]);
    expect(deps.resetPassword.buildRecoveryKey).toHaveBeenCalledWith("org-1", expect.anything(), [
      config.data.publicKey,
    ]);
    expect(
      deps.organizationUserApi.putOrganizationUserResetPasswordEnrollment,
    ).toHaveBeenCalledWith("org-1", "org-user-1", request);
    expect(request.resetPasswordKey).toBe("recovery-key");
    expect(deps.toast.showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "enrollPasswordResetSuccess",
    });
    expect(deps.sync.fullSync).toHaveBeenCalledWith(true);
  });

  it.each([false, undefined])(
    "aborts without enrolling when the organization is not trusted (%s)",
    async (trusted) => {
      const error = verificationRunsThen({ userAction: "confirm", success: true });
      const { typed, deps } = setup({ trusted });

      await enrollAccountRecovery(typed, organization);

      expect(String(error())).toContain("Organization not trusted");
      expect(
        deps.organizationUserApi.putOrganizationUserResetPasswordEnrollment,
      ).not.toHaveBeenCalled();
      expect(deps.toast.showToast).not.toHaveBeenCalled();
    },
  );

  it("does not toast when verification did not succeed", async () => {
    verificationRunsThen({ userAction: "confirm", success: false });
    const { typed, deps } = setup();

    await enrollAccountRecovery(typed, organization);

    expect(deps.toast.showToast).not.toHaveBeenCalled();
  });

  it("logs a sync failure after enrolling", async () => {
    verificationRunsThen({ userAction: "confirm", success: true });
    const { typed, deps } = setup();
    const failure = new Error("sync");
    deps.sync.fullSync.mockRejectedValue(failure);

    await enrollAccountRecovery(typed, organization);

    expect(deps.log.error).toHaveBeenCalledWith(failure);
  });
});
