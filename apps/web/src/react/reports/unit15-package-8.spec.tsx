import { screen } from "@testing-library/react";
import { ComponentType } from "react";
import { of } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService } from "@bitwarden/components";
import { LogService } from "@bitwarden/logging";
import { CipherFormConfigService, PasswordRepromptService } from "@bitwarden/vault";

import { cipherData } from "../../app/dirt/reports/pages/reports-ciphers.mock";

import {
  ExposedPasswordsReportPage,
  ReusedPasswordsReportPage,
  UnsecuredWebsitesReportPage,
  WeakPasswordsReportPage,
} from "./personal-cipher-reports";
import { renderReport, reportI18n } from "./report-test-utils";

// VaultIcon (u32 b3) resolves its own services; these parity tests only read the row text.
jest.mock("@bitwarden/vault/react/vault-icon", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-icon"),
  VaultIcon: () => null,
}));

// The React item dialog is covered in libs/vault; these pages only need the openers to exist.
jest.mock("../vault/web-vault-item-dialog", () => ({
  useWebVaultDialogs: () => ({
    item: { open: jest.fn() },
    reprompt: { showPasswordPrompt: jest.fn() },
  }),
}));

/**
 * Parity found in Unit 15 package 8 browser QA (React vs Angular baseline on Vaultwarden).
 */

// Plain cipher objects carrying the CipherView getters the Angular spread drops.
const ciphersWithGetters = cipherData.map((cipher) => ({
  ...cipher,
  subTitle: `sub ${cipher.name}`,
  hasAttachments: true,
}));

// Translates "vault"/"vaults" to a distinct value, so a translated argument is detectable.
const i18n = {
  ...reportI18n,
  t: (key: string, p1?: string | number, p2?: string | number) =>
    key === "vault" || key === "vaults" ? `T(${key})` : reportI18n.t(key, p1, p2),
};

function setup(Page: ComponentType) {
  const services = new Map<unknown, unknown>([
    [AccountService, { activeAccount$: of({ id: "user" }) }],
    [CipherService, { getAllDecrypted: jest.fn(async () => ciphersWithGetters) }],
    [OrganizationService, { organizations$: () => of([]) }],
    [SyncService, { fullSync: jest.fn(async () => undefined) }],
    [PasswordRepromptService, { showPasswordPrompt: jest.fn() }],
    [CipherFormConfigService, { buildConfig: jest.fn() }],
    [DialogService, {}],
    [LogService, { error: jest.fn(), warning: jest.fn(), info: jest.fn() }],
    [AuditService, { passwordLeaked: jest.fn(async () => 1234) }],
    [
      PasswordStrengthServiceAbstraction,
      { getPasswordStrength: jest.fn(() => ({ password: "123", score: 0 })) },
    ],
  ]);
  return renderReport(<Page />, services, { i18n });
}

describe("Unit 15 package 8 parity", () => {
  it.each([
    ["weak", WeakPasswordsReportPage],
    ["exposed", ExposedPasswordsReportPage],
  ])(
    "the %s report shows no subtitle or attachment icon (Angular's spread rows drop the getters)",
    async (_name, Page) => {
      setup(Page);
      await screen.findByText("Can Be Edited id ending 2");
      expect(screen.queryByText(/^sub /)).toBeNull();
      expect(document.querySelector(".bwi-paperclip")).toBeNull();
    },
  );

  it.each([
    ["reused", ReusedPasswordsReportPage],
    ["unsecured websites", UnsecuredWebsitesReportPage],
  ])("the %s report keeps the subtitle and attachment icon", async (_name, Page) => {
    setup(Page);
    expect(await screen.findByText("sub Can Be Edited id ending 2")).toBeTruthy();
    expect(document.querySelector(".bwi-paperclip")).not.toBeNull();
  });

  it("passes the vault word to the found description untranslated, like Angular's vaultMsg", async () => {
    setup(WeakPasswordsReportPage);
    await screen.findByText("Can Be Edited id ending 2");
    expect(screen.getByText(/^weakPasswordsFoundReportDesc:/).textContent).toBe(
      "weakPasswordsFoundReportDesc:2:vault",
    );
    expect(screen.queryByText(/T\(vault/)).toBeNull();
  });
});
