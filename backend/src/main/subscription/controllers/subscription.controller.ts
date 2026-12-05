import { Request, Response } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { BillingCycle } from "../constants";
import { PricingService, type Pricing } from "../services/pricing.service";
import { SubscriptionService } from "../services/subscription.service";

const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

// The platform's side (super admin).
export const getPricing = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await PricingService.get()));

export const savePricing = asyncHandler(async (req: Request, res: Response) => sendOk(res, await PricingService.save(req.validatedBody as Pricing), "Price saved"));

export const listSchoolPlans = asyncHandler(async (_req: Request, res: Response) => sendOk(res, await SubscriptionService.schools()));

export const setFreeTill = asyncHandler(async (req: Request, res: Response) => {
  await SubscriptionService.setFreeTill(idOf(req), (req.validatedBody as { freeTill: string }).freeTill);
  return sendOk(res, {}, "Free time changed");
});

// The school's side (its administrator).
export const getSubscription = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SubscriptionService.overview(req.user!.tenantId!)));

export const makeOrder = asyncHandler(async (req: Request, res: Response) => {
  const { cycle } = req.validatedBody as { cycle: BillingCycle };
  return sendCreated(res, await SubscriptionService.order(req.user!.tenantId!, cycle, req.user!.userId), "Order made");
});

export const confirmOrder = asyncHandler(async (req: Request, res: Response) => sendOk(res, await SubscriptionService.confirm(req.user!.tenantId!, idOf(req)), "Payment done"));
