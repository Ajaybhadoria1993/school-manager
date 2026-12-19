import { clock12 } from "../../../utils/clock";
import { useState } from "react";
import { Link } from "react-router";
import { ArrowRight, PhoneCall, UserX, Users } from "lucide-react";
import type { PeopleToday, PersonToday, ReceptionDashboard } from "../../../types";
import { cn } from "../../../utils/helpers";
import { formatMobile } from "../../../utils/students";
import { Badge } from "../../ui/Badge";
import { DashCard } from "../school/DashCard";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "5 Dec". */
const shortDay = (day: string) => `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;

const viewAll = (to: string | null, label = "View all") =>
  to && (
    <Link to={to} className="inline-flex items-center gap-1 text-primary hover:text-primary-deep">
      {label}
      <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );

/** A number to call: a link that dials on a phone. */
function Phone({ mobile }: { mobile: string | null }) {
  if (!mobile) return <span className="text-xs text-foreground-muted">No number</span>;
  return (
    <a href={`tel:${mobile}`} className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-semibold text-primary hover:underline">
      <PhoneCall className="size-3.5" aria-hidden />
      {formatMobile(mobile)}
    </a>
  );
}

/** The children absent today, each with the parent to call; the classes that have not taken attendance yet above them. */
export function AbsentChildrenCard({ students, link }: { students: NonNullable<ReceptionDashboard["students"]>; link: string | null }) {
  const { absent, notTaken, counts } = students;
  return (
    <DashCard title="Absent children" icon={<UserX className="size-4" />} aside={viewAll(link)}>
      {notTaken.length > 0 && (
        <p className="mb-3 rounded-xl border border-warning-line bg-warning-soft px-3 py-2 text-sm text-foreground">
          <span className="font-semibold">Not marked yet:</span> {notTaken.join(", ")}
        </p>
      )}
      {absent.length === 0 ? (
        <p className="flex min-h-24 items-center justify-center text-sm text-foreground-muted">{students.taken === 0 ? "No class has marked attendance yet" : "No child is absent"}</p>
      ) : (
        <>
          <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto">
            {absent.map((c) => (
              <li key={c.id} aria-label={c.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{c.name}</p>
                  <p className="truncate text-xs text-foreground-muted">
                    {c.className}
                    {c.reason && ` · ${c.reason}`}
                  </p>
                </div>
                <div className="flex min-w-0 items-center gap-3 text-right">
                  {c.parent && <span className="truncate text-xs text-foreground-muted">{`${c.parent.name} (${c.parent.relation})`}</span>}
                  <Phone mobile={c.parent?.mobile ?? null} />
                </div>
              </li>
            ))}
          </ul>
          {counts.absent > absent.length && <p className="mt-2 text-xs text-foreground-muted">{`${counts.absent - absent.length} more on the attendance page`}</p>}
        </>
      )}
    </DashCard>
  );
}

const STATUS: Record<PersonToday, { label: string; tone: "success" | "warning" | "danger" | "info" | "half" | "neutral" }> = {
  not_in: { label: "Not in yet", tone: "neutral" },
  absent: { label: "Absent", tone: "danger" },
  leave: { label: "On leave", tone: "info" },
  late: { label: "Late", tone: "warning" },
  half_day: { label: "Half day", tone: "half" },
  present: { label: "In", tone: "success" },
};
/** The order of the list: who is missing first, who came last. */
const ORDER: PersonToday[] = ["not_in", "absent", "leave", "half_day", "late", "present"];

/** Who of the teachers (and the staff) came today, who is late, away or not in yet: one list, a filter by where they are. */
export function PeopleTodayCard({ teachers, staff, links }: { teachers: PeopleToday | null; staff: PeopleToday | null; links: { teachers: string | null; staff: string | null } }) {
  const groups = [...(teachers ? [{ key: "teachers" as const, label: "Teachers", data: teachers }] : []), ...(staff ? [{ key: "staff" as const, label: "Staff", data: staff }] : [])];
  const [who, setWho] = useState<"teachers" | "staff">(groups[0]?.key ?? "teachers");
  const [show, setShow] = useState<PersonToday | "all">("all");
  const group = groups.find((g) => g.key === who) ?? groups[0];
  if (!group) return null;
  const people = [...group.data.people].filter((p) => show === "all" || p.status === show).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || a.name.localeCompare(b.name));
  const chip = (active: boolean) =>
    cn("cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors", active ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface text-foreground-muted hover:border-primary/40");

  return (
    <DashCard title="Teachers & staff today" icon={<Users className="size-4" />} aside={viewAll(links[group.key])}>
      {groups.length > 1 && (
        <div role="tablist" aria-label="Whose attendance" className="mb-3 inline-flex self-start rounded-xl bg-surface-muted p-1">
          {groups.map((g) => (
            <button
              key={g.key}
              type="button"
              role="tab"
              aria-selected={g.key === group.key}
              onClick={() => {
                setWho(g.key);
                setShow("all");
              }}
              className={cn("cursor-pointer rounded-lg px-4 py-1.5 text-sm font-semibold", g.key === group.key ? "bg-surface text-foreground shadow-card" : "text-foreground-muted")}
            >
              {`${g.label} ${g.data.counts.present + g.data.counts.late + g.data.counts.half_day}/${g.data.total}`}
            </button>
          ))}
        </div>
      )}
      <div className="mb-3 flex flex-wrap gap-2" aria-label="Show">
        <button type="button" aria-pressed={show === "all"} onClick={() => setShow("all")} className={chip(show === "all")}>
          {`All ${group.data.total}`}
        </button>
        {ORDER.filter((s) => group.data.counts[s] > 0).map((s) => (
          <button key={s} type="button" aria-pressed={show === s} onClick={() => setShow(s)} className={chip(show === s)}>
            {`${STATUS[s].label} ${group.data.counts[s]}`}
          </button>
        ))}
      </div>
      {people.length === 0 ? (
        <p className="flex min-h-24 items-center justify-center text-sm text-foreground-muted">{group.data.total === 0 ? "Nobody works today" : "Nobody here"}</p>
      ) : (
        <ul className="max-h-[26rem] divide-y divide-border overflow-y-auto">
          {people.map((p) => (
            <li key={p.id} aria-label={`${p.name}: ${STATUS[p.status].label}`} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{p.name}</p>
                {p.post && <p className="truncate text-xs text-foreground-muted">{p.post}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {p.time && <span className="text-xs tabular-nums text-foreground-muted">{p.lateBy ? `${clock12(p.time)} · ${p.lateBy} min late` : clock12(p.time)}</span>}
                <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}

/** The admission inquiries to call back today, and the ones whose day has passed (oldest first). */
export function FollowUpsCard({ inquiries, today, link }: { inquiries: NonNullable<ReceptionDashboard["inquiries"]>; today: string; link: string | null }) {
  const { followUps, followUpsDue } = inquiries;
  return (
    <DashCard title="Calls to make" description={`${followUpsDue} follow-up${followUpsDue === 1 ? "" : "s"} due`} icon={<PhoneCall className="size-4" />} aside={viewAll(link)}>
      {followUps.length === 0 ? (
        <p className="flex min-h-20 items-center justify-center text-sm text-foreground-muted">No calls due</p>
      ) : (
        <ul className="max-h-[22rem] divide-y divide-border overflow-y-auto">
          {followUps.map((q) => (
            <li key={q.id} aria-label={`${q.childName}: ${q.nextFollowUp < today ? "missed" : "today"}`} className="flex items-center justify-between gap-3 py-2.5">
              <Link to={`/inquiries/${q.id}`} className="min-w-0 hover:underline">
                <p className="truncate text-sm font-semibold text-foreground">
                  {q.childName}
                  {q.className && <span className="font-normal text-foreground-muted">{` · ${q.className}`}</span>}
                </p>
                <p className="truncate text-xs text-foreground-muted">{q.parentName}</p>
              </Link>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <Phone mobile={q.mobile} />
                {q.nextFollowUp < today ? <Badge tone="danger">{`Missed · ${shortDay(q.nextFollowUp)}`}</Badge> : <Badge tone="primary">Today</Badge>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </DashCard>
  );
}
