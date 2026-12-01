import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogService } from "@bitwarden/react-components";

import { renderWithServices } from "../../billing/billing-test-utils";

import { PoliciesPage } from "./policies-page";
import { policiesDeactivateHandler } from "./policies-deactivate-handler";
import { PolicyCategory } from "./policy-category";
import { PolicyEditDrawer } from "./policy-edit-drawer";
import { REACT_POLICY_EDITORS } from "./policy-editor";
import { POLICY_EDIT_REGISTER } from "./policy-register";

// The SDK `PolicyType` enum is not loaded under Jest; distinct numbers stand in for it.
const T = {
  AutoConfirm: 1,
  OrganizationDataOwnership: 2,
  RequireSso: 3,
  SendOptions: 4,
  SingleOrg: 5,
  TwoFactorAuthentication: 6,
} as unknown as Record<string, PolicyType>;

jest.mock("../../web-header", () => ({
  WebHeader: ({ title, breadcrumbs }: { title: string; breadcrumbs?: unknown }) =>
    createElement("header", {}, createElement("h1", {}, title), breadcrumbs as never),
}));

type Def = {
  name: string;
  nameVfo1?: string;
  description: string;
  descriptionVfo1?: string;
  type: PolicyType;
  category: PolicyCategory;
  priority: number;
  editDialogComponent?: { openDrawer: jest.Mock };
  display$: () => unknown;
  enabled: (p: { enabled: boolean }) => boolean;
};

function def(overrides: Partial<Def> & Pick<Def, "name" | "type" | "category">): Def {
  return {
    description: `${overrides.name}Desc`,
    priority: 10,
    display$: () => of(true),
    enabled: (p) => p.enabled,
    ...overrides,
  };
}

function drawerRef() {
  const closed = new Subject<unknown>();
  return {
    closed,
    close: jest.fn().mockImplementation(async () => {
      closed.next(undefined);
      closed.complete();
      return { closed: true };
    }),
  };
}

const org = { id: "org-1", name: "Org" };
const reactOpenDrawer = jest.fn();

const toggleEditor = { defaultValues: jest.fn(), Fields: (): null => null };

/** Role queries compute accessible names, which is slow and brittle on CL markup in jsdom. */
async function policyButton(name: string) {
  return (await screen.findByText(name)).closest("button")!;
}

function setup({
  register = [
    def({ name: "twoStep", type: T.TwoFactorAuthentication, category: "authentication" }),
    def({ name: "singleOrg", type: T.SingleOrg, category: "data-controls", priority: 20 }),
    def({ name: "sendOptions", type: T.SendOptions, category: "data-controls" }),
  ] as Def[],
  policies = [{ id: "p-1", type: T.SingleOrg, enabled: true }],
  vfo1 = false,
  queryParams = {} as Record<string, string>,
  organizations = [org] as unknown[],
  editors = undefined as Map<unknown, unknown> | undefined,
  params$ = undefined as BehaviorSubject<Record<string, string>> | undefined,
} = {}) {
  reactOpenDrawer.mockReset();
  const policies$ = new BehaviorSubject<unknown[]>([]);
  const policiesForUser = jest.fn(() => policies$);
  const organizationsForUser = jest.fn(() => of(organizations));
  const getPolicies = jest.fn().mockResolvedValue({ data: policies });
  const result = renderWithServices(
    createElement(PoliciesPage),
    [
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: organizationsForUser }],
      [PolicyApiServiceAbstraction, { getPolicies }],
      [PolicyService, { policies$: policiesForUser }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
      [DialogService, { openDrawer: reactOpenDrawer }],
      [POLICY_EDIT_REGISTER, register],
      ...(editors ? [[REACT_POLICY_EDITORS, editors] as [unknown, unknown]] : []),
    ],
    queryParams,
    { organizationId: "org-1" },
    params$ ? { params$ } : {},
  );
  return { ...result, getPolicies, policies$, policiesForUser, organizationsForUser };
}

describe("PoliciesPage", () => {
  it("shows the spinner, then sections in category order with policies by priority", async () => {
    const { getPolicies } = setup();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await screen.findByText("dataControls");
    expect(getPolicies).toHaveBeenCalledTimes(1);
    expect(getPolicies).toHaveBeenCalledWith("org-1");

    const headings = [...document.querySelectorAll("h2")].map((h) => h.textContent);
    expect(headings).toEqual(["dataControls", "authentication"]);

    const dataControls = document.querySelector('bit-item-group[aria-label="dataControls"]')!;
    const names = [...dataControls.querySelectorAll("button")].map((b) => b.textContent);
    expect(names).toEqual(["sendOptionssendOptionsDescoff", "singleOrgsingleOrgDescon"]);
  });

  it("hides policies whose display$ is false and drops empty sections", async () => {
    setup({
      register: [
        def({
          name: "twoStep",
          type: T.TwoFactorAuthentication,
          category: "authentication",
        }),
        def({
          name: "requireSso",
          type: T.RequireSso,
          category: "data-controls",
          display$: () => of(false),
        }),
      ],
    });
    await screen.findByText("twoStep");
    expect(screen.queryByText("requireSso")).toBeNull();
    expect(screen.queryByText("dataControls")).toBeNull();
  });

  it("uses each definition's enabled() for the badge", async () => {
    setup({
      register: [
        def({
          name: "dataOwnership",
          type: T.OrganizationDataOwnership,
          category: "data-controls",
          enabled: () => false,
        }),
      ],
      policies: [{ id: "p-1", type: T.OrganizationDataOwnership, enabled: true }],
    });
    const button = await policyButton("dataOwnership");
    expect(within(button).getByText("off")).toBeTruthy();
  });

  it("shows VFO1 labels and breadcrumbs when the flag is on", async () => {
    setup({
      vfo1: true,
      register: [
        def({
          name: "twoStep",
          nameVfo1: "twoStepVfo1",
          descriptionVfo1: "twoStepDescVfo1",
          type: T.TwoFactorAuthentication,
          category: "authentication",
        }),
      ],
    });
    await screen.findByText("twoStepVfo1");
    expect(screen.getByText("twoStepDescVfo1")).toBeTruthy();
    // A link, like Angular's `[route]` breadcrumb, not a button that navigates on click.
    expect(screen.getByText("settings").closest("a")?.getAttribute("href")).toBe(
      "#/organizations/org-1/settings",
    );
  });

  it("looks up the organization and synced policies for the active user", async () => {
    const { organizationsForUser, policiesForUser } = setup();
    await screen.findByText("dataControls");
    expect(organizationsForUser).toHaveBeenCalledWith("user-1");
    expect(policiesForUser).toHaveBeenCalledWith("user-1");
  });

  it("follows the route's organizationId when it changes", async () => {
    const params$ = new BehaviorSubject<Record<string, string>>({ organizationId: "org-1" });
    const { getPolicies } = setup({
      params$,
      organizations: [org, { id: "org-2", name: "Other" }],
    });
    await screen.findByText("dataControls");
    expect(getPolicies).toHaveBeenLastCalledWith("org-1");
    act(() => params$.next({ organizationId: "org-2" }));
    await waitFor(() => expect(getPolicies).toHaveBeenLastCalledWith("org-2"));
  });

  it("maps each org policy's type to its enabled status", async () => {
    setup({
      register: [
        def({ name: "twoStep", type: T.TwoFactorAuthentication, category: "authentication" }),
        def({ name: "requireSso", type: T.RequireSso, category: "authentication", priority: 20 }),
        def({ name: "singleOrg", type: T.SingleOrg, category: "authentication", priority: 30 }),
      ],
      policies: [
        { id: "p-1", type: T.TwoFactorAuthentication, enabled: true },
        { id: "p-2", type: T.RequireSso, enabled: false },
        { id: "p-3", type: T.SingleOrg, enabled: true },
      ],
    });
    expect(within(await policyButton("twoStep")).getByText("on")).toBeTruthy();
    expect(within(await policyButton("requireSso")).getByText("off")).toBeTruthy();
    expect(within(await policyButton("singleOrg")).getByText("on")).toBeTruthy();
  });

  it.each([[[]], [null]])(
    "lists every policy as off when the API returns %p data",
    async (data) => {
      setup({ policies: data as never });
      await screen.findByText("dataControls");
      expect(screen.queryByText("on")).toBeNull();
      expect(screen.getAllByText("off")).toHaveLength(3);
    },
  );

  it("refetches policies when the synced policies change", async () => {
    const { getPolicies, policies$ } = setup();
    await screen.findByText("dataControls");
    act(() => policies$.next([{}]));
    await waitFor(() => expect(getPolicies).toHaveBeenCalledTimes(2));
  });

  it("keeps the spinner when the organization is missing", async () => {
    const { getPolicies } = setup({ organizations: [] });
    await waitFor(() => expect(getPolicies).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByText("dataControls")).toBeNull();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
  });

  it("opens the React drawer for a definition with a registered editor", async () => {
    const register = [
      def({
        name: "singleOrg",
        type: T.SingleOrg,
        category: "data-controls",
      }),
    ];
    setup({ register, editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]) });
    reactOpenDrawer.mockResolvedValue(drawerRef());
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
    expect(reactOpenDrawer).toHaveBeenCalledWith(PolicyEditDrawer, {
      data: { policy: register[0], organization: org, editor: toggleEditor },
    });
  });

  it("keeps the current React drawer open when its discard predicate declines", async () => {
    setup({
      register: [
        def({
          name: "singleOrg",
          type: T.SingleOrg,
          category: "data-controls",
        }),
      ],
      editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]),
    });
    const ref = drawerRef();
    ref.close.mockResolvedValueOnce({ closed: false });
    reactOpenDrawer.mockReturnValue(ref);
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(ref.close).toHaveBeenCalledTimes(1));
    expect(reactOpenDrawer).toHaveBeenCalledTimes(1);
  });

  it("opens the policy named by ?policyId= on load", async () => {
    const register = [
      def({
        name: "singleOrg",
        type: T.SingleOrg,
        category: "data-controls",
      }),
    ];
    setup({
      register,
      queryParams: { policyId: "p-1" },
      editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]),
    });
    reactOpenDrawer.mockReturnValue(drawerRef());
    await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalledTimes(1));
    expect(reactOpenDrawer.mock.calls[0][1].data.policy.name).toBe("singleOrg");
    expect(reactOpenDrawer.mock.calls[0][1].data.organization).toBe(org);
  });

  it("does not open anything without ?policyId=", async () => {
    setup();
    await screen.findByText("dataControls");
    expect(reactOpenDrawer).not.toHaveBeenCalled();
  });

  it("does not open anything for an unknown ?policyId=", async () => {
    setup({ queryParams: { policyId: "nope" } });
    await screen.findByText("dataControls");
    expect(reactOpenDrawer).not.toHaveBeenCalled();
  });

  describe("deactivate handler", () => {
    it("allows navigation when no drawer is open", async () => {
      setup();
      await screen.findByText("dataControls");
      await expect(policiesDeactivateHandler()!()).resolves.toBe(true);
    });

    it("closes the open drawer and returns whether it closed", async () => {
      setup({
        register: [
          def({
            name: "singleOrg",
            type: T.SingleOrg,
            category: "data-controls",
          }),
        ],
        editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]),
      });
      const ref = drawerRef();
      ref.close.mockResolvedValueOnce({ closed: false });
      reactOpenDrawer.mockReturnValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
      await expect(policiesDeactivateHandler()!()).resolves.toBe(false);
      expect(ref.close).toHaveBeenCalledTimes(1);
    });

    it("clears the drawer once it closes, so a stale ref never blocks navigation", async () => {
      setup({
        register: [
          def({
            name: "singleOrg",
            type: T.SingleOrg,
            category: "data-controls",
          }),
        ],
        editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]),
      });
      const ref = drawerRef();
      reactOpenDrawer.mockReturnValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
      await act(async () => {
        await ref.close();
      });
      ref.close.mockClear();
      await expect(policiesDeactivateHandler()!()).resolves.toBe(true);
      expect(ref.close).not.toHaveBeenCalled();
    });

    it("unregisters and closes the drawer on unmount", async () => {
      const { unmount } = setup({
        register: [
          def({
            name: "singleOrg",
            type: T.SingleOrg,
            category: "data-controls",
          }),
        ],
        editors: new Map([[T.SingleOrg as PolicyType, toggleEditor]]),
      });
      const ref = drawerRef();
      reactOpenDrawer.mockReturnValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
      unmount();
      expect(ref.close).toHaveBeenCalled();
      expect(policiesDeactivateHandler()).toBeNull();
    });
  });
});
