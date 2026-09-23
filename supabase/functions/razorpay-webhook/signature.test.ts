import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { hmacSha256Hex, timingSafeEqual, verifyRazorpaySignature } from "./signature";

const SECRET = "whsec_test_only";
const BODY = JSON.stringify({
  event: "payment.captured",
  payload: { payment: { entity: { id: "pay_1", order_id: "order_1" } } },
});
const sign = (body: string, secret = SECRET) =>
  createHmac("sha256", secret).update(body).digest("hex");

describe("hmacSha256Hex", () => {
  it("matches Node's HMAC-SHA256 (what Razorpay computes)", async () => {
    expect(await hmacSha256Hex(BODY, SECRET)).toBe(sign(BODY));
  });
});

describe("timingSafeEqual", () => {
  it("is true only for identical strings", () => {
    expect(timingSafeEqual("abc", "abc")).toBe(true);
    expect(timingSafeEqual("abc", "abd")).toBe(false);
    expect(timingSafeEqual("abc", "abcd")).toBe(false);
    expect(timingSafeEqual("", "")).toBe(true);
  });
});

describe("verifyRazorpaySignature", () => {
  it("accepts a correct signature", async () => {
    expect(await verifyRazorpaySignature(BODY, sign(BODY), SECRET)).toBe(true);
  });

  it("accepts an upper-case hex signature", async () => {
    expect(await verifyRazorpaySignature(BODY, sign(BODY).toUpperCase(), SECRET)).toBe(true);
  });

  it("rejects a body changed after signing (e.g. a swapped order id)", async () => {
    const tampered = BODY.replace("order_1", "order_2");
    expect(await verifyRazorpaySignature(tampered, sign(BODY), SECRET)).toBe(false);
  });

  it("rejects a signature made with a different secret", async () => {
    expect(await verifyRazorpaySignature(BODY, sign(BODY, "other"), SECRET)).toBe(false);
  });

  it("rejects a missing, empty or truncated signature", async () => {
    expect(await verifyRazorpaySignature(BODY, null, SECRET)).toBe(false);
    expect(await verifyRazorpaySignature(BODY, "", SECRET)).toBe(false);
    expect(await verifyRazorpaySignature(BODY, sign(BODY).slice(0, 63), SECRET)).toBe(false);
  });

  it("rejects everything when no secret is configured", async () => {
    expect(await verifyRazorpaySignature(BODY, sign(BODY, ""), "")).toBe(false);
  });
});
