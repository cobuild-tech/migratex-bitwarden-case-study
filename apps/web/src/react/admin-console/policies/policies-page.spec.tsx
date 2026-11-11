import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { PolicyApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/policy/policy-api.service.abstraction";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { PolicyType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { DialogService } from "@bitwarden/components";
import { DialogService as ReactDialogService } from "@bitwarden/react-components";

import {
  POLICY_EDIT_REGISTER,
  PolicyCategory,
  PolicyEditDrawerComponent,
  policiesDeactivateHandler,
} from "../../../app/admin-console/organizations/policies";
import { renderWithServices } from "../../billing/billing-test-utils";

import { PoliciesPage } from "./policies-page";
import { PolicyEditDrawer } from "./policy-edit-drawer";
import { REACT_POLICY_EDITORS } from "./policy-editor";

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

// `openDrawer` is a static field; replace it for the suite and restore it afterwards.
const realOpenDrawer = PolicyEditDrawerComponent.openDrawer;
const openDrawer = jest.fn();
beforeAll(() => {
  Object.defineProperty(PolicyEditDrawerComponent, "openDrawer", { value: openDrawer });
});
afterAll(() => {
  Object.defineProperty(PolicyEditDrawerComponent, "openDrawer", { value: realOpenDrawer });
});

type Def = {
  name: string;
  nameVfo1?: string;
  description: string;
  descriptionVfo1?: string;
  type: PolicyType;
  category: PolicyCategory;
  priority: number;
  editDialogComponent?: { openDrawer: jest.Mock };
  component?: unknown;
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

class ToggleComponent {}
const toggleEditor = { defaultValues: jest.fn(), Fields: () => null };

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
} = {}) {
  openDrawer.mockReset();
  reactOpenDrawer.mockReset();
  const policies$ = new BehaviorSubject<unknown[]>([]);
  const getPolicies = jest.fn().mockResolvedValue({ data: policies });
  const result = renderWithServices(
    createElement(PoliciesPage),
    [
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of(organizations) }],
      [PolicyApiServiceAbstraction, { getPolicies }],
      [PolicyService, { policies$: () => policies$ }],
      [ConfigService, { getFeatureFlag$: () => of(vfo1) }],
      [DialogService, {}],
      [ReactDialogService, { openDrawer: reactOpenDrawer }],
      [POLICY_EDIT_REGISTER, register],
      ...(editors ? [[REACT_POLICY_EDITORS, editors] as [unknown, unknown]] : []),
    ],
    queryParams,
    { organizationId: "org-1" },
  );
  return { ...result, getPolicies, policies$ };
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

  it("opens the Angular drawer with the Angular definition and organization", async () => {
    const register = [def({ name: "singleOrg", type: T.SingleOrg, category: "data-controls" })];
    setup({ register });
    const ref = drawerRef();
    openDrawer.mockResolvedValue(ref);
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(openDrawer).toHaveBeenCalled());
    expect(openDrawer.mock.calls[0][1]).toEqual({
      data: { policy: register[0], organization: org },
    });
  });

  it("opens a custom editDialogComponent instead of the drawer", async () => {
    const custom = { openDrawer: jest.fn().mockResolvedValue(undefined) };
    setup({
      register: [
        def({
          name: "autoConfirm",
          type: T.AutoConfirm,
          category: "data-controls",
          editDialogComponent: custom,
        }),
      ],
    });
    fireEvent.click(await policyButton("autoConfirm"));
    await waitFor(() => expect(custom.openDrawer).toHaveBeenCalled());
    expect(openDrawer).not.toHaveBeenCalled();
  });

  it("opens the React drawer for a definition whose component has a React editor", async () => {
    const register = [
      def({
        name: "singleOrg",
        type: T.SingleOrg,
        category: "data-controls",
        component: ToggleComponent,
      }),
    ];
    setup({ register, editors: new Map([[ToggleComponent, toggleEditor]]) });
    reactOpenDrawer.mockResolvedValue(drawerRef());
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
    expect(reactOpenDrawer).toHaveBeenCalledWith(PolicyEditDrawer, {
      data: { policy: register[0], organization: org, editor: toggleEditor },
    });
    expect(openDrawer).not.toHaveBeenCalled();
  });

  it("keeps a custom editDialogComponent Angular even when its component has a React editor", async () => {
    const custom = { openDrawer: jest.fn().mockResolvedValue(undefined) };
    setup({
      register: [
        def({
          name: "autoConfirm",
          type: T.AutoConfirm,
          category: "data-controls",
          component: ToggleComponent,
          editDialogComponent: custom,
        }),
      ],
      editors: new Map([[ToggleComponent, toggleEditor]]),
    });
    fireEvent.click(await policyButton("autoConfirm"));
    await waitFor(() => expect(custom.openDrawer).toHaveBeenCalled());
    expect(reactOpenDrawer).not.toHaveBeenCalled();
  });

  it("closes the open drawer of the other framework before opening the next", async () => {
    setup({
      register: [
        def({ name: "twoStep", type: T.TwoFactorAuthentication, category: "authentication" }),
        def({
          name: "singleOrg",
          type: T.SingleOrg,
          category: "data-controls",
          component: ToggleComponent,
        }),
      ],
      editors: new Map([[ToggleComponent, toggleEditor]]),
    });
    const angularRef = drawerRef();
    angularRef.close.mockResolvedValueOnce({ closed: false });
    openDrawer.mockResolvedValue(angularRef);
    fireEvent.click(await policyButton("twoStep"));
    await waitFor(() => expect(openDrawer).toHaveBeenCalled());

    // The discard prompt keeps the Angular drawer open: nothing else opens.
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(angularRef.close).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    expect(reactOpenDrawer).not.toHaveBeenCalled();

    reactOpenDrawer.mockResolvedValue(drawerRef());
    fireEvent.click(await policyButton("singleOrg"));
    await waitFor(() => expect(reactOpenDrawer).toHaveBeenCalled());
    expect(angularRef.close).toHaveBeenCalledTimes(2);
  });

  it("opens the policy named by ?policyId= on load", async () => {
    setup({ queryParams: { policyId: "p-1" } });
    openDrawer.mockResolvedValue(undefined);
    await waitFor(() => expect(openDrawer).toHaveBeenCalledTimes(1));
    expect(openDrawer.mock.calls[0][1].data.policy.name).toBe("singleOrg");
  });

  it("does not open anything for an unknown ?policyId=", async () => {
    setup({ queryParams: { policyId: "nope" } });
    await screen.findByText("dataControls");
    expect(openDrawer).not.toHaveBeenCalled();
  });

  describe("deactivate handler", () => {
    it("allows navigation when no drawer is open", async () => {
      setup();
      await screen.findByText("dataControls");
      await expect(policiesDeactivateHandler()!()).resolves.toBe(true);
    });

    it("closes the open drawer and returns whether it closed", async () => {
      setup();
      const ref = drawerRef();
      ref.close.mockResolvedValueOnce({ closed: false });
      openDrawer.mockResolvedValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(openDrawer).toHaveBeenCalled());
      await expect(policiesDeactivateHandler()!()).resolves.toBe(false);
      expect(ref.close).toHaveBeenCalledTimes(1);
    });

    it("clears the drawer once it closes, so a stale ref never blocks navigation", async () => {
      setup();
      const ref = drawerRef();
      openDrawer.mockResolvedValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(openDrawer).toHaveBeenCalled());
      await act(async () => {
        await ref.close();
      });
      ref.close.mockClear();
      await expect(policiesDeactivateHandler()!()).resolves.toBe(true);
      expect(ref.close).not.toHaveBeenCalled();
    });

    it("unregisters and closes the drawer on unmount", async () => {
      const { unmount } = setup();
      const ref = drawerRef();
      openDrawer.mockResolvedValue(ref);
      fireEvent.click(await policyButton("singleOrg"));
      await waitFor(() => expect(openDrawer).toHaveBeenCalled());
      unmount();
      expect(ref.close).toHaveBeenCalled();
      expect(policiesDeactivateHandler()).toBeNull();
    });
  });
});
