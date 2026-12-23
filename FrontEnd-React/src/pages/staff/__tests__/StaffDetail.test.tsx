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
import type { PersonYearSummary, StaffMember, UserRole } from "../../../types";
import StaffDetailPage from "../StaffDetail";

const ASHA: StaffMember = {
  id: "asha",
  name: "Asha Rao",
  role: "receptionist",
  roleLabel: "Receptionist",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: "asha@school.example",
  mobile: "9876543210",
  gender: "Female",
  dateOfBirth: null,
  address: { line1: "5 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  designation: "Front desk",
  employeeCode: "S-1",
  joiningDate: null,
  status: "active",
  login: { username: null, email: "asha@school.example", isActive: true, pending: false },
};

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /staff/members/asha": () => ASHA,
    "GET /staff/members/asha/documents": () => ({ documents: [{ key: "panCard", label: "PAN card", file: null }] }),
    "PATCH /staff/members/asha": (body) => ({ ...ASHA, ...(body as object) }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/:id", element: <StaffDetailPage /> },
      { path: "/staff/:id/edit", element: <p>Change staff page</p> },
      { path: "/staff", element: <p>All staff</p> },
    ],
    { initialEntries: ["/staff/asha"] }
  );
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
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const card = (name: string) => screen.getByRole("region", { name });

describe("One staff member", () => {
  it("shows their details in cards, their documents, and Change opens the form", async () => {
    const { router, user } = openPage();
    expect(await screen.findByRole("heading", { name: "Asha Rao", level: 1 })).toBeInTheDocument();
    expect(card("Personal")).toHaveTextContent("Female");
    expect(card("Personal")).toHaveTextContent("5 MG Road, Bhopal, Madhya Pradesh, 462001");
    expect(card("Job")).toHaveTextContent("Receptionist");
    expect(card("Job")).toHaveTextContent("Front desk");
    expect(card("Job")).toHaveTextContent("S-1");
    expect(card("Login")).toHaveTextContent("asha@school.example");
    expect(within(card("Login")).getByRole("button", { name: "Send password link" })).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Upload PAN card" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Change" }));
    expect(router.state.location.pathname).toBe("/staff/asha/edit");
  });

  it("makes the person inactive from here, after asking", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Make Asha Rao inactive" }));
    const dialog = await screen.findByRole("dialog", { name: "Make Asha Rao inactive?" });
    await user.click(within(dialog).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(writes(calls)).toEqual([expect.objectContaining({ method: "PATCH", path: "/staff/members/asha", body: { isActive: false } })]));
  });

  it("a person who may only see the staff gets no Change, no login or inactive buttons and no upload", async () => {
    openPage({}, { role: "receptionist", permissions: ["staff.view"] });
    expect(await screen.findByRole("heading", { name: "Asha Rao", level: 1 })).toBeInTheDocument();
    await screen.findByRole("list", { name: "Documents" });
    expect(screen.queryByRole("link", { name: "Change" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /inactive|Send password link|Reset login|Upload/ })).not.toBeInTheDocument();
  });

  it("says why when the person could not be read, with the way back", async () => {
    openPage({ "GET /staff/members/asha": () => new Response(JSON.stringify({ success: false, message: "Staff member not found" }), { status: 404, headers: { "Content-Type": "application/json" } }) });
    expect(await screen.findByText("Staff member not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All staff" })).toHaveAttribute("href", "/staff");
  });
});

describe("One staff member: login and documents", () => {
  const PRIYA: StaffMember = { ...ASHA, login: { username: null, email: "asha@school.example", isActive: true, pending: true } };
  const NONE: StaffMember = { ...ASHA, email: null, login: null };
  const invite = (email: string) => ({ email, inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true });

  it("Give login access to a person with no email asks for it and sends it in one request", async () => {
    const { calls, user } = openPage({ "GET /staff/members/asha": () => NONE, "POST /staff/members/asha/login": (body) => ({ ...PRIYA, invite: invite((body as { email: string }).email) }) });
    await user.click(await screen.findByRole("button", { name: "Give login access" }));
    const dialog = await screen.findByRole("dialog", { name: "Give login access to Asha Rao" });
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/^Email/), "Asha@School.Example");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByRole("region", { name: "Login invitation" })).toHaveTextContent("Invitation sent to asha@school.example");
    expect(writes(calls)).toEqual([expect.objectContaining({ method: "POST", path: "/staff/members/asha/login", body: { email: "asha@school.example" } })]);
  });

  it("Resend invitation for a login not opened yet, with no Reset login", async () => {
    openPage({ "GET /staff/members/asha": () => PRIYA });
    expect(await screen.findByRole("button", { name: "Resend invitation" })).toBeInTheDocument();
    expect(card("Login")).toHaveTextContent("Pending");
    expect(screen.queryByRole("button", { name: /Reset login/ })).not.toBeInTheDocument();
  });

  it("Reset login (the school admin, or whoever was given the box) asks for the new email", async () => {
    const { calls, user } = openPage({ "POST /staff/members/asha/login/reset": () => ({ ...ASHA, invite: invite("asha.new@school.example") }) });
    await user.click(await screen.findByRole("button", { name: "Reset login" }));
    const dialog = await screen.findByRole("dialog", { name: "Reset Asha Rao's login" });
    await user.type(within(dialog).getByLabelText(/^New email/), "asha.new@school.example");
    await user.click(within(dialog).getByRole("button", { name: "Reset login" }));
    await waitFor(() => expect(writes(calls)).toEqual([expect.objectContaining({ path: "/staff/members/asha/login/reset", body: { email: "asha.new@school.example" } })]));
  });

  it("a person allowed to change staff does not get Reset login without its box", async () => {
    openPage({}, { role: "receptionist", permissions: ["staff.view", "staff.edit"] });
    expect(await screen.findByRole("button", { name: "Send password link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset login/ })).not.toBeInTheDocument();
  });

  it("an inactive person has no login buttons and can be made active", async () => {
    openPage({ "GET /staff/members/asha": () => ({ ...ASHA, status: "inactive" }) });
    expect(await screen.findByRole("button", { name: "Make Asha Rao active" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send password link|Reset login/ })).not.toBeInTheDocument();
  });
});

describe("A staff member's attendance for the session (2026-12-23)", () => {
  const SUMMARY: PersonYearSummary = {
    person: { id: "asha", name: "Asha Rao" },
    year: "2026-2027",
    from: "2026-04-01",
    to: "2027-03-31",
    today: "2026-12-23",
    workingDays: { total: 298, sofar: 219 },
    present: 200,
    absent: 9,
    leave: 6,
    notCounted: 4,
    beforeJoining: 0,
    noLogin: 4,
    off: 0,
    percent: 96,
    paidLeave: null,
    months: [
      { month: "2026-11", total: 24, gone: 24, present: 21, absent: 1, leave: 2, notCounted: 0, percent: 95 },
      { month: "2026-12", total: 20, gone: 17, present: 13, absent: 0, leave: 0, notCounted: 4, percent: 100 },
    ],
  };

  it("an Attendance button opens the session: working days, days gone, present, absent, leave, the percentage and each month", async () => {
    const { calls, user } = openPage({ "GET /attendance/staff/asha/summary": () => SUMMARY });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    expect(calls.filter((c) => c.path === "/attendance/staff/asha/summary")).toHaveLength(1);
    const dialog = await screen.findByRole("dialog", { name: "Attendance" });
    const figures = await within(dialog).findByRole("group", { name: "Attendance of the session" });
    expect(within(figures).getByText("Working days").nextElementSibling).toHaveTextContent("298");
    expect(within(figures).getByText("Days gone").nextElementSibling).toHaveTextContent("219");
    expect(within(figures).getByText("Present").nextElementSibling).toHaveTextContent("200");
    expect(within(figures).getByText("Absent").nextElementSibling).toHaveTextContent("9");
    expect(within(figures).getByText("Leave").nextElementSibling).toHaveTextContent("6");
    expect(within(figures).getByText("Attendance").nextElementSibling).toHaveTextContent("96%");
    expect(within(dialog).getByText("Not counted: 4 days with no login to mark with.")).toBeInTheDocument();
    const rows = within(within(dialog).getByRole("table", { name: "Month by month" })).getAllByRole("row");
    expect(rows[2]).toHaveTextContent("December 2026");
    await user.click(within(dialog).getByRole("tab", { name: "Monthly" }));
    const month = within(dialog).getByRole("group", { name: "Attendance of the month" });
    expect(within(month).getByText("Working days").nextElementSibling).toHaveTextContent("20");
    expect(within(month).getByText("Days gone").nextElementSibling).toHaveTextContent("17");
    expect(within(dialog).getByText("4 days are not counted for Asha Rao.")).toBeInTheDocument();
  });

  it("only who may see a staff members' attendance gets the button", async () => {
    openPage({}, { role: "receptionist", permissions: ["staff.view", "staff.edit"] });
    expect(await screen.findByRole("heading", { name: "Asha Rao", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
  });
});
