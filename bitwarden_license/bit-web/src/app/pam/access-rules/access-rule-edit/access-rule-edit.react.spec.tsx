import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { CollectionAdminService } from "@bitwarden/admin-console/common";
import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { AccessRuleSdkService, AccessRuleView, accessRuleDeleteConfirmOptions } from "../..";
import { GovernedCollectionsService } from "../../services/governed-collections.service";
import { unsavedChangesHandler } from "../../unsaved-changes-handler";

import { AccessRuleEditPage } from "./access-rule-edit.react";
import { CidrValidationService } from "./ip-allowlist/cidr-validation.service";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title, titleSuffix }: { title: string; titleSuffix?: unknown }) => (
    <header>
      <h1>{title}</h1>
      {titleSuffix as never}
    </header>
  ),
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

const RULE_ID = "6f1c2b8e-3a4d-4e5f-8a9b-0c1d2e3f4a5b";

const accessRuleError = (variant: string, message: string) =>
  Object.assign(new Error(message), { name: "AccessRuleError", variant });

function rule(extra: Partial<Record<keyof AccessRuleView, unknown>> = {}): AccessRuleView {
  return {
    id: RULE_ID,
    organizationId: "org-1",
    name: "Prod DBs",
    description: "desc",
    enabled: true,
    conditions: [],
    singleActiveLease: false,
    defaultLeaseDurationSeconds: 3600,
    maxLeaseDurationSeconds: undefined,
    allowsExtensions: false,
    maxExtensionDurationSeconds: undefined,
    collections: ["c1"],
    creationDate: "2024-01-01T00:00:00.000Z",
    revisionDate: "2024-01-01T00:00:00.000Z",
    ...extra,
  } as unknown as AccessRuleView;
}

function setup({
  params = { organizationId: "org-1" } as Record<string, string>,
  queryParams = {} as Record<string, string>,
  existing = rule(),
  confirmed = true,
  canAccessEventLogs = true,
}: {
  params?: Record<string, string>;
  queryParams?: Record<string, string>;
  existing?: AccessRuleView;
  confirmed?: boolean;
  canAccessEventLogs?: boolean;
} = {}) {
  const pamApi = {
    getAccessRule: jest.fn().mockResolvedValue(existing),
    listAccessRules: jest.fn().mockResolvedValue([]),
    createAccessRule: jest.fn().mockResolvedValue(existing),
    updateAccessRule: jest.fn().mockResolvedValue(existing),
    deleteAccessRule: jest.fn().mockResolvedValue(undefined),
  };
  const governed = {
    rules$: jest.fn(() => new BehaviorSubject([])),
    invalidate: jest.fn(),
  };
  const showToast = jest.fn();
  const openSimpleDialog = jest.fn().mockResolvedValue(confirmed);
  const result = renderWithServices(
    createElement(AccessRuleEditPage),
    [
      [AccessRuleSdkService, pamApi],
      [GovernedCollectionsService, governed],
      [ToastService, { showToast }],
      [DialogService, { openSimpleDialog }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [
        CollectionAdminService,
        {
          collectionAdminViews$: () =>
            of([
              { id: "c1", name: "Alpha" },
              { id: "c2", name: "Beta" },
            ]),
        },
      ],
      [OrganizationService, { organizations$: () => of([{ id: "org-1", canAccessEventLogs }]) }],
      [CidrValidationService, { isValid: (v: string) => v.includes("/") }],
    ],
    queryParams,
    params,
  );
  return { ...result, pamApi, governed, showToast, openSimpleDialog };
}

const nameInput = () => document.getElementById("access-rule-edit_input_name") as HTMLInputElement;
const save = () => fireEvent.click(document.getElementById("access-rule-edit_button_save")!);

describe("AccessRuleEditPage", () => {
  it("prefills create mode from a template", async () => {
    setup({ queryParams: { template: "approval-required" } });

    await waitFor(() => expect(nameInput().value).toBe("pamTemplateApprovalRequiredName"));
    expect(screen.getByRole("heading", { name: "pamAccessRuleCreateTitle" })).toBeTruthy();
    expect(
      (document.getElementById("access-rule-edit_checkbox_human-approval") as HTMLInputElement)
        .checked,
    ).toBe(true);
    expect(document.getElementById("access-rule-edit_button_delete")).toBeNull();
    // A template prefill is not a user edit.
    expect(unsavedChangesHandler()?.()).toBe(false);
  });

  it("loads an existing rule, shows its saved status and saves an update", async () => {
    const { pamApi, governed, showToast, navigate } = setup({
      params: { organizationId: "org-1", accessRuleId: RULE_ID },
    });

    await waitFor(() => expect(nameInput().value).toBe("Prod DBs"));
    expect(screen.getByRole("heading", { name: /Prod DBs/ })).toBeTruthy();
    expect(document.getElementById("access-rule-edit_badge_status")!.textContent).toBe("on");
    await screen.findByText("Alpha");

    save();

    await waitFor(() => expect(pamApi.updateAccessRule).toHaveBeenCalled());
    const [, id, request] = pamApi.updateAccessRule.mock.calls[0];
    expect(id).toBe(RULE_ID);
    expect(request).toMatchObject({ name: "Prod DBs", collections: ["c1"] });
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "pamAccessRuleUpdated" });
    expect(governed.invalidate).toHaveBeenCalledWith("org-1");
    expect(navigate).toHaveBeenCalledWith([".."], { relative: true });
  });

  it("toasts and leaves for a malformed rule id without calling the API", async () => {
    const { pamApi, showToast, navigate } = setup({
      params: { organizationId: "org-1", accessRuleId: "not-a-guid" },
    });

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "pamAccessRuleNotFound",
      }),
    );
    expect(pamApi.getAccessRule).not.toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith([".."], { relative: true });
  });

  it("does not save an invalid form and shows the error summary", async () => {
    const { pamApi } = setup();
    await waitFor(() => expect(nameInput()).toBeTruthy());

    save();

    await waitFor(() => expect(screen.getByText(/fieldsNeedAttention/)).toBeTruthy());
    expect(pamApi.createAccessRule).not.toHaveBeenCalled();
  });

  it("marks the page dirty on a user edit", async () => {
    setup();
    await waitFor(() => expect(nameInput()).toBeTruthy());
    expect(unsavedChangesHandler()?.()).toBe(false);

    fireEvent.change(nameInput(), { target: { value: "New" } });

    expect(unsavedChangesHandler()?.()).toBe(true);
  });

  it("shows a mapped server error on its field and clears it on edit", async () => {
    const { pamApi } = setup({ params: { organizationId: "org-1", accessRuleId: RULE_ID } });
    pamApi.updateAccessRule.mockRejectedValue(
      accessRuleError(
        "Api",
        'error in response: status code 400 Bad Request: {"object":"error","message":"A rule with ' +
          'that name already exists.","validationErrors":null}',
      ),
    );
    await screen.findByText("Alpha");

    save();

    expect(await screen.findByText(/pamAccessRuleErrorNameTaken/)).toBeTruthy();
    expect(document.getElementById("access-rule-edit_callout_save-error")).toBeNull();

    fireEvent.change(nameInput(), { target: { value: "Other" } });
    await waitFor(() => expect(screen.queryByText(/pamAccessRuleErrorNameTaken/)).toBeNull());
  });

  it("shows a generic failure inline with a retry that resubmits", async () => {
    const { pamApi } = setup({ params: { organizationId: "org-1", accessRuleId: RULE_ID } });
    pamApi.updateAccessRule.mockRejectedValueOnce(accessRuleError("Api", "boom"));
    await screen.findByText("Alpha");

    save();

    const callout = await waitFor(() => {
      const el = document.getElementById("access-rule-edit_callout_save-error");
      expect(el).toBeTruthy();
      return el!;
    });
    expect(callout.textContent).toContain("pamAccessRuleSaveErrorGeneric");

    await act(async () => {
      fireEvent.click(document.getElementById("access-rule-edit_button_retry-save")!);
    });
    await waitFor(() => expect(pamApi.updateAccessRule).toHaveBeenCalledTimes(2));
  });

  it("deletes after confirmation", async () => {
    const { pamApi, openSimpleDialog, navigate } = setup({
      params: { organizationId: "org-1", accessRuleId: RULE_ID },
    });
    await screen.findByText("Alpha");

    fireEvent.click(document.getElementById("access-rule-edit_button_delete")!);

    await waitFor(() => expect(pamApi.deleteAccessRule).toHaveBeenCalledWith("org-1", RULE_ID));
    expect(openSimpleDialog).toHaveBeenCalledWith(accessRuleDeleteConfirmOptions("Prod DBs"));
    expect(navigate).toHaveBeenCalledWith([".."], { relative: true });
  });

  it("does not delete when the confirm is dismissed", async () => {
    const { pamApi } = setup({
      params: { organizationId: "org-1", accessRuleId: RULE_ID },
      confirmed: false,
    });
    await screen.findByText("Alpha");

    fireEvent.click(document.getElementById("access-rule-edit_button_delete")!);

    await waitFor(() => expect(pamApi.deleteAccessRule).not.toHaveBeenCalled());
  });

  it("seeds IP rows from the rule and blocks save on an invalid CIDR", async () => {
    const { pamApi } = setup({
      params: { organizationId: "org-1", accessRuleId: RULE_ID },
      existing: rule({ conditions: [{ kind: "ip_allowlist", cidrs: ["10.0.0.0/8"] }] }),
    });
    await screen.findByText("Alpha");

    const input = screen.getByDisplayValue("10.0.0.0/8");
    fireEvent.change(input, { target: { value: "bogus" } });
    save();

    expect(await screen.findByText(/accessRuleIpAllowlistInvalidCidr/)).toBeTruthy();
    expect(pamApi.updateAccessRule).not.toHaveBeenCalled();
  });

  it("lowers a loaded default duration to its max, as the coupled patch did", async () => {
    const { pamApi } = setup({
      params: { organizationId: "org-1", accessRuleId: RULE_ID },
      existing: rule({ defaultLeaseDurationSeconds: 4 * 3600, maxLeaseDurationSeconds: 3600 }),
    });
    await screen.findByText("Alpha");

    save();

    await waitFor(() => expect(pamApi.updateAccessRule).toHaveBeenCalled());
    expect(pamApi.updateAccessRule.mock.calls[0][2]).toMatchObject({
      defaultLeaseDurationSeconds: 3600,
      maxLeaseDurationSeconds: 3600,
    });
  });

  it("hides the event log notice without event log access", async () => {
    setup({ canAccessEventLogs: false });
    await waitFor(() => expect(nameInput()).toBeTruthy());
    expect(document.getElementById("access-rule-edit_anchor_event-logs")).toBeNull();
  });
});
