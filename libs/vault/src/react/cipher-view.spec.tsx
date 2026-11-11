import { act } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { BehaviorSubject, firstValueFrom, of, toArray, take } from "rxjs";

import { CollectionService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { CollectionView } from "@bitwarden/common/admin-console/models/collections";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { UserId } from "@bitwarden/common/types/guid";
import { ChangeLoginPasswordService } from "@bitwarden/common/vault/abstractions/change-login-password.service";
import { CipherRiskService } from "@bitwarden/common/vault/abstractions/cipher-risk.service";
import { CipherService } from "@bitwarden/common/vault/abstractions/cipher.service";
import { FolderService } from "@bitwarden/common/vault/abstractions/folder/folder.service.abstraction";
import { VaultSettingsService } from "@bitwarden/common/vault/abstractions/vault-settings/vault-settings.service";
import { CipherType } from "@bitwarden/common/vault/enums";
import { CipherView as CipherViewModel } from "@bitwarden/common/vault/models/view/cipher.view";
import { LoginView } from "@bitwarden/common/vault/models/view/login.view";
import { SecurityTaskType, TaskService } from "@bitwarden/common/vault/tasks";

import { CipherView } from "./cipher-view";
import {
  hadPendingChangePasswordTask$,
  passwordIsAtRisk$,
  resolvedCollections$,
  showChangePasswordLink,
} from "./cipher-view-data";
import { cipherViewTestServices } from "./cipher-view-test-services";
import { renderWithServices } from "./spec-kit";

const settle = () => act(async () => {});
const userId$ = of("test-user-id" as UserId);
const safe = { password_strength: 4, exposed_result: { type: "NotFound" }, reuse_count: 1 };
const weak = { password_strength: 2, exposed_result: { type: "NotFound" }, reuse_count: 1 };

function loginCipher(): CipherViewModel {
  const cipher = new CipherViewModel();
  cipher.id = "cipher-id";
  cipher.name = "Test Login";
  cipher.type = CipherType.Login;
  cipher.edit = true;
  cipher.organizationId = undefined;
  cipher.login = { password: "test-password" } as LoginView;
  return cipher;
}

describe("passwordIsAtRisk$ (React port of CipherViewComponent.passwordIsAtRisk)", () => {
  let premium$: BehaviorSubject<boolean>;
  let computeCipherRiskForUser: jest.Mock;
  const deps = () => ({
    billingAccountService: { hasPremiumFromAnySource$: () => premium$ },
    cipherRiskService: { computeCipherRiskForUser } as unknown as CipherRiskService,
    logService: { error: jest.fn() },
  });

  beforeEach(() => {
    premium$ = new BehaviorSubject(true);
    computeCipherRiskForUser = jest.fn().mockResolvedValue(safe);
  });

  const last = (cipher: CipherViewModel) =>
    firstValueFrom(passwordIsAtRisk$(deps(), userId$, cipher, false).pipe(take(2), toArray()));

  it.each([
    ["has no login password", (c: CipherViewModel) => (c.login = {} as LoginView)],
    ["is not editable", (c: CipherViewModel) => (c.edit = false)],
    ["is deleted", (c: CipherViewModel) => (c.deletedDate = new Date())],
    ["is organization-owned", (c: CipherViewModel) => (c.organizationId = "org-id")],
  ])("is false and skips the check when the cipher %s", async (_, change) => {
    const cipher = loginCipher();
    change(cipher);
    expect(await firstValueFrom(passwordIsAtRisk$(deps(), userId$, cipher, false))).toBe(false);
    expect(computeCipherRiskForUser).not.toHaveBeenCalled();
  });

  it("is false and skips the check when the user is not premium", async () => {
    premium$.next(false);
    expect(await firstValueFrom(passwordIsAtRisk$(deps(), userId$, loginCipher(), false))).toBe(
      false,
    );
    expect(computeCipherRiskForUser).not.toHaveBeenCalled();
  });

  it("starts false, then true for a weak password", async () => {
    computeCipherRiskForUser.mockResolvedValue(weak);
    expect(await last(loginCipher())).toEqual([false, true]);
    expect(computeCipherRiskForUser).toHaveBeenCalledWith("cipher-id", "test-user-id", true);
  });

  it("stays false for a strong, unexposed password", async () => {
    expect(await last(loginCipher())).toEqual([false, false]);
    expect(computeCipherRiskForUser).toHaveBeenCalled();
  });

  it("is false (and logs) when the risk check throws", async () => {
    computeCipherRiskForUser.mockRejectedValue(new Error("x"));
    const d = deps();
    const values = await firstValueFrom(
      passwordIsAtRisk$(d, userId$, loginCipher(), false).pipe(take(2), toArray()),
    );
    expect(values).toEqual([false, false]);
    expect(d.logService.error).toHaveBeenCalled();
  });
});

describe("showChangePasswordLink", () => {
  const base = {
    hideChangePasswordLink: false,
    hasLoginUri: true,
    hadPendingChangePasswordTask: false,
    passwordIsAtRisk: true,
    showAtRiskPasswordNotifications: true,
  };
  it("is false without a login URI", () => {
    expect(showChangePasswordLink({ ...base, hasLoginUri: false })).toBe(false);
  });
  it("is true when at risk and notifications are enabled", () => {
    expect(showChangePasswordLink(base)).toBe(true);
  });
  it("is false when at risk but notifications are disabled", () => {
    expect(showChangePasswordLink({ ...base, showAtRiskPasswordNotifications: false })).toBe(false);
  });
  it("a pending task wins over the notification setting", () => {
    expect(
      showChangePasswordLink({
        ...base,
        passwordIsAtRisk: false,
        showAtRiskPasswordNotifications: false,
        hadPendingChangePasswordTask: true,
      }),
    ).toBe(true);
  });
  it("is false when hidden by the host", () => {
    expect(showChangePasswordLink({ ...base, hideChangePasswordLink: true })).toBe(false);
  });
});

describe("hadPendingChangePasswordTask$", () => {
  const cipher = () => {
    const c = loginCipher();
    c.organizationId = "org-id";
    return c;
  };
  const deps = (stored: object, tasks: object[]) => ({
    cipherService: { ciphers$: () => of({ "cipher-id": stored }) } as unknown as CipherService,
    taskService: { pendingTasks$: () => of(tasks) } as unknown as TaskService,
    logService: { error: jest.fn() },
  });
  const task = { cipherId: "cipher-id", type: SecurityTaskType.UpdateAtRiskCredential };

  it("is true for an editable org login with a pending task", async () => {
    expect(
      await firstValueFrom(
        hadPendingChangePasswordTask$(
          deps({ edit: true, viewPassword: true }, [task]),
          userId$,
          cipher(),
        ),
      ),
    ).toBe(true);
  });
  it("is false without edit/viewPassword", async () => {
    expect(
      await firstValueFrom(
        hadPendingChangePasswordTask$(
          deps({ edit: true, viewPassword: false }, [task]),
          userId$,
          cipher(),
        ),
      ),
    ).toBe(false);
  });
  it("is false for personal ciphers", async () => {
    expect(
      await firstValueFrom(
        hadPendingChangePasswordTask$(
          deps({ edit: true, viewPassword: true }, [task]),
          userId$,
          loginCipher(),
        ),
      ),
    ).toBe(false);
  });
});

describe("resolvedCollections$", () => {
  it("prefers provided collections, else looks up the cipher's collectionIds", async () => {
    const provided = [{ id: "p" } as CollectionView];
    const decryptedCollections$ = jest.fn(() =>
      of([{ id: "c1" }, { id: "c2" }] as CollectionView[]),
    );
    const deps = { collectionService: { decryptedCollections$ } as unknown as CollectionService };
    const cipher = loginCipher();
    cipher.collectionIds = ["c2"];
    expect(await firstValueFrom(resolvedCollections$(deps, userId$, cipher, provided))).toBe(
      provided,
    );
    expect(await firstValueFrom(resolvedCollections$(deps, userId$, cipher, undefined))).toEqual([
      { id: "c2" },
    ]);
    expect(
      await firstValueFrom(resolvedCollections$(deps, of(null), cipher, undefined)),
    ).toBeUndefined();
  });
});

describe("CipherView (React port of CipherViewComponent)", () => {
  function services(overrides: { url?: string; risk?: object } = {}) {
    const env = cipherViewTestServices();
    const changeLoginPasswordService = {
      getChangePasswordUrl: jest.fn().mockResolvedValue(overrides.url ?? "https://example.com/pw"),
    };
    const launchUri = jest.fn();
    return {
      ...env,
      changeLoginPasswordService,
      launchUri,
      all: [
        ...env.services,
        [OrganizationService, { organizations$: () => of([]) }],
        [CollectionService, { decryptedCollections$: () => of([]) }],
        [FolderService, { getDecrypted$: () => of(undefined) }],
        [TaskService, { pendingTasks$: () => of([]) }],
        [CipherService, { ciphers$: () => of({}), updateLastLaunchedDate: jest.fn() }],
        [
          CipherRiskService,
          { computeCipherRiskForUser: jest.fn().mockResolvedValue(overrides.risk ?? safe) },
        ],
        [LogService, mock<LogService>()],
        [ChangeLoginPasswordService, changeLoginPasswordService],
        [VaultSettingsService, { showAtRiskPasswordNotifications$: of(true) }],
        [PlatformUtilsService, { launchUri, copyToClipboard: jest.fn() }],
      ] as Array<[unknown, unknown]>,
    };
  }

  it("renders no banner when the host provides none", async () => {
    const s = services();
    const cipher = new CipherViewModel();
    cipher.id = "cipher-id";
    renderWithServices(<CipherView cipher={cipher} />, s.all);
    await settle();
    expect(document.querySelector('[data-testid="test-banner"]')).toBeNull();
  });

  it("renders the host banner with the cipher provided directly", async () => {
    const s = services();
    const cipher = new CipherViewModel();
    cipher.id = "cipher-id";
    cipher.partial = true;
    const renderBanner = jest.fn(() => <div data-testid="test-banner" />);
    renderWithServices(<CipherView cipher={cipher} renderBanner={renderBanner} />, s.all);
    await settle();
    expect(document.querySelector('[data-testid="test-banner"]')).not.toBeNull();
    expect(renderBanner).toHaveBeenCalledWith(cipher);
  });

  it("renders the login sections, the at-risk link, and launches the change URL", async () => {
    const s = services({ risk: weak });
    const cipher = loginCipher();
    cipher.login = Object.assign(new LoginView(), {
      password: "pw",
      uris: [{ uri: "https://example.com", hostOrUri: "example.com" }],
    });
    Object.defineProperty(cipher.login, "hasUris", { value: true });
    renderWithServices(<CipherView cipher={cipher} />, s.all);
    await settle();
    await settle();
    const headers = Array.from(document.querySelectorAll("h2")).map((h) => h.textContent);
    expect(headers).toEqual(
      expect.arrayContaining(["Test Login", "loginCredentials", "autofillOptions", "itemHistory"]),
    );
    expect(document.body.textContent).toContain("atRiskPassword");
    const link = document.querySelector('a[href="https://example.com/pw"]') as HTMLAnchorElement;
    act(() => link.click());
    await settle();
    expect(s.launchUri).toHaveBeenCalledWith("https://example.com/pw");
  });

  it("hides item history and shows the deleted/no-edit helper", async () => {
    const s = services();
    const cipher = new CipherViewModel();
    cipher.deletedDate = new Date();
    cipher.edit = false;
    renderWithServices(<CipherView cipher={cipher} hideItemHistory />, s.all);
    await settle();
    expect(document.body.textContent).toContain("noEditPermissions");
    expect(document.body.textContent).not.toContain("itemHistory");
  });
});
