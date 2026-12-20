import type { Request, Response } from "express";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendCreated, sendOk } from "../../../utils/response";
import type { CreateRoleChangeInput } from "../schemas/roleChange.schemas";
import { RoleChangeService } from "../services/roleChange.service";

/** The admin's own school: where their login belongs, not the board or branch open in this tab. */
function home(req: Request): string {
  const tenantId = req.user?.homeTenantId ?? req.user?.tenantId;
  if (!tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return tenantId;
}

export const myRoleChange = asyncHandler(async (req: Request, res: Response) => sendOk(res, await RoleChangeService.mine(home(req), req.user!.userId)));
export const askRoleChange = asyncHandler(async (req: Request, res: Response) =>
  sendCreated(res, await RoleChangeService.create(home(req), req.user!.userId, req.validatedBody as CreateRoleChangeInput), "Request sent to EduCentrex")
);
export const cancelRoleChange = asyncHandler(async (req: Request, res: Response) => {
  await RoleChangeService.cancel(home(req), req.user!.userId);
  return sendOk(res, {}, "Request taken back");
});

export const listRoleChanges = asyncHandler(async (req: Request, res: Response) => sendOk(res, await RoleChangeService.listAll((req.validatedQuery as { status: "pending" | "all" }).status)));
/** The platform team's answer. The school's open screens are told (realtime/dataChanges.ts): the address does not name it. */
async function decide(req: Request, res: Response, approve: boolean, note: string | null, message: string) {
  const { request, tenantId } = await RoleChangeService.decide((req.validatedParams as { id: string }).id, req.user!.userId, approve, note);
  res.locals.changedTenantId = tenantId;
  return sendOk(res, request, message);
}

export const approveRoleChange = asyncHandler(async (req: Request, res: Response) => decide(req, res, true, null, "Role changed"));
export const rejectRoleChange = asyncHandler(async (req: Request, res: Response) => decide(req, res, false, (req.validatedBody as { reason: string }).reason, "Request rejected"));
