import { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendOk } from "../../../utils/response";
import type { BellQueryInput, DeviceInput } from "../schemas/notifications.schemas";
import { NotificationService } from "../services/notification.service";
import { PushService } from "../services/push.service";

function me(req: Request): { tenantId: string | null; userId: string } {
  if (!req.user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
  return { tenantId: req.user.tenantId, userId: req.user.userId };
}

const idOf = (req: Request) => (req.validatedParams as { id: string }).id;

export const listNotifications = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  // The platform's own admins belong to no school: nothing is sent to them (yet).
  if (!tenantId) return sendOk(res, { items: [], unread: 0, hasMore: false });
  return sendOk(res, await NotificationService.list(tenantId, userId, req.validatedQuery as BellQueryInput));
});

export const readNotification = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  if (!tenantId) throw ApiError.notFound("Notification not found", "NOTIFICATION_NOT_FOUND");
  return sendOk(res, await NotificationService.read(tenantId, userId, idOf(req)));
});

/** The app tells the server which phone this login is on, so the phone can be rung (docs/notifications.md > Phone push). */
export const registerDevice = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  // The platform's own admins belong to no school: nothing is sent to them.
  if (!tenantId) return sendOk(res, { registered: false });
  const body = req.body as DeviceInput;
  await PushService.register(tenantId, userId, body.token, body.app);
  return sendOk(res, { registered: true });
});

/** Signing out: this phone stops ringing for this login. */
export const removeDevice = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  if (tenantId) await PushService.unregister(tenantId, userId, (req.body as { token: string }).token);
  return sendOk(res, { removed: true });
});

export const readAllNotifications = asyncHandler(async (req: Request, res: Response) => {
  const { tenantId, userId } = me(req);
  if (!tenantId) return sendOk(res, { unread: 0 });
  return sendOk(res, await NotificationService.readAll(tenantId, userId));
});
