import { z } from "zod";

const objectId = z.string().regex(/^[a-f\d]{24}$/i, "Invalid id");

export const notificationIdSchema = z.object({ id: objectId });

/** A page of the bell: `limit` (1-50, 20 when not said) older than the notification `before`. */
export const bellQuerySchema = z.object({
  before: objectId.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type BellQueryInput = z.infer<typeof bellQuerySchema>;

/** A phone of the signed-in person: the FCM token the app got, and which app it is. */
export const deviceSchema = z.object({
  token: z.string().trim().min(20, "Invalid device token").max(4096, "Invalid device token"),
  app: z.enum(["parent", "staff"]),
});
export type DeviceInput = z.infer<typeof deviceSchema>;

/** The phone that signed out. */
export const deviceRemoveSchema = z.object({ token: z.string().trim().min(20).max(4096) });
