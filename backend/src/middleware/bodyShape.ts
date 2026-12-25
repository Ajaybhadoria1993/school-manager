import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError";

/**
 * The most things one request may hold: every item of every list and every key of every object, at any depth, added together. The biggest
 * thing the app really sends is a fee upload of 2000 rows of 7 keys (16 001); this is three times that. Counted over the WHOLE body, not
 * per list, so many small lists cannot add up to what one big list may not.
 *
 * Why: validating a body costs time and memory for every wrong item (zod keeps one error each, and `.max()` on a list does not stop it:
 * GHSA-mrhx-c7xc-m3w5), and a 1 MB body can hold 450 000 of them, which holds up the one process every school shares. With this ceiling
 * the work a request can cause has a ceiling too, whatever the route's schema is.
 */
export const MAX_BODY_ITEMS = 50_000;

/** The deepest a body may nest. Real forms go 4 or 5 levels; anything deeper only tires the readers of the body (a recursive reader overflows its stack). */
export const MAX_BODY_DEPTH = 32;

/**
 * What is wrong with the shape of a body, or null. It never recurses (a body nested a hundred thousand levels cannot overflow it), counts a
 * list by its length without walking it, and stops at the first answer, so it costs about as much as a request that is allowed.
 */
export function bodyShapeProblem(body: unknown): "items" | "depth" | null {
  if (typeof body !== "object" || body === null) return null;
  let count = 0;
  const pending: Array<{ value: object; depth: number }> = [{ value: body, depth: 1 }];
  while (pending.length > 0) {
    const { value, depth } = pending.pop()!;
    if (depth > MAX_BODY_DEPTH) return "depth";
    if (Array.isArray(value)) {
      count += value.length;
      if (count > MAX_BODY_ITEMS) return "items";
      for (const item of value) if (typeof item === "object" && item !== null) pending.push({ value: item, depth: depth + 1 });
    } else {
      for (const key in value) {
        if (!Object.hasOwn(value, key)) continue;
        if (++count > MAX_BODY_ITEMS) return "items";
        const child = (value as Record<string, unknown>)[key];
        if (typeof child === "object" && child !== null) pending.push({ value: child, depth: depth + 1 });
      }
    }
  }
  return null;
}

/** Placed straight after the body is read, before anything looks inside it: for every route, signed in or not. */
export function limitBodyShape(req: Request, _res: Response, next: NextFunction) {
  if (bodyShapeProblem(req.body) || bodyShapeProblem(req.query)) {
    return next(ApiError.badRequest("This request holds too many items or goes too deep. Send less at a time.", "BODY_TOO_COMPLEX"));
  }
  next();
}
