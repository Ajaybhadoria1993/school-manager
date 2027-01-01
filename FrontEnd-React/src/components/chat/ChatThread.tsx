import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Ban, Check, CheckCheck, Eye, EyeOff, Flag, SendHorizontal, type LucideIcon } from "lucide-react";
import { usePageVisible } from "../../hooks/usePageVisible";
import {
  useBlockChatMutation,
  useGetChatMessagesQuery,
  useHideChatMessageMutation,
  useLazyGetOlderChatMessagesQuery,
  useReadChatMutation,
  useSendChatMessageMutation,
} from "../../redux/api/chatApi";
import type { ChatMessage, ChatPerson } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { CHAT_TEXT_MAX, chatDay, chatTime } from "../../utils/chat";
import { cn } from "../../utils/helpers";
import { StudentAvatar } from "../students/StudentAvatar";
import { Button, quietButtonClass } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";
import { ChatReportDialog } from "./ChatReportDialog";

/** A small button beside a message of theirs. */
function MessageTool({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="cursor-pointer rounded-lg p-1.5 text-foreground-muted hover:bg-surface hover:text-foreground">
      <Icon aria-hidden className="size-4" />
    </button>
  );
}

/**
 * One conversation: its messages (newest at the bottom), and the box to write in, or why it can only be read now. Opening it reads what the
 * other wrote. The person can be reported or blocked from the top, a message of theirs reported or hidden from beside it.
 */
export function ChatThread({ person, onBack }: { person: ChatPerson; onBack: () => void }) {
  const { userId } = person;
  const res = useGetChatMessagesQuery(userId, { refetchOnMountOrArgChange: true });
  const [loadOlder, olderRes] = useLazyGetOlderChatMessagesQuery();
  const [olderPages, setOlderPages] = useState<{ of: number; items: ChatMessage[]; hasMore: boolean } | null>(null);
  const [send, { isLoading: sending }] = useSendChatMessageMutation();
  const [read] = useReadChatMutation();
  const [block, { isLoading: blocking }] = useBlockChatMutation();
  const [hide] = useHideChatMessageMutation();
  const [reporting, setReporting] = useState<{ message: ChatMessage | null } | null>(null);
  const [text, setText] = useState("");
  const toast = useToast();
  const log = useRef<HTMLDivElement>(null);

  // Once the conversation is read again (a message was hidden or taken away), the older pages are from before it.
  const readAt = res.fulfilledTimeStamp ?? 0;
  const older = olderPages?.of === readAt ? olderPages : null;
  const newest = res.data?.data.items;
  const items = [...(older?.items ?? []).filter((o) => !newest?.some((n) => n.id === o.id)), ...(newest ?? [])];
  const hasMore = older?.hasMore ?? res.data?.data.hasMore ?? false;
  const lastId = newest?.[newest.length - 1]?.id;
  const unreadHere = newest?.some((m) => m.fromId === userId && !m.readAt) ?? false;

  // Not while the tab is behind another: "Seen" is said of what was on the screen.
  const visible = usePageVisible();
  useEffect(() => {
    if (unreadHere && visible) void read(userId);
  }, [unreadHere, lastId, userId, read, visible]);

  // A new message is brought into view; older pages put above do not move the reader down.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lastId]);

  async function showOlder() {
    if (!items.length) return;
    const got = (await loadOlder({ userId, before: items[0].id }).unwrap()).data;
    setOlderPages({ of: readAt, items: [...got.items, ...(older?.items ?? [])], hasMore: got.hasMore });
  }

  async function setBlocked(blocked: boolean) {
    try {
      await block({ userId, blocked }).unwrap();
      toast.push("success", blocked ? `${person.name} is blocked. Neither of you can write until you unblock them.` : `${person.name} is unblocked.`);
    } catch (err) {
      toast.push("error", getApiError(err)?.message ?? "Please try again.", blocked ? "Not blocked" : "Not unblocked");
    }
  }

  async function setHidden(messageId: string, hidden: boolean) {
    try {
      await hide({ userId, messageId, hidden }).unwrap();
    } catch (err) {
      toast.push("error", getApiError(err)?.message ?? "Please try again.", hidden ? "Not hidden" : "Not shown");
    }
  }

  async function submit() {
    const written = text.trim();
    if (!written || sending) return;
    setText("");
    try {
      await send({ userId, text: written }).unwrap();
    } catch (err) {
      setText(written);
      toast.push("error", getApiError(err)?.message ?? "Please try again.", "Message not sent");
    }
  }

  // "Seen" is said once, under the last of mine that was read.
  const seenId = [...items].reverse().find((m) => m.toId === userId && m.readAt)?.id;

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <button type="button" onClick={onBack} aria-label="Back to people" className="rounded-lg p-1.5 text-foreground-muted hover:bg-surface-muted lg:hidden">
          <ArrowLeft aria-hidden className="size-5" />
        </button>
        <StudentAvatar name={person.name} seed={userId} size="sm" />
        <div className="min-w-0 leading-tight">
          <h2 className="truncate font-bold text-foreground">{person.name}</h2>
          <p className="truncate text-xs text-foreground-muted">{person.roleLabel}</p>
        </div>
        <div className="ml-auto flex shrink-0 gap-2">
          <button type="button" onClick={() => setReporting({ message: null })} aria-label={`Report ${person.name}`} className={quietButtonClass}>
            <Flag aria-hidden className="size-3.5" />
            <span className="hidden sm:inline">Report</span>
          </button>
          {person.canBlock && (
            <button type="button" onClick={() => void setBlocked(!person.blocked)} disabled={blocking} aria-label={`${person.blocked ? "Unblock" : "Block"} ${person.name}`} className={quietButtonClass}>
              <Ban aria-hidden className="size-3.5" />
              <span className="hidden sm:inline">{person.blocked ? "Unblock" : "Block"}</span>
            </button>
          )}
        </div>
      </header>

      <div ref={log} role="log" aria-label={`Messages with ${person.name}`} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto bg-surface-muted px-4 py-4">
        {res.isLoading ? (
          <Skeleton className="h-24 rounded-xl" />
        ) : res.isError && !newest ? (
          <p className="py-10 text-center text-sm text-danger">{getApiError(res.error)?.message ?? "Could not load the messages."}</p>
        ) : items.length === 0 ? (
          <p className="py-10 text-center text-sm text-foreground-muted">No messages yet. Write the first one below.</p>
        ) : (
          <>
            {hasMore && (
              <div className="text-center">
                <button type="button" onClick={() => void showOlder()} disabled={olderRes.isFetching} className="rounded-lg px-3 py-1 text-xs font-bold text-primary hover:bg-surface disabled:opacity-60">
                  Show older
                </button>
              </div>
            )}
            {items.map((m, i) => {
              const mine = m.toId === userId;
              const newDay = i === 0 || chatDay(items[i - 1].createdAt) !== chatDay(m.createdAt);
              return (
                <div key={m.id}>
                  {newDay && <p className="my-3 text-center text-xs font-semibold text-foreground-muted">{chatDay(m.createdAt)}</p>}
                  <div className={cn("group flex items-center gap-1", mine ? "justify-end" : "justify-start")}>
                    <div className={cn("min-w-0 max-w-[85%] rounded-2xl px-3.5 py-2 shadow-card sm:max-w-[70%]", mine ? "rounded-br-md bg-primary text-white" : "rounded-bl-md bg-surface text-foreground")}>
                      <p className={cn("whitespace-pre-wrap break-words text-sm", m.gone && "italic opacity-75")}>{m.text}</p>
                      <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[11px]", mine ? "text-white/80" : "text-foreground-muted")}>
                        {chatTime(m.createdAt)}
                        {mine && (m.readAt ? <CheckCheck aria-hidden className="size-3.5" /> : <Check aria-hidden className="size-3.5" />)}
                      </p>
                    </div>
                    {!mine && m.gone !== "removed" && (
                      <span className="flex shrink-0 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100">
                        {m.gone ? (
                          <MessageTool icon={Eye} label="Show this message" onClick={() => void setHidden(m.id, false)} />
                        ) : (
                          <>
                            <MessageTool icon={Flag} label="Report this message" onClick={() => setReporting({ message: m })} />
                            <MessageTool icon={EyeOff} label="Hide this message" onClick={() => void setHidden(m.id, true)} />
                          </>
                        )}
                      </span>
                    )}
                  </div>
                  {m.id === seenId && <p className="mt-0.5 text-right text-[11px] font-semibold text-foreground-muted">Seen</p>}
                </div>
              );
            })}
          </>
        )}
      </div>

      {person.canWrite === false ? (
        <p className="border-t border-border px-4 py-4 text-center text-sm font-semibold text-foreground-muted">{person.note ?? "You can only read this chat now."}</p>
      ) : (
        <form
          className="flex items-end gap-2 border-t border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            aria-label="Message"
            value={text}
            rows={1}
            maxLength={CHAT_TEXT_MAX}
            placeholder="Write a message"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter starts a new line.
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            className="field-sizing-content max-h-32 min-h-11 flex-1 resize-none rounded-xl border border-border bg-surface px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary!"
          />
          <Button type="submit" aria-label="Send" disabled={!text.trim() || sending} className="h-11 shrink-0 px-4">
            <SendHorizontal aria-hidden className="size-4" />
          </Button>
        </form>
      )}
      {reporting && <ChatReportDialog person={person} message={reporting.message} onClose={() => setReporting(null)} />}
    </section>
  );
}
