import { Types } from "mongoose";
import { reportError } from "../../../utils/logger";
import { isWhatsAppConfigured, sendWhatsAppTemplate } from "../../../utils/whatsapp";
import { Guardian } from "../../students/models/Guardian";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { WHATSAPP_TEMPLATES } from "../constants";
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

async function childrenWithMobile(tenantId: string, studentIds: string[]): Promise<Map<string, Child>> {
  const school = new Types.ObjectId(tenantId);
  const students = await Student.find({ tenantId: school, _id: { $in: studentIds.map((id) => new Types.ObjectId(id)) }, status: "active" })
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
  values: (child: string, school: string) => string[];
}

/** Sends still under way (so a test, or a shutdown, can wait for them). */
const pending = new Set<Promise<void>>();

/**
 * The fee messages parents get on WhatsApp (docs/whatsapp.md); attendance is left to the parent app. Sent only for a school the super admin gave the feature and that has not turned
 * it off. Each call returns at once: the work goes on behind the request, one message after another, and a failure is logged, never thrown,
 * so it cannot undo or slow down what the school was doing.
 */
export class WhatsAppMessages {
  private static later(tenantId: string, messages: Outgoing[]): void {
    if (messages.length === 0 || !isWhatsAppConfigured()) return;
    const run = (async () => {
      try {
        const school = await WhatsAppAccessService.sendingAs(tenantId);
        if (!school) return;
        const children = await childrenWithMobile(tenantId, messages.map((m) => m.studentId));
        for (const message of messages) {
          const child = children.get(message.studentId);
          if (!child) continue;
          try {
            await sendWhatsAppTemplate(child.mobile, message.template, message.values(child.name, school));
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

  /** Resolves once every send under way has finished. */
  static async idle(): Promise<void> {
    while (pending.size > 0) await Promise.allSettled([...pending]);
  }

  /** Fee still to be paid, or falling due: one message for the child, with the earliest of the due dates asked for. */
  static feeDue(tenantId: string, facts: { studentId: string; amount: number; dueDate: string }) {
    WhatsAppMessages.later(tenantId, [
      { studentId: facts.studentId, template: WHATSAPP_TEMPLATES.feeDue, values: (child, school) => [amountText(facts.amount), child, school, longDay(facts.dueDate)] },
    ]);
  }

  static feeReceipt(tenantId: string, facts: { studentId: string; amount: number; number: string; paidOn: string }) {
    WhatsAppMessages.later(tenantId, [
      { studentId: facts.studentId, template: WHATSAPP_TEMPLATES.feeReceipt, values: (child, school) => [school, amountText(facts.amount), child, facts.number, longDay(facts.paidOn)] },
    ]);
  }
}
