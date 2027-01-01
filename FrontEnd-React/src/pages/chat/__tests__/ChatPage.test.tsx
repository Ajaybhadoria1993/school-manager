import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ChatButton } from "../../../components/layout/ChatButton";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { applyChatMessage, applyChatRead } from "../../../redux/api/chatApi";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ChatMessage, ChatPerson } from "../../../types";
import ChatPage from "../ChatPage";

/**
 * Chat between the people of a school (asked 2026-12-05, "yaha chat ka bhi option rkho"): a person on the left, the conversation beside it;
 * new messages and "Seen" come on the socket.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

const person = (userId: string, name: string, more: Partial<ChatPerson> = {}): ChatPerson => ({ userId, name, role: "teacher", roleLabel: "Teacher", lastText: null, lastAt: null, lastMine: false, unread: 0, canChat: true, canWrite: true, note: null, blocked: false, canBlock: true, recordId: null, ...more });
const message = (id: string, fromId: string, toId: string, text: string, more: Partial<ChatMessage> = {}): ChatMessage => ({ id, fromId, toId, text, readAt: null, createdAt: "2026-12-05T04:00:00.000Z", ...more });

function open(handlers: Record<string, Handler>, path = "/chat", element: React.ReactElement = <ChatPage />) {
  const me = signInAs("school_admin");
  const calls = fakeApi(handlers);
  const router = createMemoryRouter([{ path: "/chat", element }], { initialEntries: [path] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  const myId = (store.getState() as { auth: { user: { id: string } } }).auth.user.id;
  return { me, myId, calls, router, user: userEvent.setup() };
}
const posts = (calls: { method: string; path: string }[]) => calls.filter((c) => c.method === "POST").map((c) => c.path);

const PEOPLE = [person("p1", "Meena Singh", { lastText: "Marks sent", lastAt: "2026-12-05T04:00:00.000Z", unread: 1 }), person("p2", "Dev Patel")];

describe("the Chat page", () => {
  it("lists the people with the last message and what is unread, and finds one by name", async () => {
    const { user } = open({ "GET /chat/people": () => PEOPLE });
    const list = await screen.findByRole("list", { name: "People" });
    const meena = within(list).getByRole("button", { name: /Meena Singh/ });
    expect(meena).toHaveTextContent("Marks sent");
    expect(meena).toHaveTextContent("1 unread");
    await user.type(screen.getByRole("searchbox", { name: "Search people" }), "dev");
    expect(within(list).queryByRole("button", { name: /Meena Singh/ })).toBeNull();
    expect(within(list).getByRole("button", { name: /Dev Patel/ })).toBeInTheDocument();
  });

  // 2026-12-05, asked for: "teacher unki list, aise hi staff ki list, jisse kisi ko bhi message kar pau; teacher side bhi aisa hi".
  it.each(["school_admin", "teacher"] as const)("has a list each of the teachers, the staff and the admin, for the %s", async (role) => {
    signInAs(role);
    fakeApi({
      "GET /chat/people": () => [
        person("p1", "Meena Singh", { unread: 2, lastText: "Hi", lastAt: "2026-12-05T04:00:00.000Z" }),
        person("p3", "Asha Rao", { role: "receptionist", roleLabel: "Receptionist" }),
        person("p4", "Ravi Sharma", { role: "accountant", roleLabel: "Accountant" }),
        person("p5", "Anita Verma", { role: "school_admin", roleLabel: "School admin" }),
        person("p6", "Sunil Jain", { role: "principal", roleLabel: "Principal" }),
      ],
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={createMemoryRouter([{ path: "/chat", element: <ChatPage /> }], { initialEntries: ["/chat"] })} />
        </ToastProvider>
      </Provider>
    );
    const user = userEvent.setup();
    const list = await screen.findByRole("list", { name: "People" });
    const names = () => within(screen.getByRole("list", { name: "People" })).getAllByRole("button").map((b) => b.getAttribute("data-name"));
    expect(within(list).getAllByRole("button")).toHaveLength(5);

    expect(screen.getByRole("tab", { name: /Teachers/ })).toHaveTextContent("2 unread");
    await user.click(screen.getByRole("tab", { name: /Teachers/ }));
    expect(names()).toEqual(["Meena Singh"]);
    await user.click(screen.getByRole("tab", { name: /Staff/ }));
    expect(names()).toEqual(["Asha Rao", "Ravi Sharma"]);
    await user.click(screen.getByRole("tab", { name: /Admin/ }));
    expect(names()).toEqual(["Anita Verma", "Sunil Jain"]);
    await user.click(screen.getByRole("tab", { name: "All" }));
    expect(names()).toHaveLength(5);
  });

  it("says so when a group has nobody to write to", async () => {
    const { user } = open({ "GET /chat/people": () => [person("p1", "Meena Singh")] });
    await user.click(await screen.findByRole("tab", { name: /Staff/ }));
    expect(screen.getByText("No staff member has a login yet")).toBeInTheDocument();
  });

  it("lists a teacher with no login too, says why they cannot be written to, and leads the admin to their profile", async () => {
    const { user, calls } = open({ "GET /chat/people": () => [person("p1", "Meena Singh"), person("teacher-t9", "Nitin Joshi", { canChat: false, note: "No login yet", recordId: "t9" })] });
    const row = await screen.findByRole("button", { name: /Nitin Joshi/ });
    expect(row).toHaveTextContent("No login yet");
    await user.click(row);
    expect(screen.getByText(/Nitin Joshi cannot get a message yet/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open profile" })).toHaveAttribute("href", "/teachers/t9");
    expect(screen.queryByRole("textbox", { name: "Message" })).toBeNull();
    // No conversation is asked for.
    expect(calls.map((c) => c.path).sort()).toEqual(["/chat/people", "/chat/reports", "/chat/students"]);
  });

  it("opens a conversation, marks it read, and sends with Enter", async () => {
    let items: ChatMessage[] = [];
    let myId = "";
    const opened = open({
      "GET /chat/people": () => PEOPLE,
      "GET /chat/p1/messages": () => ({ items, hasMore: false }),
      "POST /chat/p1/read": () => ({ unread: 0 }),
      "POST /chat/p1/messages": (body) => message("m2", myId, "p1", (body as { text: string }).text),
    });
    myId = opened.myId;
    items = [message("m1", "p1", myId, "Marks sent")];
    await opened.user.click(await screen.findByRole("button", { name: /Meena Singh/ }));
    const log = await screen.findByRole("log", { name: "Messages with Meena Singh" });
    expect(await within(log).findByText("Marks sent")).toBeInTheDocument();
    await waitFor(() => expect(posts(opened.calls)).toContain("/chat/p1/read"));

    await opened.user.type(screen.getByRole("textbox", { name: "Message" }), "Thank you{Enter}");
    expect(await within(log).findByText("Thank you")).toBeInTheDocument();
    expect(opened.calls.find((c) => c.path === "/chat/p1/messages" && c.method === "POST")?.body).toEqual({ text: "Thank you" });
    expect(screen.getByRole("textbox", { name: "Message" })).toHaveValue("");
  });

  it("shows a message that comes on the socket, and Seen when the other has read", async () => {
    let myId = "";
    const opened = open({ "GET /chat/people": () => PEOPLE, "GET /chat/p2/messages": () => ({ items: [message("m1", myId, "p2", "Are you there?")], hasMore: false }), "POST /chat/p2/read": () => ({ unread: 0 }) }, "/chat?with=p2");
    myId = opened.myId;
    const log = await screen.findByRole("log", { name: "Messages with Dev Patel" });
    await within(log).findByText("Are you there?");
    expect(within(log).queryByText("Seen")).toBeNull();

    store.dispatch(applyChatRead({ by: "p2", with: myId }, myId));
    expect(await within(log).findByText("Seen")).toBeInTheDocument();
    store.dispatch(applyChatMessage(message("m2", "p2", myId, "Yes, here"), myId));
    expect(await within(log).findByText("Yes, here")).toBeInTheDocument();
  });
});

describe("Chat in the top bar", () => {
  it.each(["school_admin", "principal", "teacher", "accountant", "receptionist", "management", "staff"] as const)("is there for the %s", async (role) => {
    signInAs(role);
    fakeApi({ "GET /chat/unread": () => ({ unread: 0 }) });
    const router = createMemoryRouter([{ path: "/", element: <ChatButton /> }]);
    render(
      <Provider store={store}>
        <RouterProvider router={router} />
      </Provider>
    );
    expect(await screen.findByRole("link", { name: "Chat" })).toBeInTheDocument();
  });

  it("is a link to the Chat page with the unread count on it", async () => {
    open({ "GET /chat/unread": () => ({ unread: 3 }) }, "/chat", <ChatButton />);
    const link = await screen.findByRole("link", { name: "Chat, 3 unread" });
    expect(link).toHaveAttribute("href", "/chat");
    expect(link).toHaveTextContent("3");
  });
});
