import type { Request, Response } from "express";
import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { asyncHandler } from "../../../utils/asyncHandler";
import { sendFile, sendOk } from "../../../utils/response";
import { tellParentsOfReceipt } from "../../fees/services/feeInvoices.service";
import { loadAccess } from "../../../middleware/permission";
import { FULL_ACCESS_ROLES } from "../../permissions/constants";
import { makerOf } from "../services/papers.service";
import { readPaper, signPaper } from "../services/shareLink.service";
import { OWN_LINK_DAYS, type PaperKind } from "../constants";
import type { RangeQuery, ShareInput } from "../schemas/accounts.schemas";
import { dayBookPdf } from "../services/dayBookPdf.service";
import { dayBook, summary } from "../services/reports.service";
import { PeopleInquiryService } from "../../inquiries/services/people.service";

const school = (req: Request): string => {
  if (!req.user?.tenantId) throw ApiError.forbidden("You do not belong to a school", "FORBIDDEN");
  return req.user.tenantId;
};
const where = (req: Request) => req.validatedParams as { kind: PaperKind; id: string };

/** Only a person the school allows for that kind of paper (any of its keys; the school admin and the principal always). */
export const paperAllowed = asyncHandler(async (req: Request, _res: Response, next) => {
  const maker = makerOf((req.params as { kind: string }).kind);
  const user = req.user;
  if (!user) throw ApiError.unauthorized("Authentication required", "TOKEN_MISSING");
  if (maker.adminOnly) {
    if (user.role !== "school_admin") throw ApiError.forbidden("You do not have permission to do this", "FORBIDDEN");
  } else if (!FULL_ACCESS_ROLES.includes(user.role)) {
    const { schoolPermissions } = await loadAccess(user);
    const allowed = maker.allowed.some((k) => schoolPermissions.includes(k)) || (!!maker.owns && !!user.tenantId && (await maker.owns(new Types.ObjectId(user.tenantId), (req.params as { id: string }).id, user.userId)));
    if (!allowed) throw ApiError.forbidden("You do not have permission to do this", "FORBIDDEN");
  }
  next();
});

/** The paper as a PDF to save. */
export const downloadPaper = asyncHandler(async (req: Request, res: Response) => {
  const { kind, id } = where(req);
  const { sub } = (req.validatedQuery ?? {}) as { sub?: string };
  const file = await makerOf(kind).make(new Types.ObjectId(school(req)), id, sub);
  return sendFile(res, { buffer: file.pdf, fileName: file.filename, contentType: "application/pdf" });
});

/** A link to the paper that opens without signing in (for a parent or a teacher), and, when asked, a line in the parents' app. */
export const sharePaper = asyncHandler(async (req: Request, res: Response) => {
  const { kind, id } = where(req);
  const input = req.validatedBody as ShareInput;
  const tenantId = school(req);
  // The paper must be the school's own before a link is made for it.
  const file = await makerOf(kind).make(new Types.ObjectId(tenantId), id, input.sub);
  const { token, expiresAt } = signPaper({ school: tenantId, kind, id, sub: input.sub });
  let told = 0;
  if (input.notify && kind === "fee-receipt") told = await tellParentsOfReceipt(new Types.ObjectId(tenantId), id);
  return sendOk(res, { url: `${req.protocol}://${req.get("host")}/api/v1/shared/${token}`, expiresAt: expiresAt.toISOString(), fileName: file.filename, told });
});

/** Sends the paper to the child's parent on WhatsApp, through the school's own message (docs/whatsapp.md). */
export const whatsappPaper = asyncHandler(async (req: Request, res: Response) => {
  const { kind, id } = where(req);
  const { whatsapp } = makerOf(kind);
  if (!whatsapp) throw ApiError.badRequest("This paper is not sent on WhatsApp.", "PAPER_NOT_SENT");
  return sendOk(res, await whatsapp(new Types.ObjectId(school(req)), id, (req.validatedBody as { sub?: string }).sub), "Sent on WhatsApp");
});

/** What a link opens: the PDF, for whoever holds the link (no sign-in), of the school the link was made for. */
export const openShared = asyncHandler(async (req: Request, res: Response) => {
  const ref = readPaper((req.validatedParams as { token: string }).token);
  if (ref.kind === "inquiry-resume") {
    // A PDF or a Word file (checked when it was uploaded): given to be saved, never run as a page.
    const resume = await PeopleInquiryService.resumeFile(ref.school, ref.id);
    res.setHeader("X-Content-Type-Options", "nosniff");
    return sendFile(res, resume);
  }
  const file = ref.kind === "day-book" ? await dayBookPdf(ref.school, ref.id, ref.sub ?? ref.id) : await makerOf(ref.kind).make(new Types.ObjectId(ref.school), ref.id, ref.sub);
  res.setHeader("Content-Type", "application/pdf");
  // `?download=1` (the phone app's Download button): the file is kept, not shown.
  const how = req.query.download === "1" ? "attachment" : "inline";
  res.setHeader("Content-Disposition", `${how}; filename="${file.filename.replace(/[^\w.-]+/g, "-")}"`);
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.status(200).send(file.pdf);
});


const range = (req: Request) => req.validatedQuery as RangeQuery;
export const getDayBook = asyncHandler(async (req: Request, res: Response) => sendOk(res, await dayBook(school(req), range(req).from, range(req).to)));
export const getSummary = asyncHandler(async (req: Request, res: Response) => sendOk(res, await summary(school(req), range(req).from, range(req).to)));
/** A link that opens the day book's PDF without signing in, for the phone app (its browser shows and saves it). */
export const shareDayBook = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.validatedBody as RangeQuery;
  const tenantId = school(req);
  // The days are checked (and the PDF made once) before a link is given.
  const file = await dayBookPdf(tenantId, from, to);
  const { token, expiresAt } = signPaper({ school: tenantId, kind: "day-book", id: from, sub: to }, OWN_LINK_DAYS);
  return sendOk(res, { url: `${req.protocol}://${req.get("host")}/api/v1/shared/${token}`, expiresAt: expiresAt.toISOString(), fileName: file.filename, told: 0 });
});
export const downloadDayBook = asyncHandler(async (req: Request, res: Response) => {
  const file = await dayBookPdf(school(req), range(req).from, range(req).to);
  return sendFile(res, { buffer: file.pdf, fileName: file.filename, contentType: "application/pdf" });
});
