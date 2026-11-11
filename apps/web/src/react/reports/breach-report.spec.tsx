import { fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject } from "rxjs";

import { AuditService } from "@bitwarden/common/abstractions/audit.service";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BreachAccountResponse } from "@bitwarden/common/dirt/models/response/breach-account.response";
import { LogService } from "@bitwarden/logging";

import { BreachReportPage } from "./breach-report";
import { breadcrumbItems, renderReport } from "./report-test-utils";

jest.mock("../angular-component-host", () => ({ AngularComponentHost: () => null }));

// Ported from breach-report.component.spec.ts.
const breachedAccounts = [
  new BreachAccountResponse({
    AddedDate: "2021-01-01",
    BreachDate: "2021-01-01",
    DataClasses: ["test"],
    Description: "test",
    Domain: "test.com",
    IsActive: true,
    IsVerified: true,
    LogoPath: "test",
    ModifiedDate: "2021-01-01",
    Name: "test",
    PwnCount: 1,
    Title: "Test breach",
  }),
];

describe("BreachReportPage (ported from BreachReportComponent)", () => {
  const account$ = new BehaviorSubject({ id: "testId", email: "test@example.com" });
  let audit: { breachedAccounts: jest.Mock };

  function setup(vfo1 = false) {
    audit = { breachedAccounts: jest.fn() };
    const services = new Map<unknown, unknown>([
      [AuditService, audit],
      [AccountService, { activeAccount$: account$ }],
      [LogService, { info: jest.fn(), warning: jest.fn(), error: jest.fn() }],
    ]);
    return renderReport(<BreachReportPage />, services, { vfo1 });
  }
  const emailInput = () => screen.findByDisplayValue("test@example.com");
  const submit = () => fireEvent.click(screen.getByText("checkBreaches").closest("button")!);
  const setEmail = (input: HTMLElement, value: string) => {
    fireEvent.change(input, { target: { value } });
    fireEvent.blur(input);
  };

  it("should initialize component", async () => {
    setup();
    await emailInput();
    expect(screen.getAllByText("dataBreachReport").length).toBeGreaterThan(0);
  });

  it("should render a header breadcrumb that navigates back to the reports home page", async () => {
    const { container } = setup();
    await emailInput();
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(1);
    // Angular renders an <a> whose href the hash router resolves (`#/...` in the app).
    expect(crumbs[0].tagName).toBe("A");
    expect(crumbs[0].getAttribute("href")).toBe("#/reports");
  });

  it("should initialize form with account email", async () => {
    setup();
    expect(await emailInput()).toBeTruthy();
  });

  it("should mark form as touched and show validation error if form is invalid on submit", async () => {
    setup();
    const input = await emailInput();
    fireEvent.change(input, { target: { value: "" } });
    submit();
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
    expect(audit.breachedAccounts).not.toHaveBeenCalled();
  });

  it("should call auditService.breachedAccounts with lowercase email", async () => {
    setup();
    audit.breachedAccounts.mockResolvedValue(breachedAccounts);
    fireEvent.change(await emailInput(), { target: { value: "ValidUser@example.com" } });
    submit();
    await waitFor(() =>
      expect(audit.breachedAccounts).toHaveBeenCalledWith("validuser@example.com"),
    );
  });

  it("should set breachedAccounts and checkedEmail after successful submit", async () => {
    setup();
    audit.breachedAccounts.mockResolvedValue(breachedAccounts);
    await emailInput();
    submit();
    expect(await screen.findByText("Test breach")).toBeTruthy();
    expect(screen.getByText("breachEmailFound:test@example.com:1")).toBeTruthy();
  });

  it("should set error to true if auditService.breachedAccounts throws an error", async () => {
    setup();
    audit.breachedAccounts.mockRejectedValue(new Error("test error"));
    fireEvent.change(await emailInput(), { target: { value: "valid@example.com" } });
    submit();
    expect(await screen.findByText("reportError...")).toBeTruthy();
  });

  it("should set loading to false after submit", async () => {
    setup();
    audit.breachedAccounts.mockResolvedValue([]);
    fireEvent.change(await emailInput(), { target: { value: "valid@example.com" } });
    submit();
    // Results render only once `loading` is false again.
    expect(await screen.findByText("breachEmailNotFound:valid@example.com")).toBeTruthy();
    expect(screen.getByText("checkBreaches").closest("button")!.getAttribute("aria-disabled")).toBe(
      null,
    );
  });

  it("should mark form as invalid when email format is invalid", async () => {
    setup();
    const input = await emailInput();
    setEmail(input, "invalid-email");
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBe("true"));
  });

  it("should mark form as valid when email format is valid", async () => {
    setup();
    const input = await emailInput();
    setEmail(input, "valid@example.com");
    await waitFor(() => expect(input.getAttribute("aria-invalid")).toBeNull());
  });

  it("should not call auditService when email format is invalid", async () => {
    setup();
    setEmail(await emailInput(), "invalid-email");
    submit();
    await waitFor(() => expect(screen.getByDisplayValue("invalid-email")).toBeTruthy());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(audit.breachedAccounts).not.toHaveBeenCalled();
  });

  it("should render the current page breadcrumb when the VFO1 feature flag is enabled", async () => {
    const { container } = setup(true);
    await emailInput();
    const crumbs = breadcrumbItems(container);
    expect(crumbs).toHaveLength(2);
    expect(crumbs[1].textContent?.trim()).toBe("dataBreachReport");
  });
});
