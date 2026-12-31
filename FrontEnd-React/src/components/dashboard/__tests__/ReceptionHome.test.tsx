import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { authChecked, sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call } from "../../../test/fakeApi";
import type { AuthUser, ReceptionDashboard } from "../../../types";
import DashboardPage from "../../../pages/dashboard/Dashboard";

/**
 * The receptionist's home (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher staff sab ka dikhe, aur reception ki jo
 * important cheezein hain wo dikhao"): today in one request; who came, the absent children's parents, the calls to make, the fees of today.
 */

const DESK = ["students.view", "inquiries.view", "attendance.view", "attendance.teachers", "attendance.staff", "fees.view", "fees.collect", "calendar.view"];
const receptionist = (permissions = DESK): AuthUser =>
  ({ id: "u1", name: "Pooja Sharma", email: "p@school.example", username: null, role: "receptionist", roleLabel: null, tenantId: "t1", emailVerifiedAt: null, permissions }) as AuthUser;
const tenant = { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true } as never;

const DAY: ReceptionDashboard = {
  date: "2026-12-07",
  day: { working: true, holiday: null, start: "08:00", end: "14:00" },
  students: {
    total: 120,
    classes: 6,
    taken: 5,
    counts: { present: 96, late: 2, half_day: 0, absent: 3, leave: 1 },
    notTaken: ["Class 3"],
    absent: [
      { id: "k1", name: "Kabir Rao", admissionNumber: "A-12", className: "Class 5A", reason: "Fever", parent: { name: "Sita Rao", relation: "Mother", mobile: "9876543210" } },
      { id: "k2", name: "Asha Verma", admissionNumber: "A-13", className: "Class 2", reason: null, parent: null },
    ],
  },
  teachers: {
    total: 4,
    counts: { present: 1, late: 1, half_day: 0, absent: 1, leave: 0, not_in: 1 },
    people: [
      { id: "t1", name: "Meena Singh", post: "TGT", status: "present", time: "07:52", lateBy: null },
      { id: "t2", name: "Dev Patel", post: null, status: "late", time: "08:20", lateBy: 20 },
      { id: "t3", name: "Kiran Rao", post: null, status: "absent", time: null, lateBy: null },
      { id: "t4", name: "Alok Soni", post: null, status: "not_in", time: null, lateBy: null },
    ],
  },
  staff: { total: 1, counts: { present: 1, late: 0, half_day: 0, absent: 0, leave: 0, not_in: 0 }, people: [{ id: "s1", name: "Ramesh Kumar", post: "Peon", status: "present", time: "07:40", lateBy: null }] },
  inquiries: {
    today: 2,
    followUpsDue: 2,
    followUps: [
      { id: "q1", number: "INQ-0001", parentName: "Ravi Gupta", childName: "Anaya Gupta", className: "Class 1", mobile: "9123456780", nextFollowUp: "2026-12-04" },
      { id: "q2", number: "INQ-0002", parentName: "Neha Jain", childName: "Vihaan Jain", className: null, mobile: "9123456781", nextFollowUp: "2026-12-07" },
    ],
  },
  fees: { collected: 12500, receipts: 3 },
  upcoming: [],
};

function openPage(data: Partial<ReceptionDashboard> = {}, permissions = DESK) {
  store.dispatch(sessionStarted({ user: receptionist(permissions), tenant }));
  store.dispatch(authChecked());
  const calls = fakeApi({ "GET /dashboard/reception": () => ({ ...DAY, ...data }) });
  const router = createMemoryRouter([{ path: "/dashboard", element: <DashboardPage /> }], { initialEntries: ["/dashboard"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return calls;
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

const paths = (calls: Call[]) => calls.map((c) => `${c.method} ${c.path}`).sort();
const figure = (label: string) => screen.findByRole("group", { name: label });

describe("the front desk's home", () => {
  it("opens another day with the arrow, and then says Fees taken, not today (2026-12-12)", async () => {
    const calls = openPage();
    await figure("Fees today");
    const asked = () => calls.filter((c) => c.path.endsWith("/dashboard/reception"));
    const before = asked().length;
    fireEvent.click(screen.getByRole("button", { name: "Previous day" }));
    expect(await figure("Fees taken")).toBeInTheDocument();
    expect(asked()).toHaveLength(before + 1);
    expect(screen.getByRole("button", { name: "Next day" })).toBeEnabled();
  });

  it("asks for today in one request (and her own attendance and leave), and shows who came: children, teachers, staff, the fees and the inquiries", async () => {
    const calls = openPage();
    expect(await figure("Students present")).toHaveTextContent("98 / 102");
    expect(await figure("Students present")).toHaveTextContent("3 absent · 1 not marked");
    expect(await figure("Teachers in")).toHaveTextContent("2 / 4");
    expect(await figure("Teachers in")).toHaveTextContent("1 not in yet · 1 away");
    expect(await figure("Staff in")).toHaveTextContent("1 / 1");
    expect(await figure("Staff in")).toHaveTextContent("Everyone is in");
    expect(await figure("Fees today")).toHaveTextContent("3 receipts");
    expect(await figure("New inquiries")).toHaveTextContent("2 calls due");
    expect(screen.getByText(/School 8:00 AM – 2:00 PM/)).toBeInTheDocument();
    await waitFor(() => expect(paths(calls)).toEqual(["GET /attendance/leaves/mine", "GET /attendance/staff/me", "GET /dashboard/reception"]));
    // Not the staff home, not the school's dashboard.
    expect(screen.queryByRole("region", { name: "About you" })).not.toBeInTheDocument();
    expect(paths(calls)).not.toContain("GET /dashboard/school");
  });

  it("lists the absent children with the parent to call, and the classes not marked yet", async () => {
    openPage();
    const card = await screen.findByRole("region", { name: "Absent children" });
    expect(card).toHaveTextContent("Not marked yet: Class 3");
    const kabir = within(card).getByRole("listitem", { name: "Kabir Rao" });
    expect(kabir).toHaveTextContent("Class 5A · Fever");
    expect(kabir).toHaveTextContent("Sita Rao (Mother)");
    expect(within(kabir).getByRole("link", { name: /98765 43210/ })).toHaveAttribute("href", "tel:9876543210");
    expect(within(card).getByRole("listitem", { name: "Asha Verma" })).toHaveTextContent("No number");
  });

  it("lists the teachers missing first, with the time they came; a filter and the staff tab change the list", async () => {
    const user = userEvent.setup();
    openPage();
    const card = await screen.findByRole("region", { name: "Teachers & staff today" });
    expect(within(card).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Alok Soni: Not in yet", "Kiran Rao: Absent", "Dev Patel: Late", "Meena Singh: In"]);
    expect(within(card).getByRole("listitem", { name: "Dev Patel: Late" })).toHaveTextContent("8:20 AM · 20 min late");
    await user.click(within(card).getByRole("button", { name: "Absent 1" }));
    expect(within(card).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Kiran Rao: Absent"]);
    await user.click(within(card).getByRole("tab", { name: "Staff 1/1" }));
    expect(within(card).getAllByRole("listitem").map((li) => li.getAttribute("aria-label"))).toEqual(["Ramesh Kumar: In"]);
  });

  it("lists the calls to make, a missed day first and marked missed, each leading to its inquiry", async () => {
    openPage();
    const card = await screen.findByRole("region", { name: "Calls to make" });
    const [missed, today] = within(card).getAllByRole("listitem");
    expect(missed).toHaveTextContent("Missed · 4 Dec");
    expect(within(missed).getByRole("link", { name: /Anaya Gupta/ })).toHaveAttribute("href", "/inquiries/q1");
    expect(today).toHaveTextContent("Today");
    expect(within(today).getByRole("link", { name: /91234 56781/ })).toHaveAttribute("href", "tel:9123456781");
  });

  it("shows only what she may open: the parts the server left out are not there", async () => {
    openPage({ teachers: null, staff: null, fees: null }, ["attendance.view", "inquiries.view"]);
    expect(await figure("Students present")).toBeInTheDocument();
    for (const label of ["Teachers in", "Staff in", "Fees today"]) expect(screen.queryByRole("group", { name: label }), label).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Teachers & staff today" })).not.toBeInTheDocument();
  });

  it("says when nobody has marked yet, and a holiday", async () => {
    openPage({ day: { working: false, holiday: "Diwali", start: null, end: null }, students: { ...DAY.students!, taken: 0, counts: { present: 0, late: 0, half_day: 0, absent: 0, leave: 0 }, notTaken: [], absent: [] } });
    expect(await screen.findByText(/Holiday: Diwali/)).toBeInTheDocument();
    expect(await figure("Students present")).toHaveTextContent("No school today");
    expect(screen.getByRole("region", { name: "Absent children" })).toHaveTextContent("No class has marked attendance yet");
  });
});
