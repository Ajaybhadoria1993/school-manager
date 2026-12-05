import { Router } from "express";
import { requireAuth, requireRole } from "../../../../middleware/auth";
import { validate } from "../../../../middleware/validate";
import { CHAT_ROLES } from "../../constants";
import { getChatUnread, listChatMessages, listChatPeople, personExists, readChat, sendChatMessage } from "../../controllers/chat.controller";
import { chatMessagesQuerySchema, sendMessageSchema } from "../../schemas/chat.schemas";

/** `/api/v1/chat`: one to one messages between the people of a school (docs/chat.md). Only the two of them ever read a conversation. */
const router = Router();
router.use(requireAuth, requireRole(...CHAT_ROLES));

router.get("/people", listChatPeople);
router.get("/unread", getChatUnread);
router.get("/:userId/messages", personExists, validate(chatMessagesQuerySchema, "query"), listChatMessages);
router.post("/:userId/messages", personExists, validate(sendMessageSchema), sendChatMessage);
router.post("/:userId/read", personExists, readChat);

export default router;
