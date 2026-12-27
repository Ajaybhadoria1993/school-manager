import type { LineStatus } from "../../types";
import { Badge } from "../ui/Badge";

const STATUS: Record<LineStatus, { tone: "success" | "neutral" | "warning" | "danger" | "info"; label: string }> = {
  paid: { tone: "success", label: "Paid" },
  upcoming: { tone: "neutral", label: "Upcoming" },
  due: { tone: "warning", label: "Due" },
  late: { tone: "danger", label: "Late" },
  // Not paid in its session, asked in the next one (2026-12-27, owner).
  moved: { tone: "info", label: "Moved to next year" },
};

/** Where one fee stands. */
export function LineStatusBadge({ status }: { status: LineStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}
