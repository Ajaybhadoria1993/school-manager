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
 * or null when the school closes the window; rejects when it fails or cannot load.
 */
export async function payWithRazorpay(order: { keyId: string; orderId: string; amountPaise: number }, description: string): Promise<CheckoutResult | null> {
  const Checkout = await loadScript();
  return new Promise((resolve, reject) => {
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
    window_.on("payment.failed", (failure) => reject(new Error(failure.error?.description ?? "The payment failed.")));
    window_.open();
  });
}
