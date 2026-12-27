import { Types } from "mongoose";
import { reportError } from "../../../utils/logger";
import { isWhatsAppConfigured, sendWhatsAppDocument, sendWhatsAppTemplate, uploadWhatsAppFile, type UploadedFile } from "../../../utils/whatsapp";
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
const amountText = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });

interface Child {
  name: string;
  /** The primary guardian's number: one paid message for each child, not one for each guardian. */
  mobile: string;
}

/** `leftToo`: also a child no longer active. Their family still gets the receipt of what it pays; it is not sent reminders. */
async function childrenWithMobile(tenantId: string, studentIds: string[], leftToo: boolean): Promise<Map<string, Child>> {
  const school = new Types.ObjectId(tenantId);
  const students = await Student.find({ tenantId: school, _id: { $in: studentIds.map((id) => new Types.ObjectId(id)) }, ...(leftToo ? {} : { status: "active" }) })
    .select("firstName lastName guardians")
    .lean();
  const primaryOf = new Map(students.flatMap((s) => {
    const primary = s.guardians.find((g) => g.isPrimary) ?? s.guardians[0];
    return primary ? [[s._id.toString(), primary.guardianId.toString()] as const] : [];
  }));
  const guardians = await Guardian.find({ tenantId: school, _id: { $in: [...primaryOf.values()].map((id) => new Types.ObjectId(id)) } })
    .select("mobile")
    .lean();
  const mobileOf = new Map(guardians.map((g) => [g._id.toString(), g.mobile]));
  return new Map(
    students.flatMap((s) => {
      const mobile = mobileOf.get(primaryOf.get(s._id.toString()) ?? "");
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

/** "Rs 5,000 now, then Rs 5,000 by 10 Jan 2027". */
function nextText({ dueNow, next, pending, pendingModes }: Pick<ReceiptMessage, "dueNow" | "next" | "pending" | "pendingModes">): string {
  const now = dueNow > 0 ? `Rs ${amountText(dueNow)} now` : "";
  const later = next ? `Rs ${amountText(next.amount)} by ${longDay(next.date)}` : "";
  const asked = [now, later].filter(Boolean).join(", then ") || "No further amount is due";
  return pending > 0 ? `${asked} (${waitingWords(pendingModes)} of Rs ${amountText(pending)} not cleared yet)` : asked;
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
        const children = await childrenWithMobile(tenantId, messages.map((m) => m.studentId), leftToo);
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
  static feeDue(tenantId: string, facts: { studentId: string; amount: number; dueDate: string; names: string[] }) {
    const fee = facts.names.length > 3 ? `${facts.names.slice(0, 3).join(", ")} and ${facts.names.length - 3} more` : facts.names.join(", ");
    WhatsAppMessages.later(tenantId, [
      {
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
      },
    ]);
  }

  /** Money received: the receipt as a PDF, with what is paid, what is left and what comes next. `read` runs only when a message may go. */
  static feeReceipt(tenantId: string, studentId: string, read: () => Promise<ReceiptMessage>) {
    const template = WHATSAPP_TEMPLATES.feeReceiptPdf;
    WhatsAppMessages.later(tenantId, [
      {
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
      },
    ], { leftToo: true });
  }
}
