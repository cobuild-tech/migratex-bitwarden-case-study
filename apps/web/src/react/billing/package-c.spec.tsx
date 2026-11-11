import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { createElement, createRef } from "react";
import { of } from "rxjs";

import { I18nService } from "@bitwarden/common/platform/abstractions/i18n.service";
import { LogService } from "@bitwarden/common/platform/abstractions/log.service";
import { ToastService } from "@bitwarden/react-components";

import { OrganizationWarningsService } from "../../app/billing/organizations/warnings/services";
import { BraintreeService, StripeService } from "../../app/billing/services";

import {
  OrganizationFreeTrialWarning,
  OrganizationScheduledPriceIncreaseWarning,
} from "./billing-warnings";
import {
  BillingAddressFields,
  EnterBillingAddress,
  getBillingAddressFromFields,
} from "./enter-billing-address";
import {
  emptyPaymentMethod,
  EnterPaymentMethod,
  EnterPaymentMethodHandle,
} from "./enter-payment-method";
import { renderWithServices } from "./billing-test-utils";

const i18n = {
  t: jest.fn((key: string, ...args: unknown[]) =>
    [key, ...args.filter((value) => value !== undefined)].join(":"),
  ),
};

describe("EnterBillingAddress", () => {
  const fields = (overrides: Partial<BillingAddressFields> = {}): BillingAddressFields => ({
    country: "CA",
    postalCode: "A1A 1A1",
    line1: "1 Main",
    line2: null,
    city: "Toronto",
    state: "ON",
    taxId: "987654321",
    ...overrides,
  });

  it("normalizes and resolves multi-format tax IDs", () => {
    expect(getBillingAddressFromFields(fields({ taxId: " 987654321 " })).taxId).toEqual({
      code: "ca_bn",
      value: "987654321",
    });
    expect(
      getBillingAddressFromFields(fields({ country: "GB", taxId: "gb123456789" })).taxId,
    ).toEqual({ code: "gb_vat", value: "GB123456789" });
    expect(getBillingAddressFromFields(fields({ country: "ZZ", taxId: "123" })).taxId).toBeNull();
  });

  it("shows the matching hint and clears tax ID when the country stops supporting it", async () => {
    const onChange = jest.fn();
    renderWithServices(
      <EnterBillingAddress
        scenario={{
          type: "update",
          supportsTaxId: true,
          existing: {
            ...fields(),
            taxId: { code: "ca_bn", value: "987654321" },
          },
        }}
        onChange={onChange}
      />,
      [[I18nService, i18n]],
    );
    expect(screen.getByText("recognizedTaxIdFormat:Canadian Business Number")).toBeTruthy();

    fireEvent.mouseDown(screen.getByTestId("country"));
    fireEvent.click(screen.getByText("United States"));
    await waitFor(() => {
      expect(screen.queryByTestId("tax-id")).toBeNull();
      expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ taxId: null }));
    });
  });
});

describe("EnterPaymentMethod", () => {
  const stripe = {
    loadStripe: jest.fn(),
    unloadStripe: jest.fn(),
    mountElements: jest.fn(),
    createSetupIntent: jest.fn().mockResolvedValue("secret"),
    setupCardPaymentMethod: jest.fn().mockResolvedValue("card-token"),
    setupBankAccountPaymentMethod: jest.fn().mockResolvedValue("bank-token"),
  };
  const braintree = {
    loadBraintree: jest.fn(),
    createDropin: jest.fn(),
    requestPaymentMethod: jest.fn().mockResolvedValue("paypal-token"),
  };

  const renderPayment = (props: Record<string, unknown> = {}) => {
    const ref = createRef<EnterPaymentMethodHandle>();
    const result = renderWithServices(createElement(EnterPaymentMethod, { ref, ...props }), [
      [I18nService, i18n],
      [LogService, { error: jest.fn() }],
      [StripeService, stripe],
      [BraintreeService, braintree],
      [ToastService, { showToast: jest.fn() }],
    ]);
    return { ...result, ref };
  };

  beforeEach(() => jest.clearAllMocks());

  it("loads isolated Stripe/Braintree instances and unloads Stripe", () => {
    const { unmount } = renderPayment();
    expect(stripe.loadStripe).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({ cardNumber: expect.stringContaining("stripe-card-number") }),
      true,
    );
    expect(braintree.loadBraintree).toHaveBeenCalled();
    unmount();
    expect(stripe.unloadStripe).toHaveBeenCalled();
  });

  it("tokenizes cards and rejects account credit", async () => {
    const value = emptyPaymentMethod();
    const { ref, unmount } = renderPayment({ value });
    await expect(ref.current!.tokenize()).resolves.toEqual({ type: "card", token: "card-token" });
    expect(stripe.setupCardPaymentMethod).toHaveBeenCalledWith(
      expect.any(String),
      "secret",
      undefined,
    );

    unmount();
    const accountCredit = renderPayment({
      value: { ...value, type: "accountCredit" },
      showAccountCredit: true,
    });
    await expect(accountCredit.ref.current!.tokenize()).rejects.toThrow("non-tokenizable");
  });

  it("validates bank fields before tokenization", async () => {
    const { ref } = renderPayment({ value: { ...emptyPaymentMethod(), type: "bankAccount" } });
    act(() => expect(ref.current!.validate()).toBe(false));
    await act(async () => {
      await expect(ref.current!.tokenize()).rejects.toThrow("invalid bank account");
    });
  });
});

describe("billing warnings", () => {
  it("renders free-trial actions and emits clicks", () => {
    const onClick = jest.fn();
    renderWithServices(
      <OrganizationFreeTrialWarning
        organization={{ id: "org", name: "Acme" } as never}
        onClick={onClick}
      />,
      [
        [I18nService, i18n],
        [
          OrganizationWarningsService,
          { getFreeTrialWarning$: () => of({ message: "5 days", isSalesAssisted: false }) },
        ],
      ],
    );
    fireEvent.click(screen.getByText("clickHereToAddPaymentMethod").closest("button")!);
    expect(onClick).toHaveBeenCalled();
  });

  it("formats scheduled prices and dates in UTC", async () => {
    renderWithServices(
      <OrganizationScheduledPriceIncreaseWarning organization={{ id: "org" } as never} />,
      [
        [I18nService, i18n],
        [
          OrganizationWarningsService,
          {
            getScheduledPriceIncreaseWarning$: () =>
              of({
                seatPrice: 6.5,
                effectiveDate: new Date("2026-07-15T02:00:00Z"),
                cadence: "annually",
              }),
          },
        ],
      ],
    );
    await waitFor(() =>
      expect(i18n.t).toHaveBeenCalledWith(
        "scheduledPriceIncreaseWarningAnnually",
        "$6.50",
        "July 15, 2026",
      ),
    );
  });
});
