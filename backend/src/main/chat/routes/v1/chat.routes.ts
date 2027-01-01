import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { chatReportLimiter, chatSendLimiter } from "../../../../middleware/rateLimit";
import { validate } from "../../../../middleware/validate";
import { CHAT_ROLES, CHAT_STAFF_ROLES, REPORT_READERS } from "../../constants";
import {
  actOnChatReport,
  blockChatPerson,
  getChatPerson,
  getChatUnread,
  hideChatMessage,
  listChatMessages,
  listChatPeople,
  listChatReports,
  listChatStudents,
  mayWrite,
  personExists,
  readChat,
  reportChat,
  sendChatMessage,
} from "../../controllers/chat.controller";
import {
  blockSchema,
  chatMessagesQuerySchema,
  chatStudentsQuerySchema,
  hideMessageSchema,
  messageIdSchema,
  reportActionSchema,
  reportIdSchema,
  reportSchema,
  sendMessageSchema,
} from "../../schemas/chat.schemas";

/**
 * `/api/v1/chat`: one to one messages between the people of a school, and with the parents in their app (docs/chat.md). Who may write to whom
 * is one rule (services/chatRule.ts). Only the two of them ever read a conversation; a message one of them reports is read by the admin and
 * the principal too (services/chatSafety.service.ts).
 */
const router = Router();
router.use(requireAuth, requireRole(...CHAT_ROLES));

router.get("/people", listChatPeople);
router.get("/people/:userId", personExists, getChatPerson);
// The children whose parents one may write to.
router.get("/students", requireRole(...CHAT_STAFF_ROLES), validate(chatStudentsQuerySchema, "query"), listChatStudents);
router.get("/unread", getChatUnread);
router.get("/reports", requireRole(...REPORT_READERS), listChatReports);
router.post("/reports/:reportId", requireRole(...REPORT_READERS), validate(reportIdSchema, "params"), validate(reportActionSchema), actOnChatReport);
router.get("/:userId/messages", personExists, validate(chatMessagesQuerySchema, "query"), listChatMessages);
router.post("/:userId/messages", chatSendLimiter, personExists, mayWrite, validate(sendMessageSchema), sendChatMessage);
router.post("/:userId/read", personExists, readChat);
router.post("/:userId/messages/:messageId/hide", chatReportLimiter, personExists, validate(messageIdSchema, "params"), validate(hideMessageSchema), hideChatMessage);
router.post("/:userId/block", chatReportLimiter, personExists, validate(blockSchema), blockChatPerson);
router.post("/:userId/report", chatReportLimiter, personExists, validate(reportSchema), reportChat);

export default router;
