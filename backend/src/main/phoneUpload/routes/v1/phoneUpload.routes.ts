import { Request, Response, Router } from "express";
import { requireAuth } from "../../../../middleware/auth";
import { requirePermission } from "../../../../middleware/permission";
import { phonePollIpLimiter, phonePollLimiter, phoneUploadLimiter } from "../../../../middleware/rateLimit";
import { phoneFile } from "../../../../middleware/uploadDiary";
import { validate } from "../../../../middleware/validate";
import { asyncHandler } from "../../../../utils/asyncHandler";
import { sendCreated, sendFile, sendOk } from "../../../../utils/response";
import { idParamSchema } from "../../../classroom/schemas/classroom.schemas";
import { idOf, tenantOf } from "../../../classroom/controllers/classroom.controller";
import { PhoneUploadService } from "../../services/phoneUpload.service";

/**
 * `/api/v1/phone-uploads`: "Scan from phone" (docs/diary-photos.md). The computer makes a code and collects the file; the phone, with no
 * sign-in, sends it. The link goes in a header, never in the address, so it is not written to server logs.
 */
const router = Router();

const linkOf = (req: Request) => req.header("x-upload-link") ?? "";

// ---- The phone ------------------------------------------------------------------------------------------------------------------------
router.get("/phone", phoneUploadLimiter, asyncHandler(async (req: Request, res: Response) => sendOk(res, await PhoneUploadService.look(linkOf(req)))));
router.post("/phone", phoneUploadLimiter, phoneFile, asyncHandler(async (req: Request, res: Response) => sendOk(res, await PhoneUploadService.receive(linkOf(req), req.file), "Sent")));

// ---- The computer ---------------------------------------------------------------------------------------------------------------------
const writers = [requireAuth, requirePermission("classwork.manage")];

router.post("/", writers, asyncHandler(async (req: Request, res: Response) => sendCreated(res, await PhoneUploadService.create(tenantOf(req), req.user!.userId), "Code made")));
// Asked every few seconds: counted apart from the general limit (middleware/rateLimit.ts).
router.get("/:id", phonePollIpLimiter, writers, phonePollLimiter, validate(idParamSchema, "params"), asyncHandler(async (req: Request, res: Response) => sendOk(res, await PhoneUploadService.status(tenantOf(req), req.user!.userId, idOf(req)))));
router.get("/:id/file", writers, validate(idParamSchema, "params"), asyncHandler(async (req: Request, res: Response) => sendFile(res, await PhoneUploadService.file(tenantOf(req), req.user!.userId, idOf(req)))));
router.delete(
  "/:id",
  writers,
  validate(idParamSchema, "params"),
  asyncHandler(async (req: Request, res: Response) => {
    await PhoneUploadService.close(tenantOf(req), req.user!.userId, idOf(req));
    return sendOk(res, { id: idOf(req) }, "Closed");
  })
);

export default router;
