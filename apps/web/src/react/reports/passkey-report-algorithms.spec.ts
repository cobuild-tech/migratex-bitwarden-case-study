import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView } from "@bitwarden/common/vault/models/view/cipher.view";

import {
  applyPasskeyDialogResult,
  evaluatePasskeyCipher,
  getPasskeyServiceMatch,
  PasskeyCipherRow,
  PasskeyServiceEntry,
  processPasskeyCiphers,
  toPasskeyDirectory,
} from "./passkey-report-algorithms";

/**
 * Ported from passkey-report.service.spec.ts. `PasskeyReportService` is component-provided, so its
 * logic lives in these functions. `loadPasskeyDirectory` = `toPasskeyDirectory(await
 * api.getPasskeyDirectory(userId))`; `buildPasskeyCipherRow` is folded into `evaluatePasskeyCipher`.
 */
describe("PasskeyReportService (passkey-report-algorithms)", () => {
  const passkeyServices = new Map<string, PasskeyServiceEntry>([
    [
      "example.com",
      {
        instructions: "https://example.com/setup",
        supportsPasskeyLogin: true,
        supportsPasskeyMfa: false,
      },
    ],
    ["test.com", { instructions: "", supportsPasskeyLogin: false, supportsPasskeyMfa: true }],
  ]);

  function createCipherView({
    id = "test-id",
    type = CipherType.Login,
    login = {},
    isDeleted = false,
    edit = true,
    viewPassword = true,
  }: Record<string, unknown> = {}): CipherView {
    return {
      id,
      type,
      login: { hasUris: true, hasFido2Credentials: false, uris: [], ...(login as object) },
      isDeleted,
      edit,
      viewPassword,
    } as unknown as CipherView;
  }

  describe("loadPasskeyDirectory", () => {
    const load = async (entries: unknown[]) => {
      const api = { getPasskeyDirectory: jest.fn(async () => entries) };
      return toPasskeyDirectory((await api.getPasskeyDirectory()) as never);
    };

    it("should fetch and return a map of passkey services", async () => {
      const result = await load([
        {
          domainName: "example.com",
          instructions: "https://example.com/setup",
          supportsPasskeyLogin: true,
          supportsPasskeyMfa: false,
        },
        {
          domainName: "test.com",
          instructions: "",
          supportsPasskeyLogin: false,
          supportsPasskeyMfa: true,
        },
      ]);
      expect(result.size).toBe(2);
      expect(result.get("example.com")?.supportsPasskeyLogin).toBe(true);
      expect(result.get("test.com")?.supportsPasskeyMfa).toBe(true);
    });

    it("should filter out entries with null domainName", async () => {
      const result = await load([
        {
          domainName: "example.com",
          instructions: "https://example.com/setup",
          supportsPasskeyLogin: true,
          supportsPasskeyMfa: false,
        },
        {
          domainName: null,
          instructions: "",
          supportsPasskeyLogin: false,
          supportsPasskeyMfa: true,
        },
      ]);
      expect(result.size).toBe(1);
      expect(result.has("example.com")).toBe(true);
    });

    it("should return empty map when no entries exist", async () => {
      expect((await load([])).size).toBe(0);
    });
  });

  describe("processCiphers", () => {
    it("should return rows for matching ciphers", () => {
      const rows = processPasskeyCiphers(
        [
          createCipherView({ id: "1", login: { uris: [{ uri: "https://example.com" }] } }),
          createCipherView({ id: "2", login: { uris: [{ uri: "https://nomatch.com" }] } }),
        ],
        passkeyServices,
      );
      expect(rows.length).toBe(1);
      expect(rows[0].cipher.id).toBe("1");
    });

    it("should return empty array when no ciphers match", () => {
      const ciphers = [
        createCipherView({ id: "1", login: { uris: [{ uri: "https://nomatch.com" }] } }),
      ];
      expect(processPasskeyCiphers(ciphers, passkeyServices).length).toBe(0);
    });

    it("should return empty array with empty directory", () => {
      const ciphers = [
        createCipherView({ id: "1", login: { uris: [{ uri: "https://example.com" }] } }),
      ];
      expect(processPasskeyCiphers(ciphers, new Map()).length).toBe(0);
    });
  });

  describe("getPasskeyServiceMatch", () => {
    const match = (overrides: Record<string, unknown>) =>
      getPasskeyServiceMatch(createCipherView({ id: "1", ...overrides }), passkeyServices);

    it("should return match for a matching cipher", () => {
      const result = match({ login: { uris: [{ uri: "https://example.com" }] } });
      expect(result).not.toBeNull();
      expect(result!.instructions).toBe("https://example.com/setup");
    });

    it("should return null for non-login ciphers", () => {
      expect(
        match({ type: CipherType.SecureNote, login: { uris: [{ uri: "https://example.com" }] } }),
      ).toBeNull();
    });

    it("should return null for ciphers without URIs", () => {
      expect(match({ login: { hasUris: false, uris: [] } })).toBeNull();
    });

    it("should return null for ciphers with fido2 credentials", () => {
      expect(
        match({ login: { hasFido2Credentials: true, uris: [{ uri: "https://example.com" }] } }),
      ).toBeNull();
    });

    it("should return null for deleted ciphers", () => {
      expect(
        match({ isDeleted: true, login: { uris: [{ uri: "https://example.com" }] } }),
      ).toBeNull();
    });

    it("should return null for ciphers without viewPassword", () => {
      expect(
        match({ viewPassword: false, login: { uris: [{ uri: "https://example.com" }] } }),
      ).toBeNull();
    });

    it("should match URIs with www prefix stripped", () => {
      expect(match({ login: { uris: [{ uri: "https://www.example.com/login" }] } })).not.toBeNull();
    });

    it("should check all URIs and match if any matches", () => {
      expect(
        match({
          login: {
            uris: [{ uri: "https://nomatch.com" }, { uri: "https://example.com/dashboard" }],
          },
        }),
      ).not.toBeNull();
    });

    it("should skip URIs that are null or empty", () => {
      expect(
        match({ login: { uris: [{ uri: null }, { uri: "" }, { uri: "https://example.com" }] } }),
      ).not.toBeNull();
    });

    it("should return null for non-matching URIs", () => {
      expect(match({ login: { uris: [{ uri: "https://nomatch.com" }] } })).toBeNull();
    });
  });

  describe("evaluateCipher", () => {
    it("should return a row for a matching cipher", () => {
      const row = evaluatePasskeyCipher(
        createCipherView({ id: "1", login: { uris: [{ uri: "https://example.com" }] } }),
        passkeyServices,
      );
      expect(row).not.toBeNull();
      expect(row!.cipher.id).toBe("1");
      expect(row!.instructions).toBe("https://example.com/setup");
    });

    it("should return null for a non-matching cipher", () => {
      const cipher = createCipherView({
        id: "1",
        login: { uris: [{ uri: "https://nomatch.com" }] },
      });
      expect(evaluatePasskeyCipher(cipher, passkeyServices)).toBeNull();
    });
  });

  describe("buildPasskeyCipherRow", () => {
    const build = (instructions: string) =>
      evaluatePasskeyCipher(
        createCipherView({ id: "1", login: { uris: [{ uri: "https://entry.com" }] } }),
        new Map([
          ["entry.com", { instructions, supportsPasskeyLogin: true, supportsPasskeyMfa: false }],
        ]),
      )!;

    it("should map instructions to undefined when empty string", () => {
      expect(build("").instructions).toBeUndefined();
    });

    it("should preserve non-empty instructions", () => {
      expect(build("https://example.com/setup").instructions).toBe("https://example.com/setup");
    });
  });

  describe("applyDialogResult", () => {
    const existingRows: PasskeyCipherRow[] = [
      {
        cipher: { id: "cipher-1" } as CipherView,
        instructions: "https://example.com/setup",
        supportsPasskeyLogin: true,
        supportsPasskeyMfa: false,
      },
      {
        cipher: { id: "cipher-2" } as CipherView,
        instructions: undefined,
        supportsPasskeyLogin: false,
        supportsPasskeyMfa: true,
      },
    ];
    const original = { id: "cipher-1" } as CipherView;

    it("should remove cipher when action is deleted", () => {
      const result = applyPasskeyDialogResult(existingRows, "deleted", original, passkeyServices);
      expect(result.length).toBe(1);
      expect(result[0].cipher.id).toBe("cipher-2");
    });

    it("should not mutate original array on delete", () => {
      applyPasskeyDialogResult(existingRows, "deleted", original, passkeyServices);
      expect(existingRows.length).toBe(2);
    });

    it("should replace cipher when action is saved and cipher still matches", () => {
      const updatedServices = new Map<string, PasskeyServiceEntry>([
        [
          "example.com",
          {
            instructions: "https://example.com/updated",
            supportsPasskeyLogin: true,
            supportsPasskeyMfa: true,
          },
        ],
      ]);
      const updated = createCipherView({
        id: "cipher-1",
        login: { uris: [{ uri: "https://example.com" }] },
      });
      const result = applyPasskeyDialogResult(
        existingRows,
        "saved",
        original,
        updatedServices,
        updated,
      );
      expect(result.length).toBe(2);
      expect(result[0].cipher.id).toBe("cipher-1");
      expect(result[0].instructions).toBe("https://example.com/updated");
    });

    it("should remove cipher when action is saved but cipher no longer matches", () => {
      const updated = createCipherView({
        id: "cipher-1",
        login: { uris: [{ uri: "https://nomatch.com" }] },
      });
      const result = applyPasskeyDialogResult(
        existingRows,
        "saved",
        original,
        passkeyServices,
        updated,
      );
      expect(result.length).toBe(1);
      expect(result[0].cipher.id).toBe("cipher-2");
    });

    it("should return copy of rows when action is saved but no updatedCipherView provided", () => {
      const result = applyPasskeyDialogResult(existingRows, "saved", original, passkeyServices);
      expect(result.length).toBe(2);
      expect(result).not.toBe(existingRows);
    });
  });
});
