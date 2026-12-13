import { useState } from "react";
import { Link } from "react-router";
import { CalendarDays, IndianRupee, PartyPopper, Plus, Wallet } from "lucide-react";
import { EventDialog } from "../../components/events/EventDialogs";
import { EVENT_STATUS_LOOK, eventDays, forWhom, moneyWords } from "../../components/events/look";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { StudentsNotice } from "../../components/students/StudentsNotice";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { StatCard } from "../../components/ui/StatCard";
import { useCan } from "../../hooks/useCan";
import { useReadOnlyYear } from "../../hooks/useReadOnlyYear";
import { useGetEventsQuery } from "../../redux/api/eventsApi";
import type { SchoolEvent } from "../../types";
import { formatDay } from "../../utils/academicYear";
import { getApiError } from "../../utils/apiErrors";
import { rupees } from "../../utils/fees";

/** One event as a card: its days, for whom, the money it asks and how much of it came in. The whole card opens the event. */
function EventCard({ event: e }: { event: SchoolEvent }) {
  const look = EVENT_STATUS_LOOK[e.status];
  const f = e.figures;
  const share = f.expected > 0 ? Math.min(100, Math.round((f.collected / f.expected) * 100)) : 0;
  return (
    <Link to={`/events/${e.id}`} aria-label={e.title} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20">
      <Card className="h-full space-y-3 p-5 transition-colors hover:border-primary/40">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-section-heading">{e.title}</p>
            <p className="text-sm text-foreground-muted">
              {eventDays(e)} · {forWhom(e)}
            </p>
          </div>
          <Badge tone={look.tone}>{look.label}</Badge>
        </div>
        <p className="text-sm font-semibold text-foreground">
          {moneyWords(e)}
          {e.charge?.dueDate && <span className="font-normal text-foreground-muted"> · Pay by {formatDay(e.charge.dueDate)}</span>}
        </p>
        {e.charge ? (
          <div className="space-y-1.5">
            <div className="h-2 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
              <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
            </div>
            <p className="flex flex-wrap justify-between gap-2 text-sm">
              <span>
                <span className="font-semibold text-success">{rupees(f.collected)}</span>
                <span className="text-foreground-muted"> of {rupees(f.expected)}</span>
              </span>
              <span className="text-foreground-muted">
                Paid {f.paid} of {f.paid + f.part + f.due}
                {e.participation === "optional" && f.notAsked > 0 && ` · ${f.notAsked} not asked`}
              </span>
            </p>
          </div>
        ) : (
          <p className="text-sm text-foreground-muted">{e.participation === "optional" ? `${f.joining} joining · ${f.notAsked} not asked` : `${f.students} children`}</p>
        )}
      </Card>
    </Link>
  );
}

/**
 * Events and functions (2026-12-07, owner: "Event & Function ka tab banao... ise school fees se alag rakhna"): the session's events, the next
 * first, each with the money it asks and how much came in. Opening one lists its children to take the money.
 */
export default function Events() {
  const can = useCan();
  const readOnly = useReadOnlyYear();
  const mayMake = can("events.manage") && !readOnly;
  const res = useGetEventsQuery();
  const [adding, setAdding] = useState(false);
  const items = res.data?.data.items;
  const coming = items?.filter((e) => e.status !== "over").length ?? 0;
  const collected = items?.reduce((s, e) => s + e.figures.collected, 0) ?? 0;
  const left = items?.reduce((s, e) => s + e.figures.left, 0) ?? 0;

  return (
    <div className="space-y-5">
      <StudentFormHeader title="Events & functions" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      {res.isLoading ? (
        <Skeleton className="h-48 rounded-2xl" />
      ) : !items ? (
        <Card className="flex flex-col items-center gap-3 py-10 text-center">
          <p className="text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the events."}</p>
          <Button variant="outline" onClick={() => res.refetch()}>
            Try again
          </Button>
        </Card>
      ) : items.length === 0 ? (
        <StudentsNotice icon={PartyPopper} tone="primary" title="No event yet" actions={mayMake ? <Button onClick={() => setAdding(true)}>Add event</Button> : undefined}>
          <p>An annual function, a picnic, a sports day: its money is kept apart from the fees.</p>
        </StudentsNotice>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <div className="grid flex-1 gap-4 sm:grid-cols-3">
              <StatCard label="Coming up" value={coming} icon={CalendarDays} tone="primary" hint={`${items.length} this session`} />
              <StatCard label="Collected" value={rupees(collected)} icon={Wallet} tone="success" />
              <StatCard label="Still to collect" value={rupees(left)} icon={IndianRupee} tone="warning" />
            </div>
          </div>
          {mayMake && (
            <div className="flex justify-end">
              <Button onClick={() => setAdding(true)}>
                <Plus className="size-4" aria-hidden />
                Add event
              </Button>
            </div>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {items.map((e) => (
              <EventCard key={e.id} event={e} />
            ))}
          </div>
        </>
      )}
      {adding && <EventDialog onClose={() => setAdding(false)} />}
    </div>
  );
}
