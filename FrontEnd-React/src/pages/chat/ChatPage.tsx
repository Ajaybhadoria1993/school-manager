import { useState } from "react";
import { Flag, MessageCircle, Search } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router";
import { ChatReports } from "../../components/chat/ChatReports";
import { ChatStudents } from "../../components/chat/ChatStudents";
import { ChatThread } from "../../components/chat/ChatThread";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useToast } from "../../components/ui/toast-context";
import { useAuth } from "../../hooks/useAuth";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { useGetChatPeopleQuery, useGetChatPersonQuery, useGetChatReportsQuery, useGetChatStudentsQuery } from "../../redux/api/chatApi";
import type { ChatPerson, ChatStudent } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { CHAT_GROUPS, CHAT_ROLES, inChatGroup, type ChatGroupKey } from "../../utils/chat";
import { cn } from "../../utils/helpers";
import { timeAgo } from "../../utils/notifications";

function PersonRow({ person, active, onPick }: { person: ChatPerson; active: boolean; onPick: () => void }) {
  return (
    <button type="button" data-name={person.name} onClick={onPick} aria-current={active ? "true" : undefined} className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors", active ? "bg-primary-soft" : "hover:bg-surface-muted")}>
      <StudentAvatar name={person.name} seed={person.userId} size="sm" className={person.canChat ? undefined : "opacity-40"} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className={cn("truncate text-sm font-bold", person.canChat ? "text-foreground" : "text-foreground-muted")}>{person.name}</span>
          {person.lastAt && <span className="shrink-0 text-[11px] text-foreground-muted">{timeAgo(person.lastAt)}</span>}
        </span>
        <span className="flex items-center justify-between gap-2">
          <span className={cn("truncate text-xs", person.unread ? "font-bold text-foreground" : "text-foreground-muted")}>
            {person.blocked
              ? `${person.roleLabel} · You blocked them`
              : person.lastText
                ? `${person.lastMine ? "You: " : ""}${person.lastText}`
                : person.note
                  ? `${person.roleLabel} · ${person.note}`
                  : person.roleLabel}
          </span>
          {person.unread > 0 && (
            <span className="flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
              {person.unread}
              <span className="sr-only"> unread</span>
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

/** Someone with no open login: why a message cannot reach them, and for the people who run the school the way to give one. */
function NotReachable({ person, mayGive, onBack }: { person: ChatPerson; mayGive: boolean; onBack: () => void }) {
  const teacher = person.userId.startsWith("teacher-");
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-surface-muted px-6 text-center">
      <StudentAvatar name={person.name} seed={person.userId} />
      <p className="font-bold text-foreground">{`${person.name} cannot get a message yet`}</p>
      <p className="max-w-sm text-sm text-foreground-muted">
        {person.note === "No login yet"
          ? "No login is made for them. Once a login is given and they set a password from the email, you can chat."
          : "Their login is not active: they have not set a password from the email, or the login is switched off."}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {mayGive && (
          <Link to={teacher ? `/teachers/${person.recordId}` : "/staff"} className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white">
            {teacher ? "Open profile" : "Open Staff"}
          </Link>
        )}
        <button type="button" onClick={onBack} className="rounded-xl border border-border bg-surface px-4 py-2 text-sm font-bold text-foreground lg:hidden">
          Back
        </button>
      </div>
    </div>
  );
}

/**
 * Chat (`/chat`, docs/chat.md): everyone of the school on the left (all, or the teachers, the staff or the admin alone), the chosen
 * conversation beside it (kept in the address, `?with=`). Whoever may write to parents also has the students; a search under All finds them too.
 * The admin and the principal have what was reported there too, once there is something (`?reports=1`). On a phone one of the two shows at a time.
 */
export default function ChatPage() {
  const { user } = useAuth();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [picked, setGroup] = useState<ChatGroupKey>("all");
  const allowed = !!user && CHAT_ROLES.includes(user.role);
  const res = useGetChatPeopleQuery(undefined, { skip: !allowed, refetchOnMountOrArgChange: true });
  const people = res.data?.data;
  const q = useDebouncedValue(search.trim());
  const students = useGetChatStudentsQuery({ q, page: 1 }, { skip: !allowed, refetchOnMountOrArgChange: true });
  const withId = params.get("with");
  const listed = people?.find((p) => p.userId === withId);
  const alone = useGetChatPersonQuery(withId ?? "", { skip: !allowed || !withId || !people || !!listed });
  const runsSchool = user?.role === "school_admin" || user?.role === "principal";
  const reports = useGetChatReportsQuery(undefined, { skip: !runsSchool, refetchOnMountOrArgChange: true }).data?.data ?? [];
  if (user && !allowed) return <Navigate to="/dashboard" replace />;

  const chosen = listed ?? (withId ? alone.currentData?.data : undefined);
  const reportsOpen = runsSchool && !withId && params.get("reports") === "1";
  const waiting = reports.filter((r) => !r.doneAt).length;
  const hasStudents = students.data?.data.allowed ?? false;
  const group = picked === "students" && !hasStudents ? "all" : picked;
  const words = search.trim().toLowerCase();
  const inGroup = (people ?? []).filter((p) => inChatGroup(p.role, group));
  const found = inGroup.filter((p) => !words || p.name.toLowerCase().includes(words) || p.roleLabel.toLowerCase().includes(words));
  const unreadOf = (key: ChatGroupKey) => (people ?? []).reduce((n, p) => (inChatGroup(p.role, key) ? n + p.unread : n), 0);
  // Under All the students come in with a search; the list of all of them is its own tab.
  const studentsFound = hasStudents && !!words && !!q && (students.currentData?.data.total ?? 0) > 0;
  const stillLooking = hasStudents && !!words && (q !== search.trim() || students.isFetching);
  const noStudents = students.currentData?.data.total === 0;

  const pickStudent = (s: ChatStudent) => {
    if (s.userId) setParams({ with: s.userId });
    else toast.push("info", s.parentName ? `${s.parentName} is not on chat yet. They need to open the latest EduCentrex Parent app once.` : `No parent is saved for ${s.name}.`);
  };

  return (
    <Card className="flex min-h-60 flex-1 overflow-hidden">
      <aside className={cn("w-full shrink-0 flex-col border-border lg:flex lg:w-80 lg:border-r", chosen || reportsOpen ? "hidden" : "flex")}>
        <div className="space-y-2.5 border-b border-border p-3">
          <label className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 focus-within:border-primary!">
            <Search aria-hidden className="size-4 text-foreground-muted" />
            <input
              type="search"
              aria-label="Search people"
              placeholder="Search people"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="h-10 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
            />
          </label>
          <div role="tablist" aria-label="Whom to write to" className="flex gap-1 rounded-xl bg-surface-muted p-1">
            {CHAT_GROUPS.filter((g) => g.key !== "students" || hasStudents).map((g) => {
              const unread = g.key === "all" ? 0 : unreadOf(g.key);
              return (
                <button
                  key={g.key}
                  type="button"
                  role="tab"
                  aria-selected={group === g.key}
                  onClick={() => setGroup(g.key)}
                  className={cn(
                    "relative flex-1 whitespace-nowrap rounded-lg px-1 py-1.5 text-xs font-bold transition-colors",
                    group === g.key ? "bg-surface text-primary shadow-card" : "text-foreground-muted hover:text-foreground"
                  )}
                >
                  {g.label}
                  {unread > 0 && (
                    <span className="absolute right-0.5 top-0.5 size-2 rounded-full bg-primary">
                      <span className="sr-only">{unread} unread</span>
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          {reports.length > 0 && (
            <button
              type="button"
              onClick={() => setParams({ reports: "1" })}
              aria-current={reportsOpen ? "true" : undefined}
              className={cn(
                "flex w-full cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm font-bold transition-colors",
                reportsOpen ? "border-primary/30 bg-primary-soft text-primary-deep" : "border-border bg-surface text-foreground hover:bg-surface-muted"
              )}
            >
              <Flag aria-hidden className={cn("size-4", waiting > 0 ? "text-danger" : "text-foreground-muted")} />
              <span className="flex-1">Reports</span>
              {waiting > 0 && <span className="text-xs text-danger">{`${waiting} to look at`}</span>}
            </button>
          )}
        </div>
        {!people ? (
          res.isFetching ? (
            <Skeleton className="m-3 h-40 rounded-xl" />
          ) : (
            <p className="px-4 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the people."}</p>
          )
        ) : group === "students" ? (
          noStudents ? (
            <p className="px-4 py-8 text-center text-sm text-foreground-muted">{q ? "Nobody found" : CHAT_GROUPS.find((g) => g.key === group)!.none}</p>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-2">
              <ChatStudents key={q} q={q} chosenId={withId} onPick={pickStudent} />
            </div>
          )
        ) : found.length === 0 && group === "all" && stillLooking ? (
          <Skeleton className="m-3 h-20 rounded-xl" />
        ) : found.length === 0 && !(group === "all" && studentsFound) ? (
          <p className="px-4 py-8 text-center text-sm text-foreground-muted">{inGroup.length === 0 && !words ? CHAT_GROUPS.find((g) => g.key === group)!.none : "Nobody found"}</p>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto p-2">
            {found.length > 0 && (
              <ul aria-label="People" className="space-y-0.5">
                {found.map((p) => (
                  <li key={p.userId}>
                    <PersonRow person={p} active={p.userId === chosen?.userId} onPick={() => setParams({ with: p.userId })} />
                  </li>
                ))}
              </ul>
            )}
            {group === "all" && studentsFound && (
              <section>
                <h2 className="px-3 pb-1 pt-3 text-xs font-bold text-foreground-muted">Students</h2>
                <ChatStudents key={q} q={q} chosenId={withId} onPick={pickStudent} />
              </section>
            )}
          </div>
        )}
      </aside>

      <div className={cn("min-w-0 flex-1 flex-col", chosen || reportsOpen ? "flex" : "hidden lg:flex")}>
        {reportsOpen ? (
          <ChatReports onOpen={(userId) => setParams({ with: userId })} onBack={() => setParams({})} />
        ) : chosen && !chosen.canChat ? (
          <NotReachable person={chosen} mayGive={runsSchool} onBack={() => setParams({})} />
        ) : chosen ? (
          <ChatThread key={chosen.userId} person={chosen} onBack={() => setParams({})} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-surface-muted px-4 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-surface text-primary shadow-card">
              <MessageCircle aria-hidden className="size-6" />
            </span>
            <p className="text-sm font-semibold text-foreground-muted">Choose a person to start chatting</p>
          </div>
        )}
      </div>
    </Card>
  );
}
