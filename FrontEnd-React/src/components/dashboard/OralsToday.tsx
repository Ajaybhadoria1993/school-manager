import { ChevronRight, Mic } from "lucide-react";
import { Link } from "react-router";
import { useGetSittingsTodayQuery } from "../../redux/api/examsApi";
import type { SittingToday } from "../../types";
import { timeRange } from "../../utils/sittings";
import { DashCard } from "./school/DashCard";

/** "Oral today" for one kind, "Oral and Practical today" for two: the card's name. */
const titleOf = (items: SittingToday[]) => `${[...new Set(items.map((i) => i.part))].join(" and ")} today`;

/**
 * The orals and practicals the signed-in teacher takes today (2027-01-01, the owner: "Oral today" on Home), each with its class and time; a click opens that class's marks.
 * The phone app shows the same. Nothing on a day without one.
 */
export function OralsToday() {
  const items = useGetSittingsTodayQuery(undefined, { refetchOnMountOrArgChange: true }).data?.data.items ?? [];
  if (items.length === 0) return null;
  return (
    <DashCard title={titleOf(items)} icon={<Mic className="size-4" />}>
      <ul className="divide-y divide-border rounded-xl border border-border">
        {items.map((i) => (
          <li key={`${i.paperId}:${i.classId}:${i.sectionId}:${i.part}`}>
            <Link
              to={`/my-results?exam=${i.exam.id}&sheet=${encodeURIComponent(`${i.paperId}:${i.classId}:${i.sectionId ?? "none"}`)}`}
              className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-surface-muted/60 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-foreground">{`${i.subject.name} ${i.part} · ${i.label}`}</span>
                <span className="block truncate text-xs text-foreground-muted">{i.exam.name}</span>
              </span>
              <span className="shrink-0 font-semibold text-foreground">{timeRange(i)}</span>
              <ChevronRight className="size-4 shrink-0 text-foreground-muted" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </DashCard>
  );
}
