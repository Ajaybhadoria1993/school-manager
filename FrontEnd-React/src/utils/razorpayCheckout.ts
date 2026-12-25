/** Razorpay's checkout window (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/). Loaded only when a school pays. */

export interface CheckoutResult {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface CheckoutOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: "INR";
  name: string;
  description: string;
  handler: (result: CheckoutResult) => void;
  modal: { ondismiss: () => void };
  theme?: { color: string };
}

interface CheckoutWindow {
  open: () => void;
  on: (event: "payment.failed", callback: (failure: { error?: { description?: string } }) => void) => void;
}

type CheckoutConstructor = new (options: CheckoutOptions) => CheckoutWindow;

declare global {
  interface Window {
    Razorpay?: CheckoutConstructor;
  }
}

const SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

function loadScript(): Promise<CheckoutConstructor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SCRIPT;
    script.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay did not load")));
    script.onerror = () => reject(new Error("Razorpay did not load"));
    document.head.appendChild(script);
  });
}

/**
 * Opens checkout for an order the server made. Resolves with what Razorpay gives after the payment (the server checks its signature),
 * or null when the school closes the window; rejects only when checkout cannot load. A failed attempt does not end it: Razorpay keeps its window
 * open for another try, so `onFailed` is told and the wait goes on until the payment succeeds or the window is closed.
 */
export async function payWithRazorpay(
  order: { keyId: string; orderId: string; amountPaise: number },
  description: string,
  onFailed?: (message: string) => void
): Promise<CheckoutResult | null> {
  const Checkout = await loadScript();
  return new Promise((resolve) => {
    const window_ = new Checkout({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amountPaise,
      currency: "INR",
      name: "EduCentrex",
      description,
      handler: resolve,
      modal: { ondismiss: () => resolve(null) },
    });
    window_.on("payment.failed", (failure) => onFailed?.(failure.error?.description ?? "The payment failed. You can try again in the payment window."));
    window_.open();
  });
}
