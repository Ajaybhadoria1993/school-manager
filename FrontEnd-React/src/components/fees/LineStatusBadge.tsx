import type { LineStatus } from "../../types";
import { Badge } from "../ui/Badge";

const STATUS: Record<LineStatus, { tone: "success" | "neutral" | "warning" | "danger"; label: string }> = {
  paid: { tone: "success", label: "Paid" },
  upcoming: { tone: "neutral", label: "Upcoming" },
  due: { tone: "warning", label: "Due" },
  late: { tone: "danger", label: "Late" },
};

/** Where one fee stands. */
export function LineStatusBadge({ status }: { status: LineStatus }) {
  return <Badge tone={STATUS[status].tone}>{STATUS[status].label}</Badge>;
}
