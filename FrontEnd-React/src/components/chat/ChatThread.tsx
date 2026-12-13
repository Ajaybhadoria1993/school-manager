import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, SendHorizontal } from "lucide-react";
import { useGetChatMessagesQuery, useLazyGetOlderChatMessagesQuery, useReadChatMutation, useSendChatMessageMutation } from "../../redux/api/chatApi";
import type { ChatMessage, ChatPerson } from "../../types";
import { getApiError } from "../../utils/apiErrors";
import { CHAT_TEXT_MAX, chatDay, chatTime } from "../../utils/chat";
import { cn } from "../../utils/helpers";
import { StudentAvatar } from "../students/StudentAvatar";
import { Button } from "../ui/Button";
import { Skeleton } from "../ui/Skeleton";
import { useToast } from "../ui/toast-context";

/** One conversation: its messages (newest at the bottom), and the box to write in. Opening it reads what the other wrote. */
export function ChatThread({ person, onBack }: { person: ChatPerson; onBack: () => void }) {
  const { userId } = person;
  const res = useGetChatMessagesQuery(userId, { refetchOnMountOrArgChange: true });
  const [loadOlder, olderRes] = useLazyGetOlderChatMessagesQuery();
  const [older, setOlder] = useState<ChatMessage[]>([]);
  const [olderHasMore, setOlderHasMore] = useState<boolean | null>(null);
  const [send, { isLoading: sending }] = useSendChatMessageMutation();
  const [read] = useReadChatMutation();
  const [text, setText] = useState("");
  const toast = useToast();
  const log = useRef<HTMLDivElement>(null);

  const newest = res.data?.data.items;
  const items = [...older.filter((o) => !newest?.some((n) => n.id === o.id)), ...(newest ?? [])];
  const hasMore = olderHasMore ?? res.data?.data.hasMore ?? false;
  const lastId = newest?.[newest.length - 1]?.id;
  const unreadHere = newest?.some((m) => m.fromId === userId && !m.readAt) ?? false;

  useEffect(() => {
    if (unreadHere) void read(userId);
  }, [unreadHere, lastId, userId, read]);

  // A new message is brought into view; older pages put above do not move the reader down.
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lastId]);

  async function showOlder() {
    if (!items.length) return;
    const got = (await loadOlder({ userId, before: items[0].id }).unwrap()).data;
    setOlder((list) => [...got.items, ...list]);
    setOlderHasMore(got.hasMore);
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
                  <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                    <div className={cn("max-w-[85%] rounded-2xl px-3.5 py-2 shadow-card sm:max-w-[70%]", mine ? "rounded-br-md bg-primary text-white" : "rounded-bl-md bg-surface text-foreground")}>
                      <p className="whitespace-pre-wrap break-words text-sm">{m.text}</p>
                      <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-[11px]", mine ? "text-white/80" : "text-foreground-muted")}>
                        {chatTime(m.createdAt)}
                        {mine && (m.readAt ? <CheckCheck aria-hidden className="size-3.5" /> : <Check aria-hidden className="size-3.5" />)}
                      </p>
                    </div>
                  </div>
                  {m.id === seenId && <p className="mt-0.5 text-right text-[11px] font-semibold text-foreground-muted">Seen</p>}
                </div>
              );
            })}
          </>
        )}
      </div>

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
    </section>
  );
}
