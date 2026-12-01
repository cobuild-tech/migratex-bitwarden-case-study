import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { mock } from "jest-mock-extended";
import { createElement, forwardRef, useImperativeHandle } from "react";

import { Provider } from "@bitwarden/common/admin-console/models/domain/provider";
import { DialogService, ToastService , DialogScope } from "@bitwarden/react-components";

import { SubscriberBillingClient } from "../../app/billing/clients/subscriber-billing.client";

import { renderWithServices } from "./billing-test-utils";
import {
  openRequirePaymentMethodDialog,
  RequirePaymentMethodDialog,
  RequirePaymentMethodDialogData,
} from "./payment-dialogs";

const tokenize = jest.fn();
let valid = true;
jest.mock("./enter-payment-method", () => ({
  emptyPaymentMethod: () => ({
    type: "card",
    bankAccount: {},
    billingAddress: { country: "US", postalCode: "90210" },
  }),
  EnterPaymentMethod: forwardRef(function EnterPaymentMethod(_props, ref) {
    useImperativeHandle(ref, () => ({ validate: () => valid, tokenize }));
    return createElement("div", { "data-testid": "enter-payment-method" });
  }),
}));

const provider = { id: "provider-1", name: "Provider" } as Provider;
const data: RequirePaymentMethodDialogData = {
  subscriber: { type: "provider", data: provider },
  callout: { type: "danger", title: "Unpaid invoices", message: "Add a payment method." },
};

function setup() {
  valid = true;
  tokenize.mockResolvedValue({ type: "card", token: "tok_1" });
  const billing = mock<SubscriberBillingClient>();
  const toast = mock<ToastService>();
  const ref = { isDrawer: false, close: jest.fn().mockResolvedValue(undefined) };
  renderWithServices(
    createElement(
      DialogScope,
      { dialogRef: ref as never, data },
      createElement(RequirePaymentMethodDialog),
    ),
    [
      [SubscriberBillingClient, billing],
      [ToastService, toast],
    ],
  );
  return { billing, toast, ref };
}

describe("RequirePaymentMethodDialog", () => {
  it("opens without a way to dismiss it", () => {
    const dialogs = mock<DialogService>();
    openRequirePaymentMethodDialog(dialogs, data);

    expect(dialogs.open).toHaveBeenCalledWith(RequirePaymentMethodDialog, {
      data,
      disableClose: true,
    });
  });

  it("shows the callout and saves the payment method with the billing address", async () => {
    const { billing, toast, ref } = setup();
    const paymentMethod = { type: "card", brand: "visa", last4: "4242", expiration: "01/30" };
    billing.updatePaymentMethod.mockResolvedValue({
      type: "success",
      value: paymentMethod,
    } as never);

    expect(screen.getByText("Unpaid invoices")).toBeTruthy();
    expect(screen.getByText("Add a payment method.")).toBeTruthy();
    expect(screen.queryByText("cancel")).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByText("save"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith({ type: "success", paymentMethod }));
    expect(billing.updatePaymentMethod).toHaveBeenCalledWith(
      data.subscriber,
      { type: "card", token: "tok_1" },
      { country: "US", postalCode: "90210" },
    );
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "success", message: "paymentMethodUpdated" }),
    );
  });

  it("closes with an error result when saving fails", async () => {
    const { billing, toast, ref } = setup();
    billing.updatePaymentMethod.mockResolvedValue({ type: "error", message: "declined" } as never);

    await act(async () => {
      fireEvent.click(screen.getByText("save"));
    });

    await waitFor(() => expect(ref.close).toHaveBeenCalledWith({ type: "error" }));
    expect(toast.showToast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "error", message: "declined" }),
    );
  });

  it("does nothing when the payment form is invalid", async () => {
    const { billing } = setup();
    valid = false;

    await act(async () => {
      fireEvent.click(screen.getByText("save"));
    });

    expect(billing.updatePaymentMethod).not.toHaveBeenCalled();
  });
});
