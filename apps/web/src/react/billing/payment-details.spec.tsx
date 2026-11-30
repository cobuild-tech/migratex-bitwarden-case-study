import { act, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { OrganizationService } from "@bitwarden/common/admin-console/abstractions/organization/organization.service.abstraction";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { DialogService } from "@bitwarden/react-components";
import { MessageListener } from "@bitwarden/messaging";

import { SubscriberBillingClient } from "../../app/billing/clients";
import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services";
import { renderWithServices } from "./billing-test-utils";
import { AccountPaymentDetailsPage, OrganizationPaymentDetailsPage } from "./payment-details";

jest.mock("../web-header", () => ({
  WebHeader: ({ title }: { title: string }) => createElement("h1", {}, title),
}));

type HostProps = {
  component: { name: string };
  inputs: Record<string, unknown>;
  outputs?: Record<string, (value: unknown) => void>;
};
const hosted: HostProps[] = [];
jest.mock("./payment-display", () => ({
  DisplayPaymentMethod: (props: Record<string, unknown>) => {
    hosted.push({
      component: { name: "DisplayPaymentMethodComponent" },
      inputs: { subscriber: props.subscriber, paymentMethod: props.paymentMethod },
      outputs: { updated: props.onUpdated as (value: never) => void },
    });
    return createElement("div", { "data-testid": "DisplayPaymentMethodComponent" });
  },
  DisplayBillingAddress: (props: Record<string, unknown>) => {
    hosted.push({
      component: { name: "DisplayBillingAddressComponent" },
      inputs: {
        subscriber: props.subscriber,
        billingAddress: props.billingAddress,
        taxIdWarning: props.taxIdWarning,
      },
      outputs: { updated: props.onUpdated as (value: never) => void },
    });
    return createElement("div", { "data-testid": "DisplayBillingAddressComponent" });
  },
  DisplayAccountCredit: (props: Record<string, unknown>) => {
    hosted.push({ component: { name: "DisplayAccountCreditComponent" }, inputs: props });
    return createElement("div", { "data-testid": "DisplayAccountCreditComponent" });
  },
}));

const last = (name: string) => [...hosted].reverse().find((h) => h.component.name === name)!;

function setup({
  account = { id: "user-1" } as unknown,
  getPaymentMethod = jest.fn().mockResolvedValue({ type: "card", brand: "visa" }),
  getCredit = jest.fn().mockResolvedValue(12.5),
} = {}) {
  hosted.length = 0;
  const account$ = new BehaviorSubject(account);
  renderWithServices(createElement(AccountPaymentDetailsPage), [
    [AccountService, { activeAccount$: account$ }],
    [SubscriberBillingClient, { getPaymentMethod, getCredit }],
  ]);
  return { account$, getPaymentMethod, getCredit };
}

describe("AccountPaymentDetailsPage", () => {
  it("shows the spinner, then both displays with the account subscriber", async () => {
    const { getPaymentMethod } = setup();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.getByTestId("DisplayAccountCreditComponent")).toBeTruthy());
    const subscriber = { type: "account", data: { id: "user-1" } };
    expect(getPaymentMethod).toHaveBeenCalledWith(subscriber);
    expect(last("DisplayPaymentMethodComponent").inputs).toEqual({
      subscriber,
      paymentMethod: { type: "card", brand: "visa" },
    });
    expect(last("DisplayAccountCreditComponent").inputs).toEqual({ subscriber, credit: 12.5 });
  });

  it("applies an `updated` payment method to the view", async () => {
    setup();
    await waitFor(() => expect(screen.getByTestId("DisplayPaymentMethodComponent")).toBeTruthy());
    act(() => last("DisplayPaymentMethodComponent").outputs!.updated({ type: "bankAccount" }));
    expect(last("DisplayPaymentMethodComponent").inputs.paymentMethod).toEqual({
      type: "bankAccount",
    });
    expect(last("DisplayAccountCreditComponent").inputs.credit).toBe(12.5);
  });

  it("keeps the spinner when a load fails (quirk)", async () => {
    const { getCredit } = setup({ getCredit: jest.fn().mockRejectedValue(new Error("x")) });
    await waitFor(() => expect(getCredit).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.queryByTestId("DisplayPaymentMethodComponent")).toBeNull();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
  });

  it("keeps the spinner with no account and makes no calls", () => {
    const { getPaymentMethod } = setup({ account: null });
    expect(getPaymentMethod).not.toHaveBeenCalled();
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
  });

  it("reloads on account switch, keeping the old view until the new one arrives", async () => {
    let resolveSecond: (v: unknown) => void = () => undefined;
    const getPaymentMethod = jest
      .fn()
      .mockResolvedValueOnce({ type: "card" })
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));
    const { account$ } = setup({ getPaymentMethod });
    await waitFor(() => expect(screen.getByTestId("DisplayPaymentMethodComponent")).toBeTruthy());
    act(() => account$.next({ id: "user-2" }));
    expect(screen.getByTestId("DisplayPaymentMethodComponent")).toBeTruthy();
    await act(async () => resolveSecond({ type: "paypal" }));
    await waitFor(() =>
      expect(last("DisplayPaymentMethodComponent").inputs.subscriber).toEqual({
        type: "account",
        data: { id: "user-2" },
      }),
    );
  });

  it("stops for good after a failed load, as Angular's errored stream does (quirk)", async () => {
    const getCredit = jest.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue(1);
    const { account$, getPaymentMethod } = setup({ getCredit });
    await waitFor(() => expect(getCredit).toHaveBeenCalledTimes(1));
    await act(async () => undefined);
    act(() => account$.next({ id: "user-2" }));
    await act(async () => undefined);
    expect(getPaymentMethod).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("DisplayPaymentMethodComponent")).toBeNull();
  });
});

function setupOrganization(dialogResult?: unknown) {
  hosted.length = 0;
  const taxWarning$ = new Subject<unknown>();
  const bankVerified$ = new Subject<{ organizationId: string }>();
  const organization = { id: "org-1", name: "Acme" };
  const billingClient = {
    getPaymentMethod: jest.fn().mockResolvedValue(null),
    getBillingAddress: jest.fn().mockResolvedValue({ country: "US", taxId: "old" }),
    getCredit: jest.fn().mockResolvedValue(4),
  };
  const warnings = {
    getFreeTrialWarning$: jest.fn(() =>
      of({ message: "trial warning", isSalesAssisted: false, organization }),
    ),
    getTaxIdWarning$: jest.fn(() => of(null)),
    taxIdWarningRefreshed$: taxWarning$,
    refreshTaxIdWarning: jest.fn(),
    refreshFreeTrialWarning: jest.fn(),
  };
  const dialogs = {
    open: jest.fn(() => ({ closed: of(dialogResult) })),
  };
  renderWithServices(
    createElement(OrganizationPaymentDetailsPage),
    [
      [AccountService, { activeAccount$: of({ id: "user-1" }) }],
      [OrganizationService, { organizations$: () => of([organization]) }],
      [SubscriberBillingClient, billingClient],
      [OrganizationWarningsService, warnings],
      [MessageListener, { messages$: () => bankVerified$ }],
      [DialogService, dialogs],
    ],
    {},
    { organizationId: "org-1" },
  );
  return { bankVerified$, billingClient, dialogs, organization, taxWarning$, warnings };
}

describe("OrganizationPaymentDetailsPage", () => {
  afterEach(() => jest.restoreAllMocks());

  it("loads all organization billing details and renders the shared controls", async () => {
    const { billingClient, organization } = setupOrganization();
    await waitFor(() => expect(screen.getByTestId("DisplayBillingAddressComponent")).toBeTruthy());
    const subscriber = { type: "organization", data: organization };
    expect(billingClient.getPaymentMethod).toHaveBeenCalledWith(subscriber);
    expect(screen.getByText("trial warning")).toBeTruthy();
    expect(last("DisplayPaymentMethodComponent").inputs).toEqual({
      subscriber,
      paymentMethod: null,
    });
    expect(last("DisplayBillingAddressComponent").inputs).toEqual({
      subscriber,
      billingAddress: { country: "US", taxId: "old" },
      taxIdWarning: null,
    });
    expect(last("DisplayAccountCreditComponent").inputs.credit).toBe(4);
  });

  it("refreshes warnings and state when the hosted controls update", async () => {
    const { warnings } = setupOrganization();
    await waitFor(() => expect(screen.getByTestId("DisplayBillingAddressComponent")).toBeTruthy());
    act(() =>
      last("DisplayBillingAddressComponent").outputs!.updated({ country: "US", taxId: "new" }),
    );
    expect(warnings.refreshTaxIdWarning).toHaveBeenCalled();
    expect(last("DisplayBillingAddressComponent").inputs.billingAddress).toEqual({
      country: "US",
      taxId: "new",
    });
    await act(async () => last("DisplayPaymentMethodComponent").outputs!.updated({ type: "card" }));
    expect(warnings.refreshFreeTrialWarning).toHaveBeenCalled();
    expect(last("DisplayPaymentMethodComponent").inputs.paymentMethod).toEqual({ type: "card" });
  });

  it("opens the payment dialog from the trial warning and applies success", async () => {
    const { dialogs, organization } = setupOrganization({
      type: "success",
      paymentMethod: { type: "paypal" },
    });
    await waitFor(() => expect(screen.getByTestId("DisplayPaymentMethodComponent")).toBeTruthy());
    await act(async () =>
      screen.getByText("clickHereToAddPaymentMethod").closest("button")!.click(),
    );
    expect(dialogs.open).toHaveBeenCalledWith(expect.anything(), {
      data: { subscriber: { type: "organization", data: organization } },
    });
    expect(last("DisplayPaymentMethodComponent").inputs.paymentMethod).toEqual({ type: "paypal" });
  });

  it("reloads payment data after a matching bank verification message", async () => {
    const { bankVerified$, billingClient } = setupOrganization();
    await waitFor(() => expect(screen.getByTestId("DisplayPaymentMethodComponent")).toBeTruthy());
    billingClient.getPaymentMethod.mockResolvedValue({ type: "bankAccount" });
    await act(async () => bankVerified$.next({ organizationId: "org-1" }));
    await waitFor(() =>
      expect(last("DisplayPaymentMethodComponent").inputs.paymentMethod).toEqual({
        type: "bankAccount",
      }),
    );
  });
});
