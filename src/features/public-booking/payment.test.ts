import { describe, expect, it, vi } from "vitest";

import { buildCheckoutOptions, formatRupees } from "./payment";

describe("formatRupees", () => {
  it("formats whole rupees with no decimals", () => {
    expect(formatRupees(99)).toBe("₹99");
    expect(formatRupees(49)).toBe("₹49");
  });

  it("keeps decimals for non-whole amounts", () => {
    expect(formatRupees(49.5)).toBe("₹49.50");
  });
});

describe("buildCheckoutOptions", () => {
  it("carries amount/order/prefill through untouched", () => {
    const onSuccess = vi.fn();
    const onDismiss = vi.fn();
    const opts = buildCheckoutOptions({
      keyId: "rzp_test_123",
      amount: 9900,
      currency: "INR",
      orderId: "order_abc",
      venueName: "WAGMI Gaming Lounge",
      stationName: "PS5-1",
      customerName: "Tanay",
      customerPhone: "9324175074",
      onSuccess,
      onDismiss,
    });
    expect(opts.key).toBe("rzp_test_123");
    expect(opts.amount).toBe(9900);
    expect(opts.order_id).toBe("order_abc");
    expect(opts.prefill).toEqual({ name: "Tanay", contact: "9324175074" });
    expect(opts.description).toContain("PS5-1");
  });

  it("wires handler and dismiss callbacks", () => {
    const onSuccess = vi.fn();
    const onDismiss = vi.fn();
    const opts = buildCheckoutOptions({
      keyId: "k",
      amount: 100,
      currency: "INR",
      orderId: "o",
      venueName: "V",
      stationName: "S",
      customerName: "N",
      customerPhone: "P",
      onSuccess,
      onDismiss,
    });
    opts.handler({
      razorpay_payment_id: "pay_1",
      razorpay_order_id: "o",
      razorpay_signature: "sig",
    });
    expect(onSuccess).toHaveBeenCalledWith("pay_1");
    opts.modal?.ondismiss?.();
    expect(onDismiss).toHaveBeenCalled();
  });
});
