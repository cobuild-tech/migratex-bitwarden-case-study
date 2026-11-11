import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";

import { AccountBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/account/account-billing-api.service.abstraction";
import { OrganizationBillingApiServiceAbstraction } from "@bitwarden/common/billing/abstractions/organizations/organization-billing-api.service.abstraction";
import { PaymentMethodType, TransactionType } from "@bitwarden/common/billing/enums";
import {
  BillingInvoiceResponse,
  BillingTransactionResponse,
} from "@bitwarden/common/billing/models/response/billing.response";
import { PlatformUtilsService } from "@bitwarden/common/platform/abstractions/platform-utils.service";

import {
  BillingHistory,
  BillingHistoryViewPage,
  OrganizationBillingHistoryPage,
  paymentMethodClasses,
} from "./billing-history";
import { renderWithServices } from "./billing-test-utils";

jest.mock("../web-header", () => ({
  WebHeader: ({ title }: { title: string }) => <h1>{title}</h1>,
}));

function invoice(id: string, paid: boolean): BillingInvoiceResponse {
  return {
    id,
    number: `INV-${id}`,
    date: "2026-01-15T00:00:00Z",
    amount: 10,
    paid,
    url: `https://inv/${id}`,
    pdfUrl: `https://pdf/${id}`,
  } as unknown as BillingInvoiceResponse;
}

function tx(createdDate: string, extra: Partial<BillingTransactionResponse> = {}) {
  return {
    createdDate,
    amount: 5,
    refunded: false,
    type: TransactionType.Charge,
    paymentMethodType: PaymentMethodType.Card,
    details: "Visa",
    ...extra,
  } as unknown as BillingTransactionResponse;
}

function setup({ selfHost = false, pages = [] as unknown[][][] } = {}) {
  // Each load calls open, paid, then transactions; the transactions call ends the page.
  let load = 0;
  const page = () => pages[load] ?? [[], [], []];
  const api = {
    getBillingInvoices: jest.fn((status: string) =>
      Promise.resolve(status === "open" ? page()[0] : page()[1]),
    ),
    getBillingTransactions: jest.fn(() => Promise.resolve(page()[2]).finally(() => load++)),
  };
  const r = renderWithServices(createElement(BillingHistoryViewPage), [
    [PlatformUtilsService, { isSelfHost: () => selfHost }],
    [AccountBillingApiServiceAbstraction, api],
  ]);
  return { api, ...r };
}

describe("BillingHistoryViewPage", () => {
  it("redirects to the subscription page when self-hosted and loads nothing", async () => {
    const { api, navigate } = setup({ selfHost: true });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith(["/settings/subscription"]));
    expect(api.getBillingInvoices).not.toHaveBeenCalled();
    // The tables still render (empty) before the redirect, as in Angular.
    expect(screen.getByText("noUnpaidInvoices")).toBeTruthy();
  });

  it("shows the spinner until the first load finishes", async () => {
    setup({ pages: [[[], [], []]] });
    expect(screen.getAllByText("loading").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByText("loading")).toBeNull());
  });

  it("loads the first page with no cursors", async () => {
    const { api } = setup({
      pages: [[[invoice("o1", false)], [invoice("p1", true)], [tx("2026-03-01T00:00:00Z")]]],
    });
    await screen.findByText("invoiceNumber:INV-o1");
    expect(api.getBillingInvoices).toHaveBeenCalledWith("open", null);
    expect(api.getBillingInvoices).toHaveBeenCalledWith("paid", null);
    expect(api.getBillingTransactions).toHaveBeenCalledWith(null);
    expect(screen.queryByText("loadMore")).toBeNull();
  });

  it("shows load more when any list fills a page, and pages with the last ids", async () => {
    const five = ["a", "b", "c", "d", "e"].map((id) => invoice(id, true));
    const { api } = setup({
      pages: [
        [[], five, [tx("2026-03-01T00:00:00Z")]],
        [[], [invoice("f", true)], []],
      ],
    });
    const button = await screen.findByText("loadMore");
    await act(async () => {
      fireEvent.click(button);
    });
    await screen.findByText("invoiceNumber:INV-f");
    expect(api.getBillingInvoices).toHaveBeenLastCalledWith("paid", "e");
    expect(api.getBillingInvoices).toHaveBeenCalledWith("open", null);
    expect(api.getBillingTransactions).toHaveBeenLastCalledWith("2026-03-01T00:00:00Z");
    expect(screen.queryByText("loadMore")).toBeNull();
  });
});

describe("OrganizationBillingHistoryPage", () => {
  it("loads organization history with the route id and pages using its existing contract", async () => {
    let page = 0;
    const api = {
      getBillingInvoices: jest.fn((_id: string, status: string) =>
        Promise.resolve(page === 0 && status === "paid" ? [invoice("p1", true)] : []),
      ),
      getBillingTransactions: jest.fn(() => Promise.resolve([]).finally(() => page++)),
    };
    renderWithServices(
      createElement(OrganizationBillingHistoryPage),
      [[OrganizationBillingApiServiceAbstraction, api]],
      {},
      { organizationId: "org-1" },
    );
    await screen.findByText("invoiceNumber:INV-p1");
    expect(api.getBillingInvoices).toHaveBeenCalledWith("org-1", "open", null);
    expect(api.getBillingInvoices).toHaveBeenCalledWith("org-1", "paid", null);
    expect(api.getBillingTransactions).toHaveBeenCalledWith("org-1", null);
    // The Angular organization page uses <= 5 (unlike the account page), so preserve it.
    const button = await screen.findByText("loadMore");
    await act(async () => fireEvent.click(button));
    expect(api.getBillingInvoices).toHaveBeenLastCalledWith("org-1", "paid", "p1");
  });
});

describe("BillingHistory", () => {
  it("shows the empty messages and hides the transactions table when empty", () => {
    const { container } = renderWithServices(
      createElement(BillingHistory, { openInvoices: [], paidInvoices: [], transactions: [] }),
      [],
    );
    expect(screen.getByText("noUnpaidInvoices")).toBeTruthy();
    expect(screen.getByText("noPaidInvoices")).toBeTruthy();
    expect(screen.getByText("noTransactions")).toBeTruthy();
    // Both invoice tables render even when empty; the transactions table does not.
    expect(container.querySelectorAll("bit-table").length).toBe(2);
    expect(screen.getByText(/chargesStatement:BITWARDEN/)).toBeTruthy();
  });

  it("renders invoice links, amounts and paid state", () => {
    renderWithServices(
      createElement(BillingHistory, {
        openInvoices: [invoice("o1", false)],
        paidInvoices: [],
        transactions: [],
      }),
      [],
    );
    const link = screen.getByText("invoiceNumber:INV-o1").closest("a")!;
    expect(link.getAttribute("href")).toBe("https://inv/o1");
    expect(link.getAttribute("title")).toBe("viewInvoice");
    expect(screen.getByLabelText("downloadInvoice").getAttribute("href")).toBe("https://pdf/o1");
    expect(screen.getByText("$10.00")).toBeTruthy();
    expect(screen.getByText("unpaid", { selector: "span" })).toBeTruthy();
  });

  it("renders transaction type, method icon and refunded strike", () => {
    const { container } = renderWithServices(
      createElement(BillingHistory, {
        openInvoices: [],
        paidInvoices: [],
        transactions: [
          tx("2026-02-01", { type: TransactionType.Refund, refunded: true }),
          tx("2026-02-02", { paymentMethodType: PaymentMethodType.PayPal }),
        ],
      }),
      [],
    );
    expect(screen.getByText("refundNoun")).toBeTruthy();
    expect(screen.getByText("chargeNoun")).toBeTruthy();
    const struck = container.querySelector(".text-strike")!;
    expect(struck.getAttribute("title")).toBe("refunded");
    expect(container.querySelector(".bwi-paypal.text-primary")).toBeTruthy();
  });

  it("maps payment method classes like Angular", () => {
    expect(paymentMethodClasses(PaymentMethodType.Card)).toEqual(["bwi-credit-card"]);
    expect(paymentMethodClasses(PaymentMethodType.WireTransfer)).toEqual(["bwi-billing"]);
    expect(paymentMethodClasses(PaymentMethodType.BitPay)).toEqual(["bwi-bitcoin text-warning"]);
    expect(paymentMethodClasses(PaymentMethodType.Credit)).toEqual([]);
  });
});
