import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject } from "rxjs";

import { CollectionAdminView } from "@bitwarden/common/admin-console/models/collections";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { accessRuleDeactivateConfirmOptions, AccessRuleView } from "..";
import { AccessRulesService } from "../services/access-rules.service";

import { AccessRulesPage } from "./access-rules.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <header>{title}</header>,
}));

// `apps/web/test.setup.ts` pins `window.CSS` to null, which the real bar's roving focus needs; the
// bar has its own library specs, so this page spec renders its actions as plain buttons.
jest.mock("@bitwarden/react-components", () => ({
  ...jest.requireActual("@bitwarden/react-components"),
  BulkActionsBar: ({
    selectedCount,
    actions,
  }: {
    selectedCount?: number;
    actions?: { id: string; label: string; action: () => void }[];
  }) =>
    selectedCount ? (
      <div data-testid="bulk-bar">
        {actions?.map((a) => (
          <button key={a.id} type="button" onClick={a.action}>
            {a.label}
          </button>
        ))}
      </div>
    ) : null,
}));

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

const accessRuleError = (variant: string, message: string) =>
  Object.assign(new Error(message), { name: "AccessRuleError", variant });

const NAME_TAKEN_PAYLOAD =
  'error in response: status code 400 Bad Request: {"object":"error","message":"A rule with ' +
  'that name already exists.","validationErrors":null}';

function rule(
  id: string,
  name = "Rule",
  enabled = true,
  extra: Partial<Record<keyof AccessRuleView, unknown>> = {},
): AccessRuleView {
  return {
    id,
    organizationId: "org-1",
    name,
    description: undefined,
    enabled,
    conditions: [],
    singleActiveLease: false,
    defaultLeaseDurationSeconds: undefined,
    maxLeaseDurationSeconds: undefined,
    allowsExtensions: false,
    maxExtensionDurationSeconds: undefined,
    collections: [],
    creationDate: "2024-01-01T00:00:00.000Z",
    revisionDate: "2024-01-01T00:00:00.000Z",
    ...extra,
  } as unknown as AccessRuleView;
}

function collection(id: string, name: string): CollectionAdminView {
  return { id, name } as unknown as CollectionAdminView;
}

function setup(
  initialRules: AccessRuleView[],
  {
    confirmed = true,
    collections = [] as CollectionAdminView[],
  }: { confirmed?: boolean; collections?: CollectionAdminView[] } = {},
) {
  const rules$ = new BehaviorSubject<AccessRuleView[]>([]);
  const collections$ = new BehaviorSubject<CollectionAdminView[]>([]);
  const loading$ = new BehaviorSubject<boolean>(true);
  const service = {
    rules$,
    collections$,
    loading$,
    load: jest.fn(async () => {
      loading$.next(true);
      collections$.next(collections);
      rules$.next(rules$.value.length ? rules$.value : initialRules);
      loading$.next(false);
    }),
    copy: jest.fn(async (_r: AccessRuleView, name: string) => {
      const created = rule("rule-copy", name);
      rules$.next([...rules$.value, created]);
      return created;
    }),
    setEnabled: jest.fn(async () => undefined),
    setManyEnabled: jest.fn(async (targets: AccessRuleView[], enabled: boolean) => {
      return targets.filter((r) => r.enabled !== enabled).length;
    }),
    delete: jest.fn(async () => undefined),
    deleteMany: jest.fn(async () => undefined),
  };
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(confirmed);
  const result = renderWithServices(
    createElement(AccessRulesPage),
    [
      [AccessRulesService, service],
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { ...result, service, showToast, openSimpleDialog };
}

async function openRowMenu(name: string) {
  const row = (await screen.findByRole("button", { name })).closest("[role=row], tr, bit-row");
  const scope = row ? within(row as HTMLElement) : screen;
  fireEvent.click(scope.getAllByRole("button", { name: "options" })[0]);
}

function toggleRow(name: string) {
  fireEvent.click(screen.getByLabelText(name));
}

describe("AccessRulesPage", () => {
  it("loads the organization's rules and renders them", async () => {
    const { service } = setup([rule("r1", "Prod DBs"), rule("r2", "Staging", false)]);

    expect(await screen.findByRole("button", { name: "Prod DBs" })).toBeTruthy();
    expect(service.load).toHaveBeenCalledWith("org-1");
    expect(screen.getByText("pamAccessRuleInactive")).toBeTruthy();
    expect(screen.getAllByText("pamAccessRuleCollectionsNone")).toHaveLength(2);
    expect(screen.getAllByText("pamAccessRuleMaxDurationNoCap")).toHaveLength(2);
  });

  it("shows the empty state and opens create pages from it", async () => {
    const { navigate } = setup([]);

    fireEvent.click(await screen.findByText("pamAccessRuleCreateCustom"));
    expect(navigate).toHaveBeenCalledWith(["new"], { relative: true });

    fireEvent.click(
      document.getElementById("access-rules-empty-state_button_template-just-in-time")!,
    );
    expect(navigate).toHaveBeenCalledWith(["new"], {
      relative: true,
      queryParams: { template: "just-in-time" },
    });
  });

  it("navigates to the edit page from the rule name", async () => {
    const { navigate } = setup([rule("r1", "Prod DBs")]);

    fireEvent.click(await screen.findByRole("button", { name: "Prod DBs" }));
    expect(navigate).toHaveBeenCalledWith(["r1"], { relative: true });
  });

  it("counts collections in the badge", async () => {
    setup(
      [
        rule("r1", "One", true, { collections: ["c1"] }),
        rule("r2", "Two", true, { collections: ["c1", "c2"] }),
      ],
      {
        collections: [collection("c1", "Alpha"), collection("c2", "Beta")],
      },
    );

    expect(await screen.findByText("pamAccessRuleCollectionCountSingular")).toBeTruthy();
    expect(screen.getByText("pamAccessRuleCollectionCount:2")).toBeTruthy();
  });

  it("filters rows by search and shows the no-results copy", async () => {
    setup([rule("r1", "Prod DBs"), rule("r2", "Staging")]);
    await screen.findByRole("button", { name: "Prod DBs" });

    fireEvent.change(screen.getByPlaceholderText("pamSearchRules"), {
      target: { value: "stag" },
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Prod DBs" })).toBeNull());
    expect(screen.getByRole("button", { name: "Staging" })).toBeTruthy();

    fireEvent.change(screen.getByPlaceholderText("pamSearchRules"), {
      target: { value: "nothing" },
    });
    expect(await screen.findByText("pamAccessRulesNoResults")).toBeTruthy();
  });

  it("makes a copy, toasts, and opens it for renaming", async () => {
    const { service, showToast, navigate, openSimpleDialog } = setup([rule("r1", "Prod")]);
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("makeACopy"));

    await waitFor(() =>
      expect(navigate).toHaveBeenCalledWith(["rule-copy"], {
        relative: true,
        queryParams: { renaming: true },
      }),
    );
    expect(service.copy).toHaveBeenCalledTimes(1);
    expect(openSimpleDialog).not.toHaveBeenCalled();
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "pamAccessRuleCopyCreated",
    });
  });

  it("reloads and retries once when the copy name is taken", async () => {
    const { service, navigate } = setup([rule("r1", "Prod")]);
    service.copy.mockRejectedValueOnce(accessRuleError("Api", NAME_TAKEN_PAYLOAD));
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("makeACopy"));

    await waitFor(() => expect(navigate).toHaveBeenCalled());
    expect(service.copy).toHaveBeenCalledTimes(2);
    expect(service.load).toHaveBeenCalledTimes(2);
  });

  it("toasts a classified error when the copy fails", async () => {
    const { service, showToast, navigate } = setup([rule("r1", "Prod")]);
    service.copy.mockRejectedValueOnce(new Error("boom"));
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("makeACopy"));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ variant: "error" })),
    );
    expect(navigate).not.toHaveBeenCalled();
  });

  it("confirms before deactivating, and stays silent when dismissed", async () => {
    const { service, openSimpleDialog, showToast } = setup([rule("r1", "Prod")], {
      confirmed: false,
    });
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("pamAccessRuleDeactivate"));

    await waitFor(() =>
      expect(openSimpleDialog).toHaveBeenCalledWith(accessRuleDeactivateConfirmOptions()),
    );
    expect(service.setEnabled).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  it("activates without confirming", async () => {
    const { service, openSimpleDialog, showToast } = setup([rule("r1", "Prod", false)]);
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("pamAccessRuleActivate"));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "pamAccessRuleActivateSuccess",
      }),
    );
    expect(service.setEnabled).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }), true);
    expect(openSimpleDialog).not.toHaveBeenCalled();
  });

  it("deletes a rule after confirmation", async () => {
    const { service, showToast } = setup([rule("r1", "Prod")]);
    await openRowMenu("Prod");
    fireEvent.click(await screen.findByText("delete"));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "pamAccessRuleDeleted",
      }),
    );
    expect(service.delete).toHaveBeenCalledWith(expect.objectContaining({ id: "r1" }));
  });

  it("selects every filtered row from the header checkbox", async () => {
    setup([rule("r1", "Prod"), rule("r2", "Staging")]);
    await screen.findByRole("button", { name: "Prod" });

    fireEvent.click(screen.getByLabelText("selectAll"));
    expect((screen.getByLabelText("Prod") as HTMLInputElement).checked).toBe(true);
    expect((screen.getByLabelText("Staging") as HTMLInputElement).checked).toBe(true);

    fireEvent.click(screen.getByLabelText("selectAll"));
    expect((screen.getByLabelText("Prod") as HTMLInputElement).checked).toBe(false);
  });

  it("bulk deactivates only after confirming the rules that change", async () => {
    const { service, openSimpleDialog, showToast } = setup([
      rule("r1", "Prod"),
      rule("r2", "Staging"),
      rule("r3", "Off", false),
    ]);
    await screen.findByRole("button", { name: "Prod" });
    toggleRow("Prod");
    toggleRow("Staging");
    toggleRow("Off");

    fireEvent.click(await screen.findByText("pamAccessRuleBulkDeactivate"));

    await waitFor(() =>
      expect(openSimpleDialog).toHaveBeenCalledWith(accessRuleDeactivateConfirmOptions(2)),
    );
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "pamAccessRulesUpdated",
      }),
    );
    expect(service.setManyEnabled.mock.calls[0][0]).toHaveLength(3);
  });

  it("bulk deletes the selection after confirming its count", async () => {
    const { service, openSimpleDialog, showToast } = setup([
      rule("r1", "Prod"),
      rule("r2", "Staging"),
    ]);
    await screen.findByRole("button", { name: "Prod" });
    toggleRow("Prod");

    fireEvent.click(within(screen.getByTestId("bulk-bar")).getByText("delete"));

    await waitFor(() =>
      expect(openSimpleDialog).toHaveBeenCalledWith(
        expect.objectContaining({
          content: { key: "pamAccessRuleBulkDeleteConfirmContent", placeholders: ["1"] },
          type: "danger",
        }),
      ),
    );
    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "success",
        message: "pamAccessRulesDeleted",
      }),
    );
    expect(service.deleteMany).toHaveBeenCalledWith([expect.objectContaining({ id: "r1" })]);
  });
});
