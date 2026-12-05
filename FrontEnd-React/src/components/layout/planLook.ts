import { Crown, Gift, TriangleAlert, type LucideIcon } from "lucide-react";
import type { SessionSubscription } from "../../types";
import { formatDate } from "../../utils/helpers";

/** How the school's plan is shown in the account menu: its name, its day, and one colour for free, one for a paid plan, one for payment due. */
export interface PlanLook {
  key: "free" | "paid" | "due";
  name: string;
  /** "Free till 04 Mar 2027", "Valid until ...", "Ended on ...". */
  line: string;
  icon: LucideIcon;
  card: string;
  badge: string;
  avatar: string;
  /** The small mark on the picture, and the dot beside the day. */
  mark: string;
}

const COLOURS: Record<PlanLook["key"], Pick<PlanLook, "icon" | "card" | "badge" | "avatar" | "mark">> = {
  free: { icon: Gift, card: "!border-info-line bg-info-soft", badge: "!border-info-line text-info", avatar: "bg-info-soft text-info ring-info", mark: "bg-info" },
  paid: { icon: Crown, card: "!border-warning-line bg-warning-soft", badge: "!border-warning-line text-warning", avatar: "bg-warning-soft text-warning ring-orange", mark: "bg-orange" },
  due: { icon: TriangleAlert, card: "!border-danger-line bg-danger-soft", badge: "!border-danger-line text-danger", avatar: "bg-danger-soft text-danger ring-danger", mark: "bg-danger" },
};

const capital = (word: string) => word[0].toUpperCase() + word.slice(1);

export function planLook({ state, plan, validTill, change }: SessionSubscription): PlanLook {
  // The other kind of plan is already paid for behind the running one: name the running one, and say when the other starts.
  if (change) return { key: "paid", name: `${capital(change.running)} plan`, line: `${capital(change.next)} from ${formatDate(change.on)}`, ...COLOURS.paid };
  const key = state === "due" ? "due" : plan === "free" ? "free" : "paid";
  const name = key === "due" ? "Payment due" : plan === "free" ? "Free tier" : plan === "monthly" ? "Monthly plan" : "Yearly plan";
  const day = key === "due" ? "Ended on" : key === "free" ? "Free till" : "Valid until";
  return { key, name, line: `${day} ${formatDate(validTill)}`, ...COLOURS[key] };
}
