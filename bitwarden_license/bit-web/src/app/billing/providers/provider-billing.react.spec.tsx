import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { BehaviorSubject, of, Subject } from "rxjs";

import { ProviderService } from "@bitwarden/common/admin-console/abstractions/provider.service";
import { ProviderType } from "@bitwarden/common/admin-console/enums";
import { AccountService } from "@bitwarden/common/auth/abstractions/account.service";
import { BillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions";
import { InvoiceResponse } from "@bitwarden/common/billing/models/response/invoices.response";
import { ProviderSubscriptionResponse } from "@bitwarden/common/billing/models/response/provider-subscription-response";
import { ConfigService } from "@bitwarden/common/platform/abstractions/config/config.service";
import { FileDownloadService } from "@bitwarden/common/platform/abstractions/file-download/file-download.service";
import { MessageListener } from "@bitwarden/messaging";
import { SubscriberBillingClient } from "@bitwarden/web-vault/app/billing/clients";
import { BillingNotificationService } from "@bitwarden/web-vault/app/billing/services/billing-notification.service";
import { renderWithServices } from "@bitwarden/web-vault/react/billing/billing-test-utils";

import {
  ProviderBillingHistoryPage,
  expandInvoiceStatus,
} from "./billing-history/provider-billing-history.react";
import { ProviderPaymentDetailsPage } from "./payment-details/provider-payment-details.react";
import {
  activePlans,
  formattedCost,
  ProviderSubscriptionPage,
  titleCase,
} from "./subscription/provider-subscription.react";
import { ProviderWarningsService } from "./warnings/services";

type HostedProps = {
  component: { name: string };
  inputs: Record<string, unknown>;
  outputs?: Record<string, (value: unknown) => void>;
};
const hosted: HostedProps[] = [];
jest.mock("@bitwarden/web-vault/react/billing/payment-display", () => ({
  DisplayPaymentMethod: (props: Record<string, unknown>) => {
    hosted.push({
      component: { name: "DisplayPaymentMethodComponent" },
      inputs: { subscriber: props.subscriber, paymentMethod: props.paymentMethod },
      outputs: { updated: props.onUpdated as (value: never) => void },
    });
    return null;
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
    return null;
  },
  DisplayAccountCredit: (props: Record<string, unknown>) => {
    hosted.push({ component: { name: "DisplayAccountCreditComponent" }, inputs: props });
    return null;
  },
}));

const config: [unknown, unknown] = [
  ConfigService,
  { getFeatureFlag$: () => of(false), getFeatureFlag: async () => false },
];

describe("provider subscription", () => {
  const plan = (over: Record<string, unknown>) => ({
    planName: "Teams (Monthly)",
    seatMinimum: 10,
    purchasedSeats: 0,
    cost: 40,
    cadence: "Monthly",
    ...over,
  });

  it("filters active plans and computes the discounted seat cost", () => {
    const plans = [plan({}), plan({ seatMinimum: 0 }), plan({ purchasedSeats: 2 })];
    expect(activePlans({ plans } as unknown as ProviderSubscriptionResponse)).toHaveLength(2);
    expect(formattedCost(40, 10, 0, 25)).toBe(3);
    expect(titleCase("next CHARGE date")).toBe("Next Charge Date");
  });

  it("renders status, plan rows, discount and total", async () => {
    renderWithServices(
      <ProviderSubscriptionPage />,
      [
        config,
        [
          BillingApiServiceAbstraction,
          {
            getProviderSubscription: jest.fn(async () => ({
              status: "past_due",
              providerType: ProviderType.Msp,
              discountPercentage: 25,
              collectionMethod: "send_invoice",
              currentPeriodEndDate: "2026-12-01T00:00:00Z",
              suspension: {
                suspensionDate: "2026-12-15T00:00:00Z",
                unpaidPeriodEndDate: "2026-11-01T00:00:00Z",
                gracePeriod: 14,
              },
              plans: [
                plan({}),
                plan({
                  planName: "Enterprise (Annual)",
                  cadence: "Annual",
                  purchasedSeats: 1,
                  seatMinimum: 0,
                  cost: 60,
                }),
              ],
            })),
          },
        ],
        [BillingNotificationService, { handleError: jest.fn() }],
      ],
      {},
      { providerId: "p1" },
    );
    expect(await screen.findByText("managedServiceProvider")).toBeTruthy();
    expect(screen.getByText("pastDueWarningForSendInvoice:14:Dec 15, 2026")).toBeTruthy();
    expect(screen.getByText("providerDiscount:25")).toBeTruthy();
    expect(screen.getByText("Teams orgSeats (monthly) ×10 @ $3.00")).toBeTruthy();
    expect(screen.getByText("Enterprise orgSeats (annually) × @ $45.00")).toBeTruthy();
    expect(screen.getByText(/\$75\.00/)).toBeTruthy();
  });

  it("reports load errors through the billing notification service", async () => {
    const handleError = jest.fn();
    renderWithServices(
      <ProviderSubscriptionPage />,
      [
        config,
        [
          BillingApiServiceAbstraction,
          { getProviderSubscription: jest.fn().mockRejectedValue("x") },
        ],
        [BillingNotificationService, { handleError }],
      ],
      {},
      { providerId: "p1" },
    );
    await waitFor(() => expect(handleError).toHaveBeenCalledWith("x"));
  });
});

describe("provider payment details", () => {
  it("loads the view, hosts the displays, and refreshes on bank verification", async () => {
    hosted.length = 0;
    const provider = { id: "p1" };
    const messages$ = new Subject<{ providerId: string; adminId: string }>();
    const refresh = new BehaviorSubject<string | null>(null);
    const billingClient = {
      getPaymentMethod: jest.fn(async () => ({ type: "card" })),
      getBillingAddress: jest.fn(async () => ({ taxId: null })),
      getCredit: jest.fn(async () => 5),
    };
    const warnings = {
      getTaxIdWarning$: jest.fn(() => of("tax_id_missing")),
      taxIdWarningRefreshed$: refresh,
      refreshTaxIdWarning: jest.fn(),
    };
    renderWithServices(
      <ProviderPaymentDetailsPage />,
      [
        config,
        [AccountService, { activeAccount$: of({ id: "admin" }) }],
        [ProviderService, { get$: jest.fn(() => of(provider)) }],
        [SubscriberBillingClient, billingClient],
        [ProviderWarningsService, warnings],
        [MessageListener, { messages$: () => messages$ }],
      ],
      {},
      { providerId: "p1" },
    );
    await waitFor(() => expect(hosted.some((h) => h.inputs?.credit === 5)).toBe(true));
    const address = hosted.filter((h) => h.inputs && "taxIdWarning" in h.inputs).pop()!;
    expect(address.inputs.taxIdWarning).toBe("tax_id_missing");
    expect(address.inputs.subscriber).toEqual({ type: "provider", data: provider });

    act(() => address.outputs!.updated({ taxId: "new" }));
    expect(warnings.refreshTaxIdWarning).toHaveBeenCalled();

    const calls = billingClient.getPaymentMethod.mock.calls.length;
    act(() => messages$.next({ providerId: "p1", adminId: "someone-else" }));
    expect(billingClient.getPaymentMethod).toHaveBeenCalledTimes(calls);
    act(() => messages$.next({ providerId: "p1", adminId: "admin" }));
    await waitFor(() => expect(billingClient.getPaymentMethod).toHaveBeenCalledTimes(calls + 1));
  });
});

describe("provider billing history", () => {
  it("expands invoice statuses like Angular", () => {
    const now = new Date("2026-06-01");
    expect(
      expandInvoiceStatus(
        { status: "open", dueDate: "2026-01-01" } as unknown as InvoiceResponse,
        now,
      ),
    ).toBe("unpaid");
    expect(
      expandInvoiceStatus(
        { status: "open", dueDate: "2027-01-01" } as unknown as InvoiceResponse,
        now,
      ),
    ).toBe("open");
    expect(
      expandInvoiceStatus({ status: "draft" } as unknown as InvoiceResponse, now),
    ).toBeUndefined();
  });

  it("lists invoices and downloads the client report with the dated name", async () => {
    const download = jest.fn();
    renderWithServices(
      <ProviderBillingHistoryPage />,
      [
        config,
        [
          BillingApiServiceAbstraction,
          {
            getProviderInvoices: jest.fn(async () => ({
              invoices: [
                {
                  id: "i1",
                  number: "INV-1",
                  date: "2026-03-04T00:00:00Z",
                  total: 12.5,
                  status: "paid",
                  url: "https://x",
                },
              ],
            })),
            getProviderClientInvoiceReport: jest.fn(async () => "csv"),
          },
        ],
        [BillingNotificationService, { handleError: jest.fn() }],
        [FileDownloadService, { download }],
      ],
      {},
      { providerId: "p1" },
    );
    expect(await screen.findByText("INV-1")).toBeTruthy();
    expect(screen.getByText("$12.50")).toBeTruthy();
    expect(screen.getByText("Paid")).toBeTruthy();
    expect(screen.queryByText("noInvoicesToList")).toBeNull();
    fireEvent.click(screen.getByText("downloadCSV"));
    await waitFor(() =>
      expect(download).toHaveBeenCalledWith({
        fileName: "bitwarden_provider-billing-history_20260304_INV-1",
        blobData: "csv",
        blobOptions: { type: "text/csv" },
      }),
    );
  });

  it("shows the empty state", async () => {
    renderWithServices(
      <ProviderBillingHistoryPage />,
      [
        config,
        [
          BillingApiServiceAbstraction,
          { getProviderInvoices: jest.fn(async () => ({ invoices: [] })) },
        ],
        [BillingNotificationService, { handleError: jest.fn() }],
        [FileDownloadService, { download: jest.fn() }],
      ],
      {},
      { providerId: "p1" },
    );
    expect(await screen.findByText("noInvoicesToList")).toBeTruthy();
  });
});
