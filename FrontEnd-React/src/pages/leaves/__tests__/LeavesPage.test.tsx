import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { AuthUser, Leave, StaffLeave, UserRole } from "../../../types";
import { addDays } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import LeavesPage from "../LeavesPage";

/**
 * Leave (`/leaves`, 2026-12-30): the students', the teachers' and the staff's leave on one page. New requests first; the ones nobody answered in time
 * under Pending; Approve and Decline both take a reason that may stay empty.
 */
const TODAY = todayInIndia();

const FEVER: Leave = {
  id: "l1",
  student: { id: "s1", name: "Asha Verma", admissionNumber: "ADM-2026-0001" },
  label: "Class 5 - A",
  fromDate: addDays(TODAY, 1),
  toDate: addDays(TODAY, 2),
  days: 2,
  reason: "Fever",
  appliedBy: "Ravi Verma (Father)",
  status: "pending",
  note: null,
  decidedBy: null,
  decidedAt: null,
  createdAt: "2026-11-04T08:00:00.000Z",
};
const OLD: Leave = { ...FEVER, id: "l2", reason: "Wedding", status: "approved", decidedBy: { name: "Meena Singh", role: "teacher" }, decidedAt: "2026-11-01T08:00:00.000Z" };
/** Nobody answered it and its days are over. */
const MISSED: Leave = { ...FEVER, id: "l3", reason: "Trip", fromDate: addDays(TODAY, -3), toDate: addDays(TODAY, -2) };

const staffLeave = (id: string, over: Partial<StaffLeave> = {}): StaffLeave => ({
  id,
  kind: "teacher",
  personId: "t1",
  name: "Meena Singh",
  roleLabel: "Teacher",
  fromDate: addDays(TODAY, 1),
  toDate: addDays(TODAY, 2),
  days: 2,
  reason: "Sister's wedding",
  status: "pending",
  note: null,
  decidedBy: null,
  decidedAt: null,
  createdAt: "2026-11-09T10:00:00.000Z",
  canCancel: false,
  ...over,
});
/** Meena (a teacher) and Asha (the receptionist) are waiting, Dev's was approved. */
const PEOPLE: StaffLeave[] = [
  staffLeave("p1"),
  staffLeave("p2", { kind: "staff", personId: "s1", name: "Asha Rao", roleLabel: "Receptionist", days: 1, toDate: addDays(TODAY, 1), reason: "Family function" }),
  staffLeave("p3", { personId: "t2", name: "Dev Patel", status: "approved", decidedBy: { name: "Asha Verma", role: "school_admin" }, reason: "Fever" }),
];

const ofList = <T extends { status: string; toDate: string }>(items: T[], list: string | null) =>
  items.filter((l) => list === "all" || (l.status === "pending" && (list === "late" ? l.toDate < TODAY : l.toDate >= TODAY)));

function openPage({ role = "teacher", permissions, extra = {}, entry = "/leaves", more }: { role?: UserRole; permissions?: string[]; extra?: Record<string, Handler>; entry?: string; more?: Partial<AuthUser> } = {}) {
  signInAs(role, permissions, more);
  const all = role === "school_admin";
  const calls = fakeApi({
    "GET /attendance/leaves/waiting": () => ({ students: { new: 1, late: 1 }, teachers: all ? { new: 1, late: 0 } : null, staff: all ? { new: 1, late: 0 } : null }),
    "GET /classroom/leaves": (_body, query) => ({ items: ofList([FEVER, OLD, MISSED], query.get("status")) }),
    "POST /classroom/leaves/l1/decide": (body) => ({ ...FEVER, ...(body as object), decidedBy: { name: "Meena Singh", role: "teacher" } }),
    "GET /attendance/leaves": (_body, query) => ({ items: ofList(PEOPLE, query.get("status")).filter((l) => l.kind === query.get("who")), waiting: 2 }),
    "POST /attendance/leaves/p1/decide": (body) => ({ ...PEOPLE[0], ...(body as object), decidedBy: { name: "Asha Verma", role: "school_admin" } }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/leaves", element: <LeavesPage /> }], { initialEntries: [entry] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const cardOf = (name: string) => screen.findByRole("article", { name });

describe("the students' leave, for a class teacher", () => {
  it("shows the new ones first: the child, the class, the days, the reason and who sent it; no tab of the teachers or the staff", async () => {
    const { calls } = openPage();
    expect(await screen.findByRole("heading", { name: "Student leave", level: 1 })).toBeInTheDocument();
    const card = await cardOf("Asha Verma");
    expect(card).toHaveTextContent("Class 5 - A");
    expect(card).toHaveTextContent("2 days");
    expect(card).toHaveTextContent("Fever");
    expect(card).toHaveTextContent("Ravi Verma (Father)");
    expect(within(card).getByText("New")).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/classroom/leaves")?.query).toBe("?status=new");
    expect(screen.queryByRole("tab", { name: /Teachers/ })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("tab", { name: /^New/ })).toHaveTextContent("1"));
  });

  it("Approve asks for a reason that may stay empty, answers it, and a window says so", async () => {
    const { calls, user } = openPage();
    await user.click(within(await cardOf("Asha Verma")).getByRole("button", { name: "Approve" }));
    const ask = await screen.findByRole("dialog", { name: "Approve the leave of Asha Verma?" });
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/classroom/leaves/l1/decide", body: { status: "approved", note: null } });
    expect(await screen.findByRole("dialog", { name: "Leave approved" })).toHaveTextContent("Asha Verma");
    // The number on the menu and the tabs is asked again.
    await waitFor(() => expect(calls.filter((c) => c.path === "/attendance/leaves/waiting")).toHaveLength(2));
  });

  it("Decline sends the reason typed, and a window says so", async () => {
    const { calls, user } = openPage();
    await user.click(within(await cardOf("Asha Verma")).getByRole("button", { name: "Decline" }));
    const ask = await screen.findByRole("dialog", { name: "Decline the leave of Asha Verma?" });
    await user.type(within(ask).getByLabelText(/^Your reason/), "Exams that day");
    await user.click(within(ask).getByRole("button", { name: "Decline" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toEqual({ status: "declined", note: "Exams that day" });
    expect(await screen.findByRole("dialog", { name: "Leave declined" })).toBeInTheDocument();
  });

  it("one nobody answered in time is under Pending, and can still be answered", async () => {
    const { user } = openPage();
    await cardOf("Asha Verma");
    await user.click(screen.getByRole("tab", { name: /^Pending/ }));
    const late = (await screen.findByText("Trip")).closest("article")!;
    expect(within(late).getByText("Pending")).toBeInTheDocument();
    expect(within(late).getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(within(late).getByRole("button", { name: "Decline" })).toBeInTheDocument();
  });

  it("All shows the answered ones too, with who answered", async () => {
    const { user } = openPage();
    await cardOf("Asha Verma");
    await user.click(screen.getByRole("tab", { name: "All" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(3));
    expect(screen.getByText("Wedding").closest("article")).toHaveTextContent("Approved by Meena Singh");
  });

  it("says so when no leave waits", async () => {
    openPage({ extra: { "GET /classroom/leaves": () => ({ items: [] }) } });
    expect(await screen.findByText("No new request")).toBeInTheDocument();
  });
});

describe("the teachers' and the staff's leave, for the people who run the school", () => {
  it("is called Leave: a tab for the students, the teachers and the staff, each with its new requests counted", async () => {
    openPage({ role: "school_admin" });
    expect(await screen.findByRole("heading", { name: "Leave", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Students/, selected: true })).toBeInTheDocument();
    for (const name of [/^Students/, /^Teachers/, /^Staff/]) await waitFor(() => expect(screen.getByRole("tab", { name })).toHaveTextContent("1"));
  });

  it("the Teachers tab shows each application: who, the days, the reason and where it stands; the Staff tab the staff's", async () => {
    const { calls, user, router } = openPage({ role: "school_admin" });
    await user.click(await screen.findByRole("tab", { name: /^Teachers/ }));
    const meena = await cardOf("Meena Singh");
    expect(within(meena).getByText("Teacher")).toBeInTheDocument();
    expect(within(meena).getByText(/2 days/)).toBeInTheDocument();
    expect(within(meena).getByText("Sister's wedding")).toBeInTheDocument();
    expect(within(meena).getByText("New")).toBeInTheDocument();
    // Only the new ones to begin with.
    expect(screen.queryByRole("article", { name: "Dev Patel" })).not.toBeInTheDocument();
    expect(calls.find((c) => c.path === "/attendance/leaves")?.query).toBe("?status=new&who=teacher");
    expect(router.state.location.search).toBe("?tab=teachers");

    await user.click(screen.getByRole("tab", { name: /^Staff/ }));
    const asha = await cardOf("Asha Rao");
    expect(within(asha).getByText("Receptionist")).toBeInTheDocument();
    expect(within(asha).getByText("Family function")).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Meena Singh" })).not.toBeInTheDocument();
  });

  it("the address ?tab=staff (the bell's link) opens that tab", async () => {
    openPage({ role: "school_admin", entry: "/leaves?tab=staff" });
    expect(await cardOf("Asha Rao")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Staff/, selected: true })).toBeInTheDocument();
  });

  it("All shows the answered too, with who answered; an approved leave of a teacher to come offers Arrange periods on its first day", async () => {
    const { user } = openPage({ role: "school_admin", entry: "/leaves?tab=teachers" });
    await cardOf("Meena Singh");
    await user.click(screen.getByRole("tab", { name: "All" }));
    const dev = await cardOf("Dev Patel");
    expect(within(dev).getByText("Approved")).toBeInTheDocument();
    expect(within(dev).getByText("Approved by Asha Verma")).toBeInTheDocument();
    expect(within(dev).getByRole("link", { name: "Arrange periods" })).toHaveAttribute("href", `/school/arrangements?date=${addDays(TODAY, 1)}`);
    // A waiting leave has Approve and Decline, not that link.
    expect(within(await cardOf("Meena Singh")).queryByRole("link", { name: "Arrange periods" })).not.toBeInTheDocument();
  });

  it("Approve and Decline send the reason, which the person is shown", async () => {
    const { calls, user } = openPage({ role: "school_admin", entry: "/leaves?tab=teachers" });
    await user.click(within(await cardOf("Meena Singh")).getByRole("button", { name: "Approve" }));
    const ask = await screen.findByRole("dialog", { name: "Approve the leave of Meena Singh?" });
    await user.type(within(ask).getByLabelText(/^Your reason/), "Enjoy the wedding");
    await user.click(within(ask).getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("dialog", { name: "Leave approved" })).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ path: "/attendance/leaves/p1/decide", body: { status: "approved", note: "Enjoy the wedding" } });
    await user.click(screen.getByRole("button", { name: "OK" }));

    await user.click(within(await cardOf("Meena Singh")).getByRole("button", { name: "Decline" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Decline the leave of Meena Singh?" })).getByRole("button", { name: "Decline" }));
    expect(await screen.findByRole("dialog", { name: "Leave declined" })).toBeInTheDocument();
    expect(writes(calls)[1].body).toEqual({ status: "declined", note: null });
  });

  it("the window stays, with why, when the answer was refused", async () => {
    const refuse = () => new Response(JSON.stringify({ success: false, message: "This leave is already approved.", code: "LEAVE_ANSWERED" }), { status: 409, headers: { "Content-Type": "application/json" } });
    const { user } = openPage({ role: "school_admin", entry: "/leaves?tab=teachers", extra: { "POST /attendance/leaves/p1/decide": refuse } });
    await user.click(within(await cardOf("Meena Singh")).getByRole("button", { name: "Approve" }));
    const ask = await screen.findByRole("dialog", { name: "Approve the leave of Meena Singh?" });
    await user.click(within(ask).getByRole("button", { name: "Approve" }));
    expect(await within(ask).findByRole("alert")).toHaveTextContent("This leave is already approved.");
  });
});
