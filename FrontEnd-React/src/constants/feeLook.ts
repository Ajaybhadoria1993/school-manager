import { CalendarClock, CalendarRange, DoorOpen, ReceiptText, type LucideIcon } from "lucide-react";
import type { FeeSection } from "../types";

/** How each kind of fee section looks: its icon and colour, the same on the class cards and on a class's page. */
export const KIND_LOOK: Record<FeeSection["kind"], { icon: LucideIcon; tone: string }> = {
  admission: { icon: DoorOpen, tone: "bg-orange-soft text-orange" },
  yearly: { icon: CalendarRange, tone: "bg-primary-soft text-primary" },
  plan: { icon: CalendarClock, tone: "bg-info-soft text-info" },
  separate: { icon: ReceiptText, tone: "bg-success-soft text-success" },
};
