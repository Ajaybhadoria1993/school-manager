import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { reportError } from "../../../utils/logger";
import { isUnusableTemplate, isWhatsAppConfigured, sendWhatsAppDocument, sendWhatsAppTemplate, uploadWhatsAppFile, WhatsAppRefused, type UploadedFile } from "../../../utils/whatsapp";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { waitingWords } from "../../fees/constants";
import { WHATSAPP_TEMPLATES } from "../constants";
import { sendNewest, withBanner } from "./newestTemplate";
import { WhatsAppAccessService } from "./whatsappAccess.service";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-10" -> "10 Jan 2027": a message is read days later, so it says the year. */
export const longDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]} ${day.slice(0, 4)}`;
/** "5,000" or "5,000.50": the template writes "Rs" itself. */
export const amountText = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

interface Child {
  name: string;
  /** The primary guardian's number: one paid message for each child, not one for each guardian. */
  mobile: string;
}

/**
 * `leftToo`: also a child no longer active. Their family still gets the receipt of what it pays; it is not sent reminders.
 * `anyParent`: another parent's number when the primary one has none (a message the school asked for with a button).
 */
async function childrenWithMobile(tenantId: string, studentIds: string[], { leftToo = false, anyParent = false } = {}): Promise<Map<string, Child>> {
  const school = new Types.ObjectId(tenantId);
  const students = await Student.find({ tenantId: school, _id: { $in: studentIds.map((id) => new Types.ObjectId(id)) }, ...(leftToo ? {} : { status: "active" }) })
    .select("firstName lastName guardians")
    .lean();
  const parentsOf = new Map(students.map((s) => {
    const primaryFirst = [...s.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)).map((g) => g.guardianId.toString());
    return [s._id.toString(), anyParent ? primaryFirst : primaryFirst.slice(0, 1)] as const;
  }));
  const guardians = await Guardian.find({ tenantId: school, _id: { $in: [...parentsOf.values()].flat().map((id) => new Types.ObjectId(id)) } })
    .select("mobile")
    .lean();
  const mobileOf = new Map(guardians.map((g) => [g._id.toString(), g.mobile]));
  return new Map(
    students.flatMap((s) => {
      const mobile = (parentsOf.get(s._id.toString()) ?? []).map((id) => mobileOf.get(id)).find(Boolean);
      return mobile ? [[s._id.toString(), { name: fullName(s), mobile }] as const] : [];
    })
  );
}

interface Outgoing {
  studentId: string;
  template: string;
  send: (mobile: string, child: string, school: string) => Promise<void>;
}

/** What a receipt message says, and the receipt itself. */
export interface ReceiptMessage {
  amount: number;
  number: string;
  paidOn: string;
  /** Paid in the receipt's session, and still to pay over every session, as of now. */
  paid: number;
  /** The receipt's session when it is not the running one (an earlier year's dues): "paid so far" then says which. */
  session: string | null;
  /** Asked just before sending: false once the receipt is cancelled, and then nothing goes. */
  stands: () => Promise<boolean>;
  due: number;
  /** What is due now, and the next date: day "2027-01-10". */
  dueNow: number;
  next: { date: string; amount: number } | null;
  /** Cheques and drafts not cleared yet: still counted as due, so the message says they are in hand. */
  pending: number;
  /** How each of them was paid, to name them rightly. */
  pendingModes: string[];
  /** Draws the receipt. */
  file: () => Promise<{ filename: string; pdf: Buffer }>;
}

/** A paper for the parent, and what the message says of it. */
export interface PaperMessage {
  studentId: string;
  /** "Fee bill 2026-2027" */
  paper: string;
  /** "Rs 5,000 to pay now" */
  details: string;
  /** Draws the paper. */
  file: () => Promise<{ filename: string; pdf: Buffer }>;
}

/** "Rs 5,000 now, then Rs 5,000 by 10 Jan 2027". */
function nextText({ dueNow, next, pending, pendingModes }: Pick<ReceiptMessage, "dueNow" | "next" | "pending" | "pendingModes">): string {
  const now = dueNow > 0 ? `Rs ${amountText(dueNow)} now` : "";
  const later = next ? `Rs ${amountText(next.amount)} by ${longDay(next.date)}` : "";
  const asked = [now, later].filter(Boolean).join(", then ") || "No further amount is due";
  return pending > 0 ? `${asked} (${waitingWords(pendingModes)} of Rs ${amountText(pending)} not cleared yet)` : asked;
}

/** The fees a reminder asks for: what they come to, the earliest of their due dates, and their names. */
export interface FeeDueFacts {
  studentId: string;
  amount: number;
  dueDate: string;
  names: string[];
}

function feeDueMessage(tenantId: string, facts: FeeDueFacts): Outgoing {
  const fee = facts.names.length > 3 ? `${facts.names.slice(0, 3).join(", ")} and ${facts.names.length - 3} more` : facts.names.join(", ");
  return {
    studentId: facts.studentId,
    template: WHATSAPP_TEMPLATES.feeDueNamed,
    send: (mobile, child, school) => {
      const named = [school, child, fee, amountText(facts.amount), longDay(facts.dueDate)];
      return sendNewest(tenantId, [
        withBanner(tenantId, "fee-reminder", WHATSAPP_TEMPLATES.feeDueNamedBanner, mobile, named),
        { template: WHATSAPP_TEMPLATES.feeDueNamed, send: () => sendWhatsAppTemplate(mobile, WHATSAPP_TEMPLATES.feeDueNamed, named) },
        { template: WHATSAPP_TEMPLATES.feeDue, send: () => sendWhatsAppTemplate(mobile, WHATSAPP_TEMPLATES.feeDue, [amountText(facts.amount), child, school, longDay(facts.dueDate)]) },
      ]);
    },
  };
}

function receiptMessage(tenantId: string, studentId: string, read: () => Promise<ReceiptMessage>): Outgoing {
  const template = WHATSAPP_TEMPLATES.feeReceiptPdf;
  return {
    studentId,
    template,
    send: async (mobile, child, school) => {
      const r = await read();
      const first = [school, amountText(r.amount), child, r.number, longDay(r.paidOn)];
      const wordsOnly = async () => {
        if (!(await r.stands())) return;
        await sendNewest(tenantId, [
          withBanner(tenantId, "fee-received", WHATSAPP_TEMPLATES.feeReceiptBanner, mobile, first),
          { template: WHATSAPP_TEMPLATES.feeReceipt, send: () => sendWhatsAppTemplate(mobile, WHATSAPP_TEMPLATES.feeReceipt, first) },
        ]);
      };
      let file: UploadedFile;
      try {
        file = await uploadWhatsAppFile(await r.file());
      } catch (err) {
        // No PDF to send, and nothing has gone to the parent yet: the words still tell them the money arrived.
        reportError(err, { source: "whatsapp", tenantId, template });
        return wordsOnly();
      }
      if (!(await r.stands())) return;
      // The template says "this session": an earlier or later one is named beside the figure.
      const paid = r.session ? `${amountText(r.paid)} (session ${r.session})` : amountText(r.paid);
      const values = [...first, paid, amountText(r.due), nextText(r)];
      await sendNewest(tenantId, [
        // This one writes the rupee sign, so its last value does too.
        { template: WHATSAPP_TEMPLATES.feeReceiptPdfNew, send: () => sendWhatsAppDocument(mobile, WHATSAPP_TEMPLATES.feeReceiptPdfNew, file, [...values.slice(0, -1), values.at(-1)!.replaceAll("Rs ", "₹")]) },
        { template, send: () => sendWhatsAppDocument(mobile, template, file, values) },
        { template: WHATSAPP_TEMPLATES.feeReceipt, send: wordsOnly },
      ]);
    },
  };
}

/** What was asked for with a button a moment ago: a second press, or one more try after a slow answer, does not send (and pay for) it twice. */
const asked = new Set<string>();
const SAME_AGAIN_MS = 60_000;
export const forgetAsked = () => asked.clear();

/** What the person who pressed the button is told when the message did not go. */
function whyNot(err: unknown): ApiError {
  if (err instanceof ApiError) return err;
  if (isUnusableTemplate(err)) return new ApiError(503, "WhatsApp has not approved this message yet, so it was not sent. Please try again later.", undefined, "WHATSAPP_NOT_READY");
  if (err instanceof WhatsAppRefused && err.code === 131026) return ApiError.conflict("This number is not on WhatsApp.", "WHATSAPP_NO_ACCOUNT");
  if (err instanceof WhatsAppRefused) return new ApiError(503, "WhatsApp did not take the message, so it was not sent. Please try again in a few minutes.", undefined, "WHATSAPP_NOT_SENT");
  return new ApiError(503, "WhatsApp did not answer in time. The message may have gone: ask the parent before you send it again.", undefined, "WHATSAPP_NO_ANSWER");
}

/** Sends still under way (so a test, or a shutdown, can wait for them). */
const pending = new Set<Promise<void>>();

/**
 * The fee messages parents get on WhatsApp (docs/whatsapp.md); attendance is left to the parent app. Sent only for a school the super admin gave the feature and that has not turned
 * it off. Each call returns at once: the work goes on behind the request, one message after another, and a failure is logged, never thrown,
 * so it cannot undo or slow down what the school was doing.
 */
export class WhatsAppMessages {
  private static later(tenantId: string, messages: Outgoing[], { leftToo = false } = {}): void {
    if (messages.length === 0 || !isWhatsAppConfigured()) return;
    const run = (async () => {
      try {
        const school = await WhatsAppAccessService.sendingAs(tenantId);
        if (!school) return;
        const children = await childrenWithMobile(tenantId, messages.map((m) => m.studentId), { leftToo });
        for (const message of messages) {
          const child = children.get(message.studentId);
          if (!child) continue;
          try {
            await message.send(child.mobile, child.name, school);
          } catch (err) {
            reportError(err, { source: "whatsapp", tenantId, template: message.template });
          }
        }
      } catch (err) {
        reportError(err, { source: "whatsapp", tenantId });
      }
    })();
    pending.add(run);
    void run.finally(() => pending.delete(run));
  }

  /**
   * One message a person asked for with a button: waits for WhatsApp's answer and throws, saying why, when it did not go. Gives the number it
   * went to. `what` names the message, so that the same one is not sent again within a minute.
   */
  private static async now(tenantId: string, what: string, message: Outgoing): Promise<{ mobile: string }> {
    const school = await WhatsAppAccessService.mustSendAs(tenantId);
    if (!isWhatsAppConfigured()) throw new ApiError(503, "WhatsApp messages cannot be sent right now. Please try again later.", undefined, "WHATSAPP_UNAVAILABLE");
    const child = (await childrenWithMobile(tenantId, [message.studentId], { leftToo: true, anyParent: true })).get(message.studentId);
    if (!child) throw ApiError.conflict("No parent of this student has a mobile number. Add one on the student's page first.", "WHATSAPP_NO_MOBILE");
    const key = `${tenantId}|${what}`;
    if (asked.has(key)) throw ApiError.conflict("This was sent just now. Wait a minute to send it again.", "WHATSAPP_JUST_SENT");
    asked.add(key);
    setTimeout(() => asked.delete(key), SAME_AGAIN_MS).unref();
    try {
      await message.send(child.mobile, child.name, school);
    } catch (err) {
      const why = whyNot(err);
      if (why !== err) reportError(err, { source: "whatsapp", tenantId, template: message.template });
      // It surely did not go, so it may be asked for again at once.
      if (why.code !== "WHATSAPP_NO_ANSWER") asked.delete(key);
      throw why;
    }
    return { mobile: child.mobile };
  }

  /** Resolves once every send under way has finished, or after `atMostMs` (a shutdown cannot wait out Meta's retries). */
  static async idle(atMostMs?: number): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    let late = false;
    const limit = atMostMs === undefined ? null : new Promise<void>((done) => (timer = setTimeout(() => ((late = true), done()), atMostMs)));
    while (pending.size > 0 && !late) await Promise.race([Promise.allSettled([...pending]), ...(limit ? [limit] : [])]);
    clearTimeout(timer);
  }

  /**
   * Fee still to be paid, or falling due: one message for the child, with the names of the fees asked for and the earliest of their due
   * dates.
   */
  static feeDue(tenantId: string, facts: FeeDueFacts) {
    WhatsAppMessages.later(tenantId, [feeDueMessage(tenantId, facts)]);
  }

  /** The same, asked for by the school with a button. */
  static feeDueNow(tenantId: string, facts: FeeDueFacts) {
    return WhatsAppMessages.now(tenantId, `fee-due|${facts.studentId}`, feeDueMessage(tenantId, facts));
  }

  /** Money received: the receipt as a PDF, with what is paid, what is left and what comes next. `read` runs only when a message may go. */
  static feeReceipt(tenantId: string, studentId: string, read: () => Promise<ReceiptMessage>) {
    WhatsAppMessages.later(tenantId, [receiptMessage(tenantId, studentId, read)], { leftToo: true });
  }

  /** The same receipt, asked for by the school with a button. */
  static feeReceiptNow(tenantId: string, studentId: string, receiptId: string, read: () => Promise<ReceiptMessage>) {
    return WhatsAppMessages.now(tenantId, `fee-receipt|${receiptId}`, receiptMessage(tenantId, studentId, read));
  }

  /** Any other paper, asked for with a button. `what` tells one paper from another. */
  static paperNow(tenantId: string, what: string, { studentId, paper, details, file }: PaperMessage) {
    const template = WHATSAPP_TEMPLATES.document;
    return WhatsAppMessages.now(tenantId, what, {
      studentId,
      template,
      send: async (mobile, child, school) => {
        const drawn = await file();
        let uploaded: UploadedFile;
        try {
          uploaded = await uploadWhatsAppFile(drawn);
        } catch (err) {
          reportError(err, { source: "whatsapp", tenantId, template });
          throw new ApiError(503, "The PDF could not be sent to WhatsApp, so no message went. Please try again.", undefined, "WHATSAPP_NOT_SENT");
        }
        await sendWhatsAppDocument(mobile, template, uploaded, [school, child, paper, details]);
      },
    });
  }
}
