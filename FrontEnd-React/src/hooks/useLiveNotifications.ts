import { useEffect } from "react";
import { useNavigate } from "react-router";
import { sessionEnded } from "../redux/slices/authSlice";
import { clearTokens } from "../utils/auth";
import { useToast } from "../components/ui/toast-context";
import { addLive, notificationsApi, setUnread } from "../redux/api/notificationsApi";
import { applyChatMessage, applyChatRead, rereadChat } from "../redux/api/chatApi";
import { useAppDispatch } from "../redux/hooks";
import { everything, staleForAreas } from "../realtime/liveData";
import { savedHereJustNow } from "../realtime/ownWrites";
import { createRefreshQueue } from "../realtime/refreshQueue";
import { connectNotifications } from "../realtime/notificationSocket";
import { useAuth } from "./useAuth";
import { useReadSessionAgain } from "./usePermissionRefresh";

/**
 * The module a notification is about. The save behind it is announced on its own (data:changed); this also covers what the server says
 * by itself, such as a reminder. Both go through one queue, so a screen reads once.
 */
function areasOf(kind: string): string[] {
  if (kind.startsWith("exam.")) return ["exams"];
  if (kind.startsWith("staff_leave.") || kind === "teacher.attendance") return ["attendance"];
  if (kind.startsWith("timetable.")) return ["timetable"];
  if (kind.startsWith("person.")) return ["attendance"];
  // What somebody did is announced by the save itself (data:changed).
  if (kind === "school.activity") return [];
  if (kind.startsWith("letter.")) return ["letters"];
  if (kind.startsWith("transport.")) return ["transport"];
  // A chat report is announced on its own (chat:changed).
  if (kind.startsWith("chat.")) return [];
  return ["classroom"];
}

/**
 * The modules whose saves can change what the session says: the menu and buttons (permissions), the person's name and role, the school's
 * name and stage. It is read again after one of these, so the top bar follows too.
 */
const SESSION_AREAS = new Set(["permissions", "staff", "academics", "profile", "onboarding", "role-change", "tenants"]);

const clip = (text: string, max = 90) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/**
 * The live line of the signed-in person, for the app shell (docs/notifications.md). A new notification goes on top of the bell with a
 * toast, reading in another tab is heard, and whenever anyone saves something in the school the open screens read their data again, so
 * nobody has to reload. After a break in the line everything on screen is read once more.
 */
export function useLiveNotifications() {
  const { user } = useAuth();
  const dispatch = useAppDispatch();
  const { push } = useToast();
  const navigate = useNavigate();
  const readSessionAgain = useReadSessionAgain();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const queue = createRefreshQueue(dispatch);
    const close = connectNotifications({
      onNotification: (n) => {
        dispatch(addLive(n));
        queue.add(staleForAreas(areasOf(n.kind)));
        if (n.body) push("info", clip(n.body), n.title);
        else push("info", n.title);
      },
      onDataChanged: (areas, mine) => {
        const stale = staleForAreas(areas);
        queue.add(mine ? stale.filter(([slice]) => !savedHereJustNow(slice)) : stale);
        if (areas.some((area) => SESSION_AREAS.has(area))) void readSessionAgain();
      },
      onUnread: (unread, readId) => dispatch(setUnread(unread, readId)),
      onReconnect: () => {
        dispatch(notificationsApi.util.invalidateTags(["Notifications"]));
        dispatch(rereadChat());
        queue.add(everything());
      },
      onChatMessage: (m) => {
        dispatch(applyChatMessage(m, userId));
        // Said aloud only for one that came to me, when that conversation is not the one on screen. A press opens it.
        const open = window.location.pathname === "/chat" && new URLSearchParams(window.location.search).get("with") === m.fromId;
        if (m.fromId !== userId && !open) push("info", clip(m.text), `Message from ${m.fromName ?? "a colleague"}`, () => void navigate(`/chat?with=${m.fromId}`));
      },
      onChatRead: (signal) => dispatch(applyChatRead(signal, userId)),
      onChatChanged: () => dispatch(rereadChat()),
      // A teacher marked themselves present: the school's sheet of the teachers (if it is open) reads again.
      // (A teacher who checked in may have had a substitute taken off: the arrangement page reads again too.)
      onTeacherAttendance: () => queue.add(staleForAreas(["attendance"])),
      onStaffAttendance: () => queue.add(staleForAreas(["attendance"])),
      // The school switched this login off or reset it: signed out now, not at the next request (the app goes to the sign-in page and says why).
      onSessionEnded: (reason) => {
        clearTokens();
        dispatch(sessionEnded(reason));
      },
    });
    return () => {
      queue.stop();
      close();
    };
  }, [userId, dispatch, push, navigate, readSessionAgain]);
}
