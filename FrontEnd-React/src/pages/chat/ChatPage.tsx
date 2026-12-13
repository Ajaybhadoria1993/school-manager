import { useState } from "react";
import { MessageCircle, Search } from "lucide-react";
import { Link, Navigate, useSearchParams } from "react-router";
import { ChatThread } from "../../components/chat/ChatThread";
import { StudentAvatar } from "../../components/students/StudentAvatar";
import { Card } from "../../components/ui/Card";
import { Skeleton } from "../../components/ui/Skeleton";
import { useAuth } from "../../hooks/useAuth";
import { useGetChatPeopleQuery } from "../../redux/api/chatApi";
import type { ChatPerson } from "../../types";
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
            {person.lastText ? `${person.lastMine ? "You: " : ""}${person.lastText}` : person.note ? `${person.roleLabel} · ${person.note}` : person.roleLabel}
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
 * conversation beside it (kept in the address, `?with=`).
 * On a phone one of the two shows at a time.
 */
export default function ChatPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState<ChatGroupKey>("all");
  const allowed = !!user && CHAT_ROLES.includes(user.role);
  const res = useGetChatPeopleQuery(undefined, { skip: !allowed, refetchOnMountOrArgChange: true });
  if (user && !allowed) return <Navigate to="/dashboard" replace />;

  const people = res.data?.data;
  const chosen = people?.find((p) => p.userId === params.get("with"));
  const words = search.trim().toLowerCase();
  const inGroup = (people ?? []).filter((p) => inChatGroup(p.role, group));
  const found = inGroup.filter((p) => !words || p.name.toLowerCase().includes(words) || p.roleLabel.toLowerCase().includes(words));
  const unreadOf = (key: ChatGroupKey) => (people ?? []).reduce((n, p) => (inChatGroup(p.role, key) ? n + p.unread : n), 0);

  return (
    <Card className="flex h-[calc(100dvh-7rem)] min-h-[24rem] overflow-hidden lg:h-[calc(100dvh-7.5rem)]">
      <aside className={cn("w-full shrink-0 flex-col border-border lg:flex lg:w-80 lg:border-r", chosen ? "hidden" : "flex")}>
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
            {CHAT_GROUPS.map((g) => {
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
        </div>
        {!people ? (
          res.isFetching ? (
            <Skeleton className="m-3 h-40 rounded-xl" />
          ) : (
            <p className="px-4 py-8 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the people."}</p>
          )
        ) : found.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-foreground-muted">{inGroup.length === 0 ? CHAT_GROUPS.find((g) => g.key === group)!.none : "Nobody found"}</p>
        ) : (
          <ul aria-label="People" className="min-h-0 flex-1 space-y-0.5 overflow-y-auto p-2">
            {found.map((p) => (
              <li key={p.userId}>
                <PersonRow person={p} active={p.userId === chosen?.userId} onPick={() => setParams({ with: p.userId })} />
              </li>
            ))}
          </ul>
        )}
      </aside>

      <div className={cn("min-w-0 flex-1 flex-col", chosen ? "flex" : "hidden lg:flex")}>
        {chosen && !chosen.canChat ? (
          <NotReachable person={chosen} mayGive={user?.role === "school_admin" || user?.role === "principal"} onBack={() => setParams({})} />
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
