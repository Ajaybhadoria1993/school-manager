import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";

const API = "https://api.razorpay.com/v1";
const TIMEOUT_MS = 15_000;

/** Whether payments go through Razorpay: both the key id and the secret are set (a test key `rzp_test_...` moves no money). */
export const isRazorpayOn = () => Boolean(env.razorpay.keyId && env.razorpay.keySecret);

const signed = (secret: string, text: string) => createHmac("sha256", secret).update(text).digest("hex");

/** Constant-time compare of two hex signatures; false for a missing or differently long one. */
function same(expected: string, given: string | undefined): boolean {
  if (!given) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
}

export interface GatewayOrder {
  id: string;
  amount: number;
}

export class RazorpayService {
  /** What the browser needs to open Razorpay checkout: the public key id (the secret never leaves the server). */
  static publicKey = () => env.razorpay.keyId;

  /** An order at Razorpay for this many rupees. The amount is the server's own: never taken from the browser. */
  static async createOrder(rupees: number, receipt: string, notes: Record<string, string>): Promise<GatewayOrder> {
    const response = await fetch(`${API}/orders`, {
      method: "POST",
      headers: { Authorization: `Basic ${Buffer.from(`${env.razorpay.keyId}:${env.razorpay.keySecret}`).toString("base64")}`, "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Math.round(rupees * 100), currency: "INR", receipt, notes: { product: "educentrex", ...notes } }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch((err: unknown) => {
      reportError(new Error(`Razorpay order not made: no answer (${err instanceof Error ? err.message : String(err)})`), { source: "razorpay", tenantId: notes.school });
      return null;
    });
    if (response && !response.ok) {
      // Razorpay's reason (a wrong key, a key id without its secret, a too small amount) is for the server's log and the super admin's School
      // health: the school sees only that it failed.
      const reason = await response.text().catch(() => "");
      reportError(new Error(`Razorpay order not made: HTTP ${response.status} ${reason.slice(0, 300)}`), { source: "razorpay", tenantId: notes.school });
    }
    if (!response?.ok) throw new ApiError(502, "The payment service did not answer. Please try again.", undefined, "PAYMENT_GATEWAY_ERROR");
    const order = (await response.json()) as { id?: string; amount?: number };
    if (!order.id) throw new ApiError(502, "The payment service did not answer. Please try again.", undefined, "PAYMENT_GATEWAY_ERROR");
    return { id: order.id, amount: order.amount ?? 0 };
  }

  /** The signature checkout gives the browser: HMAC of "order_id|payment_id" with the key secret. */
  static paymentIsGenuine(orderId: string, paymentId: string, signature: string | undefined): boolean {
    // With no key secret the signature would be signed with nothing, which anyone can do: nothing is genuine then.
    if (!env.razorpay.keySecret) return false;
    return same(signed(env.razorpay.keySecret, `${orderId}|${paymentId}`), signature);
  }

  /** The signature of a webhook call: HMAC of the exact bytes received, with the webhook secret. False when no webhook secret is set. */
  static webhookIsGenuine(rawBody: Buffer | undefined, signature: string | undefined): boolean {
    return Boolean(env.razorpay.webhookSecret && rawBody) && same(signed(env.razorpay.webhookSecret, rawBody!.toString("utf8")), signature);
  }
}
