import { z } from "zod";
import { DESIGNATIONS } from "../../tenants/constants";
import { MAX_ROLE_REASON } from "../models/RoleChangeRequest";

const reason = (message: string) => z.string({ required_error: message }).trim().min(3, message).max(MAX_ROLE_REASON, `Keep it under ${MAX_ROLE_REASON} characters`);

export const createRoleChangeSchema = z.object({
  role: z.enum(DESIGNATIONS, { message: "Choose your role in the school" }),
  reason: reason("Write why your role is changing"),
});
export const rejectRoleChangeSchema = z.object({ reason: reason("Write why it is not approved") });
export const roleChangeIdSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid request id") });
export const listRoleChangesSchema = z.object({ status: z.enum(["pending", "all"]).optional().default("pending") });

export type CreateRoleChangeInput = z.infer<typeof createRoleChangeSchema>;
