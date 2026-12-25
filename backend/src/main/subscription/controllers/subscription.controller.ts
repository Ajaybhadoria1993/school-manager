import { Request, Response } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import { ApiError } from "../../../utils/ApiError";
import type { BillingCycle, Tier } from "../constants";
import { PricingService, type Offers, type Pricing } from "../services/pricing.service";
import { RazorpayService } from "../services/razorpay.service";
import { SubscriptionService } from "../services/subscription.service";

const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

// The platform's side (super admin).
export const getPricing = asyncHandler(async (_req: Request, res: Response) => {
  // Only the slabs, the yearly discount and the free months: the Basic plan and the GST have their own list (getOffers).
  const { slabs, yearlyDiscountPercent, freeMonths } = await PricingService.get();
  return sendOk(res, { slabs, yearlyDiscountPercent, freeMonths });
});

export const getOffers = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await PricingService.offers()));

export const saveOffers = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PricingService.saveOffers(req.validatedBody as Offers), "Price saved"));

export const savePricing = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PricingService.save(req.validatedBody as Pricing), "Price saved"));

export const listSchoolPlans = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await SubscriptionService.schools()));

export const schoolPlan = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SubscriptionService.planOf(String(req.params.id))));
export const listPayments = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await SubscriptionService.payments()));

export const setFreeTill = asyncHandler(async (req: Request, res: Response) => {
  await SubscriptionService.setFreeTill(idOf(req), (req.validatedBody as { freeTill: string }).freeTill);
  return sendOk(res, {}, "Free time changed");
});

// The school's side (its administrator).
export const getSubscription = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SubscriptionService.overview(req.user!.tenantId!)));

export const makeOrder = asyncHandler(async (req: Request, res: Response) => {
  const input = req.validatedBody as { cycle: BillingCycle; tier?: Tier; addon?: boolean; addonOnly?: boolean };
  return sendCreated(res, await SubscriptionService.order(req.user!.tenantId!, input, req.user!.userId), "Order made");
});

export const confirmOrder = asyncHandler(async (req: Request, res: Response) => {
  const { razorpayPaymentId, razorpaySignature } = req.validatedBody as { razorpayPaymentId?: string; razorpaySignature?: string };
  const proof = { paymentId: razorpayPaymentId, signature: razorpaySignature };
  return sendOk(res, await SubscriptionService.confirm(req.user!.tenantId!, idOf(req), proof), "Payment done");
});

/** Razorpay tells us a payment was taken. Public, so the only proof is the signature over the exact bytes; anything else is refused. */
export const razorpayWebhook = asyncHandler(async (req: Request, res: Response) => {
  const raw = (req as Request & { rawBody?: Buffer }).rawBody;
  if (!RazorpayService.webhookIsGenuine(raw, req.header("x-razorpay-signature"))) throw ApiError.badRequest("The signature is not right.", "WEBHOOK_SIGNATURE");
  const body = req.body as { event?: string; payload?: { payment?: { entity?: { id?: string; order_id?: string } } } };
  const payment = body.payload?.payment?.entity;
  if ((body.event === "payment.captured" || body.event === "order.paid") && payment?.id && payment.order_id) {
    await SubscriptionService.confirmFromGateway(payment.order_id, payment.id);
  }
  // Anything else is acknowledged and ignored, so Razorpay stops sending it.
  return sendOk(res, {});
});
