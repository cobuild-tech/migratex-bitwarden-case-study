import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import {
  findExposedPasswords,
  findInactiveTwoFactor,
  findReusedPasswords,
  findUnsecuredWebsites,
  findWeakPasswords,
  loadTwoFactorDirectory,
} from "./cipher-report-algorithms";

function cipher(
  id: string,
  password: string | null = "password",
  overrides: Record<string, unknown> = {},
): CipherView {
  return {
    id,
    name: id,
    type: CipherType.Login,
    edit: true,
    viewPassword: true,
    isDeleted: false,
    organizationId: null,
    login: { password, username: "person@example.com", hasUris: false, uris: [] },
    ...overrides,
  } as unknown as CipherView;
}

describe("Unit 15 cipher report algorithms", () => {
  it("finds every editable occurrence of a reused password", () => {
    const results = findReusedPasswords(
      [
        cipher("one", "same"),
        cipher("two", "same"),
        cipher("unique", "different"),
        cipher("hidden", "same", { viewPassword: false }),
        cipher("readonly", "same", { edit: false }),
      ],
      { organization: false },
    );
    expect(results.map((result) => result.id)).toEqual(["one", "two"]);
    expect(results.map((result) => result.reusedCount)).toEqual([2, 2]);
  });

  it("allows read-only candidates when an organization supplies manageability separately", () => {
    const results = findReusedPasswords(
      [cipher("one", "same"), cipher("readonly", "same", { edit: false })],
      { organization: true },
    );
    expect(results).toHaveLength(2);
  });

  it("passes username fragments to password strength and maps weak score badges", () => {
    const getPasswordStrength = jest.fn(() => ({ score: 2 }));
    const results = findWeakPasswords(
      [
        cipher("weak", "secret", {
          login: { password: "secret", username: "First.Last@example.com" },
        }),
      ],
      { organization: false },
      { getPasswordStrength } as unknown as PasswordStrengthServiceAbstraction,
    );
    expect(getPasswordStrength).toHaveBeenCalledWith("secret", null, ["first", "last"]);
    expect(results[0].reportValue).toEqual({
      label: "weak",
      badgeVariant: "warning",
      sortOrder: 3,
    });
  });

  it("omits strong passwords and null strength results", () => {
    const passwordStrength = {
      getPasswordStrength: jest
        .fn()
        .mockReturnValueOnce({ score: 4 })
        .mockReturnValueOnce({ score: null }),
    } as unknown as PasswordStrengthServiceAbstraction;
    expect(
      findWeakPasswords(
        [cipher("strong"), cipher("unknown")],
        { organization: false },
        passwordStrength,
      ),
    ).toEqual([]);
  });

  it("checks only eligible passwords for exposure and keeps positive results", async () => {
    const passwordLeaked = jest.fn(async (password: string) => {
      if (password === "leaked") {
        return 42;
      }
      if (password === "widely-leaked") {
        return 100;
      }
      return 0;
    });
    const results = await findExposedPasswords(
      [
        cipher("hit", "leaked"),
        cipher("first", "widely-leaked"),
        cipher("clean", "clean"),
        cipher("readonly", "leaked", { edit: false }),
      ],
      { organization: false },
      { passwordLeaked } as unknown as AuditService,
    );
    expect(results.map((result) => [result.id, result.exposedXTimes])).toEqual([
      ["first", 100],
      ["hit", 42],
    ]);
    expect(passwordLeaked).toHaveBeenCalledTimes(3);
  });

  it("matches only editable login URIs beginning with unsecured HTTP", () => {
    const login = (uri: string) => ({ password: "pw", hasUris: true, uris: [{ uri }] });
    const results = findUnsecuredWebsites(
      [
        cipher("http", "pw", { login: login("http://example.com") }),
        cipher("https", "pw", { login: login("https://example.com") }),
        cipher("upper", "pw", { login: login("HTTP://example.com") }),
        cipher("readonly", "pw", { edit: false, login: login("http://example.com") }),
      ],
      { organization: false },
    );
    expect(results.map((result) => result.id)).toEqual(["http"]);
  });

  it("loads primary and additional two-factor directory domains", async () => {
    const request = jest.fn(async () => ({
      status: 200,
      json: async () => [
        [
          "Example",
          {
            domain: "example.com",
            documentation: "https://help.example.com",
            "additional-domains": ["login.example.com"],
          },
        ],
        ["No docs", { domain: "ignored.example" }],
      ],
    }));
    const directory = await loadTwoFactorDirectory(request as unknown as typeof fetch);
    expect(directory.get("example.com")).toBe("https://help.example.com");
    expect(directory.get("login.example.com")).toBe("https://help.example.com");
    expect(directory.has("ignored.example")).toBe(false);
  });

  it("surfaces a directory API failure", async () => {
    const request = jest.fn(async () => ({ status: 503 }));
    await expect(loadTwoFactorDirectory(request as unknown as typeof fetch)).rejects.toThrow();
  });

  it("matches inactive two-factor ciphers by host or domain and attaches help links", () => {
    const services = new Map([
      ["login.example.com", "https://help.example.com"],
      ["another.com", "https://help.another.com"],
      ["nodocs.com", ""],
    ]);
    const login = (uri: string, totp: string | null = null) => ({
      password: "pw",
      totp,
      hasUris: true,
      uris: [{ uri }],
    });
    const results = findInactiveTwoFactor(
      [
        cipher("host", "pw", { login: login("https://www.login.example.com/path") }),
        cipher("domain", "pw", { login: login("https://account.another.com") }),
        cipher("enabled", "pw", { login: login("https://another.com", "secret") }),
        cipher("hidden", "pw", { viewPassword: false, login: login("https://another.com") }),
        cipher("no-docs", "pw", { login: login("https://nodocs.com") }),
      ],
      { organization: false },
      services,
    );
    expect(results.map((result) => [result.id, result.instructionsUrl])).toEqual([
      ["host", "https://help.example.com"],
      ["domain", "https://help.another.com"],
      // Angular flags any directory hit; an empty documentation link just shows no chip.
      ["no-docs", ""],
    ]);
  });
});

/**
 * Ported from inactive-two-factor-report.component.spec.ts `isInactive2faCipher`. Angular returns
 * `[doc, isInactive]`; `findInactiveTwoFactor` returns the flagged row with `instructionsUrl`.
 */
describe("isInactive2faCipher (findInactiveTwoFactor)", () => {
  const services = new Map([
    ["example.com", "https://example.com/2fa-doc"],
    ["sub.example.com", "https://sub.example.com/2fa-doc"],
  ]);
  function createCipherView({
    type = 1,
    login = {},
    isDeleted = false,
    edit = true,
    viewPassword = true,
  }: Record<string, unknown>): CipherView {
    return {
      id: "test-id",
      type,
      login: { totp: null, hasUris: true, uris: [], ...(login as object) },
      isDeleted,
      edit,
      viewPassword,
    } as unknown as CipherView;
  }
  const check = (c: CipherView): [string, boolean] => {
    const [row] = findInactiveTwoFactor([c], { organization: false }, services);
    return row ? [row.instructionsUrl ?? "", true] : ["", false];
  };
  const uris = (...values: string[]) => ({ uris: values.map((uri) => ({ uri })) });

  it("should return true and documentation for cipher with matching domain", () => {
    expect(check(createCipherView({ login: uris("https://example.com/login") }))).toEqual([
      "https://example.com/2fa-doc",
      true,
    ]);
  });

  it("should return true and documentation for cipher with matching host", () => {
    expect(check(createCipherView({ login: uris("https://sub.example.com/login") }))).toEqual([
      "https://sub.example.com/2fa-doc",
      true,
    ]);
  });

  it("should return false for cipher with non-matching domain or host", () => {
    expect(check(createCipherView({ login: uris("https://otherdomain.com/login") }))).toEqual([
      "",
      false,
    ]);
  });

  it("should return false if cipher type is not Login", () => {
    expect(check(createCipherView({ type: 2, login: uris("https://example.com/login") }))).toEqual([
      "",
      false,
    ]);
  });

  it("should return false if cipher has TOTP", () => {
    expect(
      check(
        createCipherView({ login: { totp: "some-totp", ...uris("https://example.com/login") } }),
      ),
    ).toEqual(["", false]);
  });

  it("should return false if cipher is deleted", () => {
    expect(
      check(createCipherView({ isDeleted: true, login: uris("https://example.com/login") })),
    ).toEqual(["", false]);
  });

  it("should return false if cipher does not have edit access and no organization", () => {
    expect(
      check(createCipherView({ edit: false, login: uris("https://example.com/login") })),
    ).toEqual(["", false]);
  });

  it("should return false if cipher does not have viewPassword", () => {
    expect(
      check(createCipherView({ viewPassword: false, login: uris("https://example.com/login") })),
    ).toEqual(["", false]);
  });

  it("should check all uris and return true if any matches domain or host", () => {
    expect(
      check(
        createCipherView({
          login: uris("https://otherdomain.com/login", "https://sub.example.com/dashboard"),
        }),
      ),
    ).toEqual(["https://sub.example.com/2fa-doc", true]);
  });

  it("should return false if uris array is empty", () => {
    expect(check(createCipherView({ login: { uris: [] } }))).toEqual(["", false]);
  });
});
