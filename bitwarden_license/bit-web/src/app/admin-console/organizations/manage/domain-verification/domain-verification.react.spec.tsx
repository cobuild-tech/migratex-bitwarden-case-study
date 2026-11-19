import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of } from "rxjs";

import { OrgDomainApiServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain-api.service.abstraction";
import { OrgDomainServiceAbstraction } from "@bitwarden/common/admin-console/abstractions/organization-domain/org-domain.service.abstraction";
import { OrganizationDomainResponse } from "@bitwarden/common/admin-console/abstractions/organization-domain/responses/organization-domain.response";
import { PolicyService } from "@bitwarden/common/admin-console/abstractions/policy/policy.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { ErrorResponse } from "@bitwarden/common/models/response/error.response";
import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { ValidationService } from "@bitwarden/common/platform/abstractions/validation.service";
import { DialogService, ToastService } from "@bitwarden/react-components";
import { NavigationProvider, ServiceLocator, ServicesProvider } from "@bitwarden/react-core";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import { DomainAddEditDialog } from "./domain-add-edit-dialog/domain-add-edit-dialog.react";
import { DomainVerificationPage } from "./domain-verification.react";

jest.mock("@bitwarden/web-vault/react/web-header", () => ({
  WebHeader: ({ title, children }: { title: string; children: React.ReactNode }) => (
    <header>
      {title}
      {children}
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

const domain = (overrides: Partial<OrganizationDomainResponse> = {}) =>
  new OrganizationDomainResponse({
    id: "domain-1",
    organizationId: "org-1",
    domainName: "example.com",
    txt: "bw=abc123",
    lastCheckedDate: "2026-01-01T12:00:00.000Z",
    ...overrides,
  });

function setup({
  values = [domain()],
  verifyResult = domain({ verifiedDate: "2026-01-02T00:00:00.000Z" }),
  simpleDialog = true,
}: {
  values?: OrganizationDomainResponse[];
  verifyResult?: OrganizationDomainResponse | Error;
  simpleDialog?: boolean;
} = {}) {
  const subject = new BehaviorSubject(values);
  const copyDnsTxt = jest.fn();
  const showToast = jest.fn();
  const showError = jest.fn();
  const api = {
    getAllByOrgId: jest.fn().mockResolvedValue(values),
    getByOrgIdAndOrgDomainId: jest.fn().mockResolvedValue(values[0]),
    verify:
      verifyResult instanceof Error || verifyResult instanceof ErrorResponse
        ? jest.fn().mockRejectedValue(verifyResult)
        : jest.fn().mockResolvedValue(verifyResult),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const open = jest.fn();
  const openSimpleDialog = jest.fn(async (options) => {
    if (simpleDialog) await options.acceptAction?.();
    return simpleDialog;
  });
  renderWithServices(
    createElement(DomainVerificationPage),
    [
      [OrgDomainApiServiceAbstraction, api],
      [OrgDomainServiceAbstraction, { orgDomains$: subject, copyDnsTxt }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [PolicyService, { policies$: () => of([]) }],
      [DialogService, { open, openSimpleDialog }],
      [ValidationService, { showError }],
      [ToastService, { showToast }],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { api, copyDnsTxt, showToast, showError, open, openSimpleDialog, subject };
}

async function openOptions() {
  fireEvent.click(await screen.findByLabelText("options"));
}

describe("DomainVerificationPage", () => {
  it("loads and renders pending and claimed domains", async () => {
    const claimed = domain({ id: "domain-2", domainName: "claimed.com", verifiedDate: "now" });
    const { api } = setup({ values: [domain(), claimed] });

    expect(await screen.findByRole("button", { name: "addDomain" })).toBeTruthy();
    expect(api.getAllByOrgId).toHaveBeenCalledWith("org-1");
    expect(screen.getByText("example.com")).toBeTruthy();
    expect(screen.getByText("claimed.com")).toBeTruthy();
    expect(screen.getByText("domainStatusPending")).toBeTruthy();
    expect(screen.getByText("domainStatusClaimed")).toBeTruthy();
  });

  it("shows the empty state and opens the warning before the add dialog", async () => {
    const { open, openSimpleDialog } = setup({ values: [] });
    await screen.findByText("noDomains");

    fireEvent.click(screen.getAllByRole("button", { name: "addDomain" })[1]);

    await waitFor(() => expect(openSimpleDialog).toHaveBeenCalledTimes(1));
    expect(open).toHaveBeenCalledWith(
      DomainAddEditDialog,
      expect.objectContaining({
        data: expect.objectContaining({ organizationId: "org-1", existingDomainNames: [] }),
      }),
    );
  });

  it("opens edit and copies the DNS TXT record with a success toast", async () => {
    const { open, copyDnsTxt, showToast } = setup();
    fireEvent.click(await screen.findByRole("button", { name: "example.com" }));
    expect(open).toHaveBeenCalledWith(
      DomainAddEditDialog,
      expect.objectContaining({ data: expect.objectContaining({ orgDomain: expect.anything() }) }),
    );

    await openOptions();
    fireEvent.click(screen.getByText("copyDnsTxtRecord"));
    expect(copyDnsTxt).toHaveBeenCalledWith("bw=abc123");
    expect(showToast).toHaveBeenCalledWith({
      variant: "success",
      message: "valueCopied:dnsTxtRecord",
    });
  });

  it("shows a failed-verification toast and refreshes the last checked date", async () => {
    const pending = domain();
    const { api, showToast } = setup({ verifyResult: pending });
    await openOptions();
    fireEvent.click(screen.getByText("claimDomain"));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "domainNotClaimed:example.com",
      }),
    );
    expect(api.getByOrgIdAndOrgDomainId).toHaveBeenCalledWith("org-1", "domain-1");
  });

  it("maps unavailable-domain verification errors and still refreshes the domain", async () => {
    const error = new ErrorResponse({ Message: "The domain is not available to be claimed" }, 409);
    const { api, showToast } = setup({ verifyResult: error });
    await openOptions();
    fireEvent.click(screen.getByText("claimDomain"));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith({
        variant: "error",
        message: "domainNotAvailable:example.com",
      }),
    );
    expect(api.getByOrgIdAndOrgDomainId).toHaveBeenCalledWith("org-1", "domain-1");
  });

  it("deletes only after confirmation and reports success", async () => {
    const { api, showToast } = setup();
    await openOptions();
    fireEvent.click(screen.getByText("remove"));

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith("org-1", "domain-1"));
    expect(showToast).toHaveBeenCalledWith({ variant: "success", message: "domainRemoved" });
  });

  it("queues organization loads so an older response cannot become the final store value", async () => {
    let resolveOld!: () => void;
    let resolveNew!: () => void;
    const oldRequest = new Promise<void>((resolve) => (resolveOld = resolve));
    const newRequest = new Promise<void>((resolve) => (resolveNew = resolve));
    const values = new BehaviorSubject<OrganizationDomainResponse[]>([]);
    const params$ = new BehaviorSubject({ organizationId: "org-old" });
    const getAllByOrgId = jest.fn(async (organizationId: string) => {
      await (organizationId === "org-old" ? oldRequest : newRequest);
      values.next([
        domain({
          id: organizationId,
          organizationId,
          domainName: `${organizationId}.example.com`,
        }),
      ]);
      return values.value;
    });
    const services = new Map<unknown, unknown>([
      [I18nService, { t: (key: string) => key, translationLocale: "en-US" }],
      [OrgDomainApiServiceAbstraction, { getAllByOrgId }],
      [OrgDomainServiceAbstraction, { orgDomains$: values, copyDnsTxt: jest.fn() }],
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [PolicyService, { policies$: () => of([]) }],
      [DialogService, { open: jest.fn(), openSimpleDialog: jest.fn() }],
      [ValidationService, { showError: jest.fn() }],
      [ToastService, { showToast: jest.fn() }],
    ]);
    const locator: ServiceLocator = {
      get: <T,>(token: abstract new (...args: never[]) => T) => services.get(token) as T,
      getOptional: <T,>(token: abstract new (...args: never[]) => T) =>
        (services.get(token) as T | undefined) ?? null,
    };
    render(
      <ServicesProvider locator={locator}>
        <NavigationProvider
          navigation={{ navigate: async () => true, params$, queryParams$: of({}) }}
        >
          <DomainVerificationPage />
        </NavigationProvider>
      </ServicesProvider>,
    );

    await waitFor(() => expect(getAllByOrgId).toHaveBeenCalledWith("org-old"));
    params$.next({ organizationId: "org-new" });
    expect(getAllByOrgId).toHaveBeenCalledTimes(1);

    resolveOld();
    await waitFor(() => expect(getAllByOrgId).toHaveBeenCalledWith("org-new"));
    resolveNew();
    expect(await screen.findByText("org-new.example.com")).toBeTruthy();
    expect(screen.queryByText("org-old.example.com")).toBeNull();
  });
});
