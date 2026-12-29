import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import FeedbackInboxPage from "../FeedbackInbox";
import { ToastProvider } from "../../../components/ui/toast-context";

/** Feedback Inbox (2026-12-18): the school's list of all the notes teachers wrote about children, newest first, a page at a time. */

const note = (id: string, text: string, createdAt: string, extra: object = {}) => ({
  id,
  text,
  createdAt,
  author: { name: "Dev Patel" },
  student: { id: "s1", name: "Asha Verma" },
  classLabel: "Class 5 - A",
  ...extra,
});
const FIRST = [note("n3", "Needs to sit in front", "2026-12-18T10:36:00.000Z"), note("n2", "Reads well", "2026-12-17T05:00:00.000Z", { author: { name: "Meena Singh" }, student: { id: "s2", name: "Kabir Rao" } })];
const OLDER = [note("n1", "Forgot the homework", "2026-12-10T05:00:00.000Z")];

function open(answer: (query: URLSearchParams) => unknown) {
  signInAs("school_admin");
  const calls = fakeApi({ "GET /classroom/feedback/all": (_body, query) => answer(query) });
  const router = createMemoryRouter([{ path: "/feedback-inbox", element: <FeedbackInboxPage /> }], { initialEntries: ["/feedback-inbox"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("the Feedback Inbox", () => {
  it("lists every note with the child (a link to their page), the class, who wrote it, the day and the time", async () => {
    open(() => ({ items: FIRST, more: false }));
    const first = (await screen.findByText("Needs to sit in front")).closest("li") as HTMLElement;
    expect(within(first).getByRole("link", { name: "Asha Verma" })).toHaveAttribute("href", "/school/students/s1");
    expect(within(first).getByText("Class 5 - A")).toBeInTheDocument();
    expect(within(first).getByText("Dev Patel · 18 Dec, 4:06 pm")).toBeInTheDocument();
    const second = screen.getByText("Reads well").closest("li") as HTMLElement;
    expect(within(second).getByRole("link", { name: "Kabir Rao" })).toHaveAttribute("href", "/school/students/s2");
    expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument();
  });

  it("Show older reads the page after the last note and adds it below, until there is no more", async () => {
    const { calls, user } = open((query) => (query.get("before") ? { items: OLDER, more: false } : { items: FIRST, more: true }));
    await screen.findByText("Needs to sit in front");
    await user.click(screen.getByRole("button", { name: "Show older" }));
    expect(await screen.findByText("Forgot the homework")).toBeInTheDocument();
    expect(screen.getByText("Needs to sit in front")).toBeInTheDocument();
    const asked = calls.filter((c) => c.path === "/classroom/feedback/all").map((c) => c.query);
    expect(asked).toHaveLength(2);
    expect(asked[0]).not.toContain("before");
    expect(asked[1]).toContain("before=2026-12-17T05%3A00%3A00.000Z");
    expect(asked[1]).toContain("beforeId=n2");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Show older" })).not.toBeInTheDocument());
  });

  it("when a new note arrives the older pages are dropped, so no note is lost between the pages", async () => {
    let fresh = false;
    const { user } = open((query) => (query.get("before") ? { items: OLDER, more: false } : fresh ? { items: [note("n4", "Brand new", "2026-12-19T09:00:00.000Z"), ...FIRST], more: true } : { items: FIRST, more: true }));
    await screen.findByText("Needs to sit in front");
    await user.click(screen.getByRole("button", { name: "Show older" }));
    await screen.findByText("Forgot the homework");
    fresh = true;
    store.dispatch(allApiSlices.find((s) => s.reducerPath === "classroomApi")!.util.invalidateTags(["Feedback"] as never));
    expect(await screen.findByText("Brand new")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText("Forgot the homework")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Show older" })).toBeInTheDocument();
  });

  it("says there is none yet", async () => {
    open(() => ({ items: [], more: false }));
    expect(await screen.findByText("No feedback yet.")).toBeInTheDocument();
  });
});
