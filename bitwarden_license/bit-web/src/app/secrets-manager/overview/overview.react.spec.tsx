import { Router } from "@angular/router";
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";
import { DialogService as AngularDialogService } from "@bitwarden/components";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { ProjectService } from "../projects/project.service";
import { OperationType } from "../secrets/dialog/secret-dialog.component";
import { SecretService } from "../secrets/secret.service";
import { ServiceAccountDialog } from "../service-accounts/dialog/service-account-dialog.react";
import { ServiceAccountService } from "../service-accounts/service-account.service";
import { CountService } from "../shared/counts/count.service";

import { OverviewPage } from "./overview.react";
import { SMOnboardingTasksService } from "./sm-onboarding-tasks.service";

jest.mock("../shared/new-menu.react", () => ({ NewMenu: () => null }));
jest.mock("@bitwarden/web-vault/react/billing/billing-warnings", () => ({
  OrganizationFreeTrialWarning: () => null,
}));
jest.mock("@bitwarden/web-vault/react/web-header", () => {
  const { createElement: h } = jest.requireActual<typeof import("react")>("react");
  return {
    WebHeader: ({ title, children }: { title: string; children: React.ReactNode }) =>
      h("header", null, title, children),
  };
});

beforeAll(() => {
  jest.spyOn(window, "getComputedStyle").mockImplementation(
    () =>
      ({
        display: "block",
        visibility: "visible",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});

const item = (id: string, name: string, revisionDate: string) => ({
  id,
  name,
  organizationId: "org-1",
  creationDate: revisionDate,
  revisionDate,
  projects: [],
  read: true,
  write: true,
});

function setup({
  projects = [] as unknown[],
  secrets = [] as unknown[],
  accounts = [] as unknown[],
  stored = {},
} = {}) {
  const tasks$ = new BehaviorSubject<Record<string, Record<string, boolean>>>(stored);
  const setSmOnboardingTasks = jest.fn(async (next) => tasks$.next(next));
  const project$ = new Subject();
  const getProjects = jest.fn().mockResolvedValue(projects);
  const open = jest.fn();
  const closeAll = jest.fn();
  renderWithServices(
    createElement(OverviewPage),
    [
      [ProjectService, { project$, getProjects }],
      [SecretService, { secret$: new Subject(), getSecrets: jest.fn().mockResolvedValue(secrets) }],
      [
        ServiceAccountService,
        {
          serviceAccount$: new Subject(),
          getServiceAccounts: jest.fn().mockResolvedValue(accounts),
        },
      ],
      [
        CountService,
        {
          getOrganizationCounts: jest.fn().mockResolvedValue({
            projects: projects.length,
            secrets: secrets.length,
            serviceAccounts: accounts.length,
          }),
        },
      ],
      [SMOnboardingTasksService, { smOnboardingTasks$: tasks$, setSmOnboardingTasks }],
      [AccountService, { activeAccount$: new BehaviorSubject({ id: "user-1" }) }],
      [
        OrganizationService,
        {
          organizations$: () =>
            of([
              {
                id: "org-1",
                name: "Acme",
                enabled: true,
                isAdmin: true,
                canAccessEventLogs: false,
              },
            ]),
        },
      ],
      [DialogService, { open, closeAll }],
      [AngularDialogService, { open: jest.fn() }],
      [Router, { navigate: jest.fn() }],
      [PlatformUtilsService, {}],
      [
        I18nService,
        { t: (key: string, ...a: unknown[]) => [key, ...a].join(" "), translationLocale: "en-US" },
      ],
      [ConfigService, { getFeatureFlag$: () => of(false) }],
      [ToastService, { showToast: jest.fn() }],
      [LogService, { error: jest.fn() }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { getProjects, project$, open, setSmOnboardingTasks, tasks$ };
}

describe("OverviewPage", () => {
  it("shows onboarding for a new organization and records no completed tasks", async () => {
    const { open, setSmOnboardingTasks } = setup();
    expect(await screen.findByText("getStartedWithSecretsManager")).toBeTruthy();
    expect(setSmOnboardingTasks).toHaveBeenCalledWith({
      "org-1": {
        importSecrets: false,
        createSecret: false,
        createProject: false,
        createServiceAccount: false,
      },
    });
    // createSecret is only listed once a project exists.
    expect(screen.queryByText("createSecret")).toBeNull();
    expect(screen.getByRole("link", { name: /importSecrets/ }).getAttribute("href")).toBe(
      "#/sm/org-1/settings/import",
    );
    fireEvent.click(screen.getByRole("button", { name: /smOnboardingCreateMachineAccountCta/ }));
    expect(open).toHaveBeenCalledWith(ServiceAccountDialog, {
      data: { organizationId: "org-1", operation: OperationType.Add, organizationEnabled: true },
    });
  });

  it("hides onboarding when every task is done and lists the 10 newest projects", async () => {
    const projects = Array.from({ length: 12 }, (_, i) =>
      item(`p${i}`, `Project ${i}`, `2026-01-${String(i + 1).padStart(2, "0")}T00:00:00Z`),
    );
    const secrets = [item("s1", "Secret 1", "2026-01-01T00:00:00Z")];
    setup({ projects, secrets, accounts: [{ id: "a1" }] });
    expect(await screen.findByText("showingPortionOfTotal 10 12")).toBeTruthy();
    expect(screen.queryByText("getStartedWithSecretsManager")).toBeNull();
    expect(screen.getByText("Project 11")).toBeTruthy();
    expect(screen.queryByText("Project 0")).toBeNull();
  });

  it("re-fetches projects when the project bus fires and dismisses onboarding", async () => {
    const { getProjects, project$, setSmOnboardingTasks } = setup();
    await screen.findByText("getStartedWithSecretsManager");
    project$.next(null);
    await waitFor(() => expect(getProjects).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "dismissThisChecklist" }));
    await waitFor(() =>
      expect(setSmOnboardingTasks).toHaveBeenLastCalledWith({
        "org-1": {
          importSecrets: true,
          createSecret: true,
          createProject: true,
          createServiceAccount: true,
        },
      }),
    );
    expect(screen.queryByText("getStartedWithSecretsManager")).toBeNull();
  });
});
