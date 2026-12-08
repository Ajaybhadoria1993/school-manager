import type { EventPayMode, EventRowStatus, EventStatus, SchoolEvent } from "../../types";
import { dayRange } from "../../utils/calendar";
import { rupees } from "../../utils/fees";

/** Events and functions (docs/events.md): the words and colours the pages share. */

export const EVENT_STATUS_LOOK: Record<EventStatus, { label: string; tone: "primary" | "success" | "neutral" }> = {
  upcoming: { label: "Upcoming", tone: "primary" },
  on: { label: "Today", tone: "success" },
  over: { label: "Over", tone: "neutral" },
};

export const ROW_LOOK: Record<EventRowStatus, { label: string; tone: "success" | "warning" | "danger" | "neutral" | "info" }> = {
  paid: { label: "Paid", tone: "success" },
  part: { label: "Part paid", tone: "warning" },
  due: { label: "Due", tone: "danger" },
  not_joining: { label: "Not joining", tone: "neutral" },
  not_asked: { label: "Not asked", tone: "info" },
  joining: { label: "Joining", tone: "success" },
  free: { label: "Taking part", tone: "neutral" },
};

export const EVENT_MODE_NAMES: Record<EventPayMode, string> = { cash: "Cash", upi: "UPI", cheque: "Cheque", bank_transfer: "Bank transfer", card: "Card", online: "Online" };
export const EVENT_MODES = Object.keys(EVENT_MODE_NAMES) as EventPayMode[];

/** "Whole school" or "Class 1, Class 2". */
export const forWhom = (e: Pick<SchoolEvent, "everyone" | "classNames">) => (e.everyone ? "Whole school" : e.classNames.join(", "));

/** "₹500 a child · Every child" / "₹500 a child · Those who say yes" / "No money". */
export const moneyWords = (e: Pick<SchoolEvent, "charge" | "participation">) =>
  e.charge ? `${rupees(e.charge.amount)} a child · ${e.participation === "optional" ? "Those who say yes" : "Every child"}` : e.participation === "optional" ? "No money · Those who say yes" : "No money";

export const eventDays = (e: Pick<SchoolEvent, "startDate" | "endDate">) => dayRange(e.startDate, e.endDate);
