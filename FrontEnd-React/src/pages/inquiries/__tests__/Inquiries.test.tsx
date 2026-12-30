import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter, useLocation } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { AARAV, COUNTS, KAVITA, detail, list, people } from "../../../test/inquiries";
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
  const calls = fakeApi({ "GET /inquiries": () => list(), "GET /academics/structure": () => STRUCTURE, "GET /inquiries/i1": () => detail(), "POST /inquiries/family": () => ({ children: [] }), ...extra });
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

/** What was saved: the look-up of a family's number (a POST that changes nothing, 2026-12-30) is not one. */
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET" && c.path !== "/inquiries/family");
const refused = (status: number, message: string, code: string, details: object[] = []) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("the school admin", () => {
  // 2026-12-26 (the owner): the admin side writes inquiries too, like the desk.
  it("sees the inquiries and their talks, with New inquiry, Edit, the follow-up form and Admit", async () => {
    openPage({}, { role: "school_admin" });
    expect(await screen.findByText("Aarav Sharma")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /new inquiry/i })).toBeInTheDocument();
    cleanup();
    openPage({}, { role: "principal" }, "/inquiries/i1");
    await screen.findAllByText(/Aarav Sharma/);
    expect(screen.getByRole("button", { name: /^edit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /admit/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save follow-up" })).toBeInTheDocument();
  });
});

describe("the Inquiries list", () => {
  it("is of every day until a day, a week or a month is chosen (2026-12-12)", async () => {
    const { calls } = openPage();
    await screen.findByText("Aarav Sharma");
    expect(screen.getByRole("button", { name: "All days" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.setup().click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(calls.filter((c) => c.path === "/inquiries")).toHaveLength(2));
    expect(screen.getByRole("button", { name: "All days" })).toHaveAttribute("aria-pressed", "false");
  });

  it("has four tabs, Student, Teacher, Staff and Others, each with its number, from one request", async () => {
    const { calls } = openPage();
    const row = (await screen.findByText("Aarav Sharma")).closest("tr")!;
    expect(row).toHaveTextContent("INQ-0002");
    expect(row).toHaveTextContent("Rohit Sharma");
    expect(row).toHaveTextContent("9876500001");
    expect(row).toHaveTextContent("Class 1");
    expect(row).toHaveTextContent("New");
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Student3", "Teacher1", "Staff0", "Others2"]);
    expect(screen.queryByRole("tab", { name: /Ring today|Open|Admitted/ })).toBeNull();
    const asked = calls.filter((c) => c.path === "/inquiries");
    expect(asked).toHaveLength(1);
    // The Student tab shows every family, whatever its status.
    expect(asked[0].query).not.toContain("status=");
  });

  it("an inquiry late for its follow-up is red", async () => {
    openPage({ "GET /inquiries": () => list([{ ...AARAV, overdue: true }]) });
    expect(await screen.findByText("7 Dec 2026")).toHaveClass("text-danger");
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
    openPage({ "GET /inquiries": () => list([], { ...COUNTS, kinds: { student: 0, teacher: 0, staff: 0, other: 0 }, all: 0, open: 0, dueToday: 0 }) });
    expect(await screen.findByText("No inquiry yet")).toBeInTheDocument();
  });
});

describe("teachers, staff and others who came", () => {
  it("the Teacher tab lists who came, what for, their resume and a note, with one request", async () => {
    const { calls, user } = openPage({ "GET /inquiries/people": () => people() });
    await user.click(await screen.findByRole("tab", { name: /Teacher/ }));
    const row = (await screen.findByText("Kavita Rao")).closest("tr")!;
    expect(row).toHaveTextContent("9876500011");
    expect(row).toHaveTextContent("Mathematics");
    expect(row).toHaveTextContent("Can join in April");
    expect(within(row).getByRole("button", { name: "Download the resume of Kavita Rao" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Subject" })).toBeInTheDocument();
    const asked = calls.filter((c) => c.path === "/inquiries/people");
    expect(asked).toHaveLength(1);
    expect(asked[0].query).toContain("kind=teacher");
  });

  it("New inquiry on the Staff tab asks only the name and the mobile number, and sends the work and the note given", async () => {
    const { calls, user } = openPage({
      "GET /inquiries/people": () => people([]),
      "POST /inquiries/people": () => ({ ...KAVITA, id: "p2", kind: "staff", name: "Ramesh Lal", resume: null }),
    }, undefined, "/inquiries?tab=staff");
    await user.click(await screen.findByRole("button", { name: "New inquiry" }));
    const dialog = await screen.findByRole("dialog", { name: "New staff inquiry" });
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    expect(await within(dialog).findByText("Write the name")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(dialog).getByRole("textbox", { name: /Name/ }), "Ramesh Lal");
    await user.type(within(dialog).getByRole("textbox", { name: /Mobile number/ }), "9876500012");
    await user.type(within(dialog).getByRole("textbox", { name: /Work/ }), "Driver");
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/inquiries/people", body: { kind: "staff", name: "Ramesh Lal", mobile: "9876500012", wants: "Driver" } });
    expect(await screen.findByText("Ramesh Lal saved")).toBeInTheDocument();
  });

  it("a resume chosen in the window is sent once the person is saved, with nothing asked (2026-12-29)", async () => {
    const { calls, user } = openPage({
      "GET /inquiries/people": () => people([]),
      "POST /inquiries/people": () => ({ ...KAVITA, id: "p2", resume: null }),
      "PUT /inquiries/people/p2/resume": () => KAVITA,
    }, undefined, "/inquiries?tab=teacher");
    await user.click(await screen.findByRole("button", { name: "New inquiry" }));
    const dialog = await screen.findByRole("dialog", { name: "New teacher inquiry" });
    await user.type(within(dialog).getByRole("textbox", { name: /Name/ }), "Kavita Rao");
    await user.type(within(dialog).getByRole("textbox", { name: /Mobile number/ }), "9876500011");
    await user.upload(within(dialog).getByLabelText("Choose a resume"), new File(["%PDF-1.7"], "kavita cv.pdf", { type: "application/pdf" }));
    expect(within(dialog).getByText("kavita cv.pdf")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls).map((c) => `${c.method} ${c.path}`)).toEqual(["POST /inquiries/people", "PUT /inquiries/people/p2/resume"]));
  });

  it("the school admin reads them, and has New inquiry and Change too (2026-12-26)", async () => {
    openPage({ "GET /inquiries/people": () => people() }, { role: "school_admin" }, "/inquiries?tab=teacher");
    expect(await screen.findByText("Kavita Rao")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New inquiry" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Change Kavita Rao" })).toBeInTheDocument();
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
    // The children go as a list (2026-12-29: one family, up to 5 children).
    expect(writes(calls)[0].body).toMatchObject({ parentName: "Rohit Sharma", mobile: "9876500001", children: [{ name: "Aarav Sharma" }], source: "walk_in" });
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
