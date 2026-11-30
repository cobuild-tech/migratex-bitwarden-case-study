import { screen } from "@testing-library/react";
import { ComponentType, createElement, ReactNode } from "react";
import { of } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { PasswordStrengthServiceAbstraction } from "@bitwarden/common/tools/password-strength";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { SyncService } from "@bitwarden/common/vault/abstractions/sync/sync.service.abstraction";
import { DialogService } from "@bitwarden/react-components";
import { LogService } from "@bitwarden/logging";
import { CipherFormConfigService, PasswordRepromptService } from "@bitwarden/vault";

import { cipherData } from "../../app/dirt/reports/pages/reports-ciphers.mock";

import {
  ExposedPasswordsReportPage,
  InactiveTwoFactorReportPage,
  ReusedPasswordsReportPage,
  UnsecuredWebsitesReportPage,
  WeakPasswordsReportPage,
} from "./personal-cipher-reports";
import { breadcrumbItems, renderReport } from "./report-test-utils";

// The React item dialog is covered in libs/vault; these pages only need the openers to exist.
jest.mock("../vault/web-vault-item-dialog", () => ({
  useWebVaultDialogs: () => ({
    item: { open: jest.fn() },
    reprompt: { showPasswordPrompt: jest.fn() },
  }),
}));

jest.mock("../web-header", () => ({
  WebHeader: ({
    title,
    breadcrumbs,
    children,
  }: {
    title?: ReactNode;
    breadcrumbs?: ReactNode;
    children?: ReactNode;
  }) => createElement("bit-header", null, breadcrumbs, title, children),
}));
jest.mock("@bitwarden/vault/react/vault-icon", () => ({
  ...jest.requireActual("@bitwarden/vault/react/vault-icon"),
  VaultIcon: () => null,
}));

const ID_TWO = "Can Be Edited id ending 2";
const ID_THREE = "Can Be Edited id ending 3";

/**
 * Ported from exposed-, weak-, reused-, unsecured-websites- and inactive-two-factor-report
 * component specs. Each report gets the same five page-level scenarios.
 */
type Case = {
  spec: string;
  Page: ComponentType;
  titleKey: string;
  route: string;
  canEditTitle: string;
  expected: string[];
};

const cases: Case[] = [
  {
    spec: "ExposedPasswordsReportComponent",
    Page: ExposedPasswordsReportPage,
    titleKey: "exposedPasswordsReport",
    route: "exposed-passwords-report",
    canEditTitle:
      'should get only ciphers with exposed passwords that the user has "Can Edit" access to',
    expected: [ID_TWO, ID_THREE],
  },
  {
    spec: "WeakPasswordsReportComponent",
    Page: WeakPasswordsReportPage,
    titleKey: "weakPasswordsReport",
    route: "weak-passwords-report",
    canEditTitle:
      'should get only ciphers with weak passwords that the user has "Can Edit" access to',
    expected: [ID_TWO, ID_THREE],
  },
  {
    spec: "ReusedPasswordsReportComponent",
    Page: ReusedPasswordsReportPage,
    titleKey: "reusedPasswordsReport",
    route: "reused-passwords-report",
    canEditTitle: 'should get ciphers with reused passwords that the user has "Can Edit" access to',
    expected: [ID_TWO, ID_THREE],
  },
  {
    spec: "UnsecuredWebsitesReportComponent",
    Page: UnsecuredWebsitesReportPage,
    titleKey: "unsecuredWebsitesReport",
    route: "unsecured-websites-report",
    canEditTitle: 'should get only unsecured ciphers that the user has "Can Edit" access to',
    expected: [ID_TWO, ID_THREE],
  },
  {
    spec: "InactiveTwoFactorReportComponent",
    Page: InactiveTwoFactorReportPage,
    titleKey: "inactive2faReport",
    route: "inactive-two-factor-report",
    canEditTitle:
      'should get only ciphers with domains in the 2fa directory that they have "Can Edit" access to',
    expected: ["Can Be Edited id ending 4", "Can Be Edited id ending 5"],
  },
];

describe.each(cases)("$spec (React page)", ({ Page, titleKey, canEditTitle, expected }) => {
  let fullSync: jest.Mock;
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn(async () => ({
      status: 200,
      json: async () => [
        [
          "101domain",
          {
            domain: "101domain.com",
            documentation:
              "https://help.101domain.com/account-management/account-security/enabling-disabling-two-factor-verification",
          },
        ],
        [
          "123formbuilder",
          {
            domain: "123formbuilder.com",
            documentation: "https://www.123formbuilder.com/docs/multi-factor-authentication-login",
          },
        ],
      ],
    })) as unknown as typeof fetch;
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  function setup(vfo1 = false) {
    fullSync = jest.fn(async () => undefined);
    const services = new Map<unknown, unknown>([
      [AccountService, { activeAccount$: of({ id: "user" }) }],
      [CipherService, { getAllDecrypted: jest.fn(async () => cipherData) }],
      [OrganizationService, { organizations$: () => of([]) }],
      [SyncService, { fullSync }],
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
    return renderReport(<Page />, services, { vfo1 });
  }

  it("should initialize component", async () => {
    setup();
    expect(screen.getAllByText(titleKey).length).toBeGreaterThan(0);
    await screen.findByText(expected[0]);
  });

  it("should render a header breadcrumb that navigates back to the reports home page", async () => {
    const { container } = setup();
    await screen.findByText(expected[0]);
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(1);
    // Angular renders an <a> whose href the hash router resolves (`#/...` in the app).
    expect(crumbs[0].tagName).toBe("A");
    expect(crumbs[0].getAttribute("href")).toBe("#/reports");
  });

  it(canEditTitle, async () => {
    setup();
    await screen.findByText(expected[0]);
    const names = Array.from(document.querySelectorAll("a[title^='editItemWithName']")).map(
      (a) => a.textContent,
    );
    expect(names).toEqual(expected);
    expect(screen.queryByText("Cannot Be Edited")).toBeNull();
  });

  it("should call fullSync method of syncService", async () => {
    setup();
    await screen.findByText(expected[0]);
    expect(fullSync).toHaveBeenCalledWith(false);
  });

  it("should render the current page breadcrumb when the VFO1 feature flag is enabled", async () => {
    const { container } = setup(true);
    await screen.findByText(expected[0]);
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(2);
    expect(crumbs[1].textContent?.trim()).toBe(titleKey);
  });
});
