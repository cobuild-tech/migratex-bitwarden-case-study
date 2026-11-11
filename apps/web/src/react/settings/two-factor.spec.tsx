import { TwoFactorProviderType } from "@bitwarden/common/auth/enums/two-factor-provider-type";

import {
  findNextAvailableWebAuthnKeyId,
  formatRecoveryCode,
  padYubiKey,
  providerDialogTitle,
  verifyApiCall,
} from "./two-factor";

describe("two-factor characterization helpers", () => {
  it("formats recovery codes in uppercase groups of four", () => {
    expect(formatRecoveryCode("abcd1234ef")).toBe("ABCD 1234 EF");
    expect(formatRecoveryCode(null)).toBe("");
  });

  it("gap-fills WebAuthn credential ids", () => {
    expect(findNextAvailableWebAuthnKeyId(new Set([1, 3]))).toBe(2);
    expect(findNextAvailableWebAuthnKeyId(new Set([1, 2]))).toBe(3);
  });

  it("masks YubiKey ids to 44 characters", () => {
    expect(padYubiKey("abc")).toHaveLength(44);
    expect(padYubiKey(null)).toBeNull();
  });

  it.each([
    [-1, "recoveryCodeTitle"],
    [TwoFactorProviderType.Duo, "Duo"],
    [TwoFactorProviderType.OrganizationDuo, "Duo"],
    [TwoFactorProviderType.Email, "emailTitle"],
    [TwoFactorProviderType.WebAuthn, "webAuthnTitle"],
    [TwoFactorProviderType.Authenticator, "authenticatorAppTitle"],
    [TwoFactorProviderType.Yubikey, "Yubikey"],
  ])("maps provider %s to its verification-dialog subtitle", (provider, title) => {
    expect(providerDialogTitle(provider as TwoFactorProviderType)).toBe(title);
  });

  it("rejects unknown verification provider types", () => {
    expect(() => providerDialogTitle(999 as TwoFactorProviderType)).toThrow(
      "Unknown two-factor type: 999",
    );
  });
});

describe("two-factor verification dispatch", () => {
  const request = { masterPasswordHash: "hash" };
  const service = () => ({
    getTwoFactorRecover: jest.fn().mockResolvedValue({ kind: "recovery" }),
    getTwoFactorDuo: jest.fn().mockResolvedValue({ kind: "duo" }),
    getTwoFactorOrganizationDuo: jest.fn().mockResolvedValue({ kind: "organization-duo" }),
    getTwoFactorEmail: jest.fn().mockResolvedValue({ kind: "email" }),
    getTwoFactorWebAuthn: jest.fn().mockResolvedValue({ kind: "webauthn" }),
    getTwoFactorAuthenticator: jest.fn().mockResolvedValue({ kind: "authenticator" }),
    getTwoFactorYubiKey: jest.fn().mockResolvedValue({ kind: "yubikey" }),
  });

  it.each([
    [-1, "getTwoFactorRecover"],
    [TwoFactorProviderType.Duo, "getTwoFactorDuo"],
    [TwoFactorProviderType.Email, "getTwoFactorEmail"],
    [TwoFactorProviderType.WebAuthn, "getTwoFactorWebAuthn"],
    [TwoFactorProviderType.Authenticator, "getTwoFactorAuthenticator"],
    [TwoFactorProviderType.Yubikey, "getTwoFactorYubiKey"],
  ] as const)("calls the provider endpoint for type %s", async (type, method) => {
    const twoFactor = service();
    await verifyApiCall(
      twoFactor as never,
      { type: type as TwoFactorProviderType },
      request as never,
    );
    expect(twoFactor[method]).toHaveBeenCalledWith(request);
  });

  it("uses the organization Duo endpoint when an organization id is present", async () => {
    const twoFactor = service();
    await verifyApiCall(
      twoFactor as never,
      { type: TwoFactorProviderType.OrganizationDuo, organizationId: "org-1" },
      request as never,
    );
    expect(twoFactor.getTwoFactorOrganizationDuo).toHaveBeenCalledWith("org-1", request);
    expect(twoFactor.getTwoFactorDuo).not.toHaveBeenCalled();
  });
});
