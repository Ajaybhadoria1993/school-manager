import { MessageCircle } from "lucide-react";
import { Link } from "react-router";
import { useAuth } from "../../hooks/useAuth";
import { useGetChatUnreadQuery } from "../../redux/api/chatApi";
import { CHAT_ROLES } from "../../utils/chat";

/** Chat in the top bar (docs/chat.md): the way to the Chat page, with how many messages are unread. */
export function ChatButton() {
  const { user } = useAuth();
  const allowed = !!user && CHAT_ROLES.includes(user.role);
  const res = useGetChatUnreadQuery(undefined, { skip: !allowed });
  if (!allowed) return null;
  const unread = res.data?.data.unread ?? 0;

  return (
    <Link
      to="/chat"
      aria-label={unread > 0 ? `Chat, ${unread} unread` : "Chat"}
      className="relative flex size-10 max-sm:size-9 items-center justify-center rounded-full text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
    >
      <MessageCircle className="size-5" aria-hidden />
      {unread > 0 && (
        <span className="absolute right-0.5 top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold leading-none text-white ring-2 ring-surface">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </Link>
  );
}
