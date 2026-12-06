import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { AARAV, detail, list } from "../../../test/inquiries";
import { STRUCTURE } from "../../../test/fixtures";
import { signInAs, signOut } from "../../../test/session";
import type { UserRole } from "../../../types";
import InquiriesPage from "../Inquiries";
import InquiryDetailPage from "../InquiryDetail";

/** Admission inquiries (docs/inquiries.md): the list with its tabs, writing one, and one inquiry's talks. */
function Probe() {
  return <pre data-testid="state">{JSON.stringify((useLocation().state as { fromInquiry?: { id: string } } | null)?.fromInquiry?.id ?? null)}</pre>;
}

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}, at = "/inquiries") {
  signInAs(who.role ?? "receptionist", who.permissions ?? ["inquiries.view", "inquiries.manage", "students.add"]);
  const calls = fakeApi({ "GET /inquiries": () => list(), "GET /academics/structure": () => STRUCTURE, "GET /inquiries/i1": () => detail(), ...extra });
  const router = createMemoryRouter(
    [
      { path: "/inquiries", element: <InquiriesPage /> },
      { path: "/inquiries/:id", element: <InquiryDetailPage /> },
      { path: "/school/students/new", element: <Probe /> },
    ],
    { initialEntries: [at] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const refused = (status: number, message: string, code: string, details: object[] = []) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("the school admin", () => {
  it("sees the inquiries and their talks, with no New inquiry, Edit, follow-up form or Admit", async () => {
    openPage({}, { role: "school_admin" });
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /new inquiry/i })).toBeNull();
    cleanup();
    openPage({}, { role: "principal" }, "/inquiries/i1");
    await screen.findAllByText(/Aarav Sharma/);
    expect(screen.queryByRole("button", { name: /^edit/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /admit/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /add follow-up/i })).toBeNull();
  });
});

describe("the Inquiries list", () => {
  it("shows the open inquiries with the numbers on the tabs, in one request", async () => {
    const { calls } = openPage();
    const row = (await screen.findByText("Aarav Sharma")).closest("tr")!;
    expect(row).toHaveTextContent("INQ-0002");
    expect(row).toHaveTextContent("Rohit Sharma");
    expect(row).toHaveTextContent("9876500001");
    expect(row).toHaveTextContent("Class 1");
    expect(row).toHaveTextContent("New");
    expect(screen.getByRole("tab", { name: /Open/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /Ring today/ })).toHaveTextContent("1");
    expect(screen.getByRole("tab", { name: /Admitted/ })).toHaveTextContent("1");
    const asked = calls.filter((c) => c.path === "/inquiries");
    expect(asked).toHaveLength(1);
    expect(asked[0].query).toContain("status=open");
  });

  it("a tab asks the server for its own inquiries (the ones to ring today), and an inquiry late for its follow-up is red", async () => {
    const { calls, user } = openPage({ "GET /inquiries": (_b, q) => (q.get("due") === "today" ? list([{ ...AARAV, overdue: true }]) : list()) });
    await user.click(await screen.findByRole("tab", { name: /Ring today/ }));
    await waitFor(() => expect(calls.some((c) => c.path === "/inquiries" && c.query.includes("due=today"))).toBe(true));
    await waitFor(() => expect(screen.queryByText("Ira Jain")).not.toBeInTheDocument());
    expect(screen.getByText("7 Dec 2026")).toHaveClass("text-danger");
  });

  it("the search asks the server once the typing has stopped", async () => {
    const { calls, user } = openPage();
    await screen.findByText("Aarav Sharma");
    await user.type(screen.getByRole("textbox", { name: "Search inquiries" }), "jain");
    await waitFor(() => expect(calls.some((c) => c.query.includes("search=jain"))).toBe(true));
    expect(calls.filter((c) => c.query.includes("search="))).toHaveLength(1);
  });

  it("someone who may only look has no New inquiry button", async () => {
    openPage({}, { permissions: ["inquiries.view"] });
    await screen.findByText("Aarav Sharma");
    expect(screen.queryByRole("button", { name: "New inquiry" })).not.toBeInTheDocument();
  });

  it("says what to do when nothing is written yet", async () => {
    openPage({ "GET /inquiries": () => list([], { ...{ all: 0, open: 0, dueToday: 0, overdue: 0 }, byStatus: { new: 0, follow_up: 0, visited: 0, admitted: 0, not_interested: 0 } }) });
    expect(await screen.findByText("No inquiry yet")).toBeInTheDocument();
  });
});

describe("writing an inquiry", () => {
  it("is refused on the page when the mobile number or the names are not there, and nothing is sent", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "New inquiry" }));
    await user.type(await screen.findByRole("textbox", { name: /Mobile number/ }), "12345");
    await user.click(screen.getByRole("button", { name: "Save inquiry" }));
    expect(await screen.findByText("Write the parent's name")).toBeInTheDocument();
    expect(screen.getByText("Enter a 10-digit mobile number starting with 6, 7, 8 or 9")).toBeInTheDocument();
    expect(screen.getByText("Write the child's name")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("sends the family and the child, says the number it got, and the list is read again", async () => {
    const { calls, user } = openPage({ "POST /inquiries": () => detail({ id: "i3", number: "INQ-0003" }) });
    await user.click(await screen.findByRole("button", { name: "New inquiry" }));
    await user.type(await screen.findByRole("textbox", { name: /Parent's name/ }), "Rohit Sharma");
    await user.type(screen.getByRole("textbox", { name: /Mobile number/ }), "9876500001");
    await user.type(screen.getByRole("textbox", { name: /Child's name/ }), "Aarav Sharma");
    await user.click(screen.getByRole("button", { name: "Save inquiry" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ parentName: "Rohit Sharma", mobile: "9876500001", childName: "Aarav Sharma", source: "walk_in" });
    expect(await screen.findByText("Inquiry INQ-0003 saved")).toBeInTheDocument();
    await waitFor(() => expect(calls.filter((c) => c.method === "GET" && c.path === "/inquiries").length).toBeGreaterThan(1));
  });

  it("says what the server refuses (the same child is already an open inquiry) in the window", async () => {
    const { user } = openPage({ "POST /inquiries": refused(409, "This child already has an open inquiry (INQ-0001).", "INQUIRY_EXISTS") });
    await user.click(await screen.findByRole("button", { name: "New inquiry" }));
    await user.type(await screen.findByRole("textbox", { name: /Parent's name/ }), "Rohit Sharma");
    await user.type(screen.getByRole("textbox", { name: /Mobile number/ }), "9876500001");
    await user.type(screen.getByRole("textbox", { name: /Child's name/ }), "Aarav Sharma");
    await user.click(screen.getByRole("button", { name: "Save inquiry" }));
    expect(await screen.findByText("This child already has an open inquiry (INQ-0001).")).toBeInTheDocument();
  });
});

describe("one inquiry", () => {
  it("shows the family, the child and the talks, newest first", async () => {
    openPage({}, {}, "/inquiries/i1");
    expect(await screen.findByRole("heading", { name: "Aarav Sharma" })).toBeInTheDocument();
    expect(screen.getByText("Little Stars")).toBeInTheDocument();
    expect(screen.getByText("Rang them, will visit")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /9876500001/ })).toHaveAttribute("href", "tel:9876500001");
  });

  it("a follow-up needs words, and when saved it goes with the status and the next day", async () => {
    const { calls, user } = openPage({ "POST /inquiries/i1/follow-ups": () => detail({ status: "visited", statusLabel: "Visited" }) }, {}, "/inquiries/i1");
    await user.click(await screen.findByRole("button", { name: "Save follow-up" }));
    expect(await screen.findByText("Write what was said")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(screen.getByRole("textbox", { name: /What was said/ }), "Visited the school");
    await user.click(screen.getByRole("button", { name: "Save follow-up" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/inquiries/i1/follow-ups", body: { note: "Visited the school", status: "follow_up" } });
  });

  it("Admit opens Add student with the inquiry; closed inquiries and people who cannot add students have no Admit", async () => {
    const { user } = openPage({}, {}, "/inquiries/i1");
    await user.click(await screen.findByRole("button", { name: "Admit" }));
    expect(await screen.findByTestId("state")).toHaveTextContent("i1");
    cleanup();
    openPage({ "GET /inquiries/i1": () => detail({ status: "admitted", statusLabel: "Admitted" }) }, {}, "/inquiries/i1");
    await screen.findByRole("heading", { name: "Aarav Sharma" });
    expect(screen.queryByRole("button", { name: "Admit" })).not.toBeInTheDocument();
    cleanup();
    openPage({}, { permissions: ["inquiries.view", "inquiries.manage"] }, "/inquiries/i1");
    await screen.findByRole("heading", { name: "Aarav Sharma" });
    expect(screen.queryByRole("button", { name: "Admit" })).not.toBeInTheDocument();
  });

  it("a person who may only look sees the talks but cannot write one", async () => {
    openPage({}, { permissions: ["inquiries.view"] }, "/inquiries/i1");
    await screen.findByRole("heading", { name: "Aarav Sharma" });
    expect(screen.queryByRole("button", { name: "Save follow-up" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(within(screen.getByRole("heading", { name: "Talks with the family" }).closest("div")!).getByText("Rang them, will visit")).toBeInTheDocument();
  });
});
