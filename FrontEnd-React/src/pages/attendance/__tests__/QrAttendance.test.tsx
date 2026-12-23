import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { NAV_ITEMS, navVisible } from "../../../components/layout/nav-config";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { SheetDay, TeacherRecord, TeacherSheet } from "../../../types";
import { todayInIndia } from "../../../utils/students";
import QrAttendancePage from "../QrAttendance";
import TeacherAttendancePage from "../TeacherAttendance";

/**
 * QR attendance (2026-12-05, asked for: "admin side attendance me Staff ke niche QR attendance jaisa tab, click karke QR generate karu aur print
 * karwa lu; present time date ke saath, jaate time logout bhi"). The scanning is the mobile app's; the website makes, shows and prints the code
 * and shows the times.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

function open(element: React.ReactElement, handlers: Record<string, Handler>) {
  signInAs("school_admin");
  const calls = fakeApi(handlers);
  const router = createMemoryRouter([{ path: "/page", element }], { initialEntries: ["/page"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

const NONE = { schoolName: "Sunrise Public School", branchName: null, code: null, createdAt: null, newCodeAskedAt: null as string | null, method: "button" as "button" | "qr", scanOut: true };
const MADE = { ...NONE, code: "educentrex-attendance:abc", createdAt: "2026-12-05T04:00:00.000Z" };
const posts = (calls: { method: string; path: string }[]) => calls.filter((c) => c.method === "POST").map((c) => c.path);

describe("Attendance > QR code", () => {
  it("is a row under Attendance, after Staff, for the school admin and the principal", () => {
    const rows = NAV_ITEMS.filter((i) => i.submenu === "Attendance");
    expect(rows.map((i) => i.label)).toEqual(["Student", "Teacher", "Staff", "QR code", "Paid leave"]);
    expect(rows[3]).toMatchObject({ href: "/attendance/qr", title: "QR attendance", roles: ["school_admin", "principal"] });
  });

  it("shows also to a staff member whose role the school ticked QR code for, and to nobody else of the staff", () => {
    const row = NAV_ITEMS.find((i) => i.href === "/attendance/qr")!;
    signInAs("receptionist", ["attendance.qr"]);
    expect(navVisible(row, store.getState().auth.user!)).toBe(true);
    signInAs("receptionist", ["attendance.staff"]);
    expect(navVisible(row, store.getState().auth.user!)).toBe(false);
  });

  it("makes the school's QR when there is none, and then shows it with a Print button", async () => {
    let qr: typeof NONE | typeof MADE = NONE;
    const { calls, user } = open(<QrAttendancePage />, { "GET /attendance/qr": () => qr, "POST /attendance/qr": () => (qr = MADE) });
    await user.click(await screen.findByRole("button", { name: "Make QR code" }));
    expect(await screen.findByRole("img", { name: "Attendance QR code of Sunrise Public School" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
    expect(posts(calls)).toEqual(["/attendance/qr"]);
  });

  it("prints a sheet with the school's name and the code, and names the branch of a school that has branches", async () => {
    const print = vi.fn();
    window.print = print as unknown as typeof window.print;
    const { user } = open(<QrAttendancePage />, { "GET /attendance/qr": () => ({ ...MADE, branchName: "Vijay Nagar" }) });
    await user.click(await screen.findByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    const sheet = document.querySelector(".print-root") as HTMLElement;
    for (const text of ["Sunrise Public School", "Vijay Nagar", "Scan to mark your attendance"]) expect(sheet).toHaveTextContent(text);
    expect(sheet.querySelector("svg")).not.toBeNull();
  });

  // 2026-12-20, asked for: "regenerate tab karna hai jab superadmin usko approve kare, tab tak old QR hi dikhna chahiye".
  it("only asks for a new one, and keeps showing the old one until the super admin approves", async () => {
    let qr = MADE;
    const { calls, user } = open(<QrAttendancePage />, {
      "GET /attendance/qr": () => qr,
      "POST /attendance/qr": () => (qr = { ...MADE, newCodeAskedAt: "2026-12-20T05:00:00.000Z" }),
    });
    await user.click(await screen.findByRole("button", { name: "New QR code" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("EduCentrex has to approve a new QR code");
    expect(posts(calls)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Send request" }));
    expect(await screen.findByText(/It is waiting for approval/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "New QR code" })).not.toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Attendance QR code of Sunrise Public School" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Print" })).toBeInTheDocument();
    expect(posts(calls)).toEqual(["/attendance/qr"]);
  });
});

describe("the time a person left", () => {
  const today = todayInIndia();
  const days: SheetDay[] = [{ date: today, weekday: 2, working: true, holiday: null, start: "08:30", end: "14:20" }];
  const record: TeacherRecord = {
    date: today,
    status: "present",
    checkedInTime: "08:10",
    checkedOutTime: "14:25",
    lateByMinutes: 0,
    note: null,
    source: "self",
    log: [
      { time: "08:10", at: `${today}T02:40:00.000Z`, action: "checked_in", by: { name: "Meena Singh", role: "teacher" }, note: null },
      { time: "14:25", at: `${today}T08:55:00.000Z`, action: "checked_out", by: { name: "Meena Singh", role: "teacher" }, note: null },
    ],
  };
  const sheet = {
    from: today,
    to: today,
    days,
    teachers: [{ id: "t1", name: "Meena Singh", employeeCode: null, designation: null, records: [record], tally: { present: 1, late: 0, absent: 0, leave: 0, days: 1, percent: 100 } }],
    summary: { teachers: 1, present: 1, late: 0, absent: 0, leave: 0 },
  } as unknown as TeacherSheet;

  it("is on the sheet beside the time they came, and in the day's log", async () => {
    const { user } = open(<TeacherAttendancePage />, { "GET /attendance/teachers": () => sheet, "GET /academics/structure": () => ({ departments: [] }) });
    expect(await screen.findByRole("columnheader", { name: "Left at" })).toBeInTheDocument();
    const row = screen.getByRole("row", { name: /Meena Singh/ });
    expect(row).toHaveTextContent("8:10 AM");
    expect(row).toHaveTextContent("2:25 PM");
    await user.click(within(row).getByRole("button", { name: "Meena Singh" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent("Left at 2:25 PM by Meena Singh");
  });
});

// 2026-12-08, asked for: "admin ke end QR aur button ka setting chahiye, QR scan se attendance rahe ya button se; QR mein jaate time scan chahiye kya, ye uske upar hai".
describe("how teachers and staff mark attendance", () => {
  it("shows the school's way, and Save sends the new one only when it changed", async () => {
    let qr = MADE;
    const { calls, user } = open(<QrAttendancePage />, {
      "GET /attendance/qr": () => qr,
      "PUT /attendance/qr/settings": (body) => (qr = { ...qr, ...(body as object) }),
    });
    const ways = await screen.findByRole("radiogroup", { name: "How teachers and staff mark attendance" });
    expect(within(ways).getByRole("radio", { name: /I am present button/ })).toHaveAttribute("aria-checked", "true");
    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeDisabled();
    expect(screen.queryByRole("checkbox", { name: /Scan again when leaving/ })).not.toBeInTheDocument();

    await user.click(within(ways).getByRole("radio", { name: /Scan the QR code/ }));
    const leaving = screen.getByRole("checkbox", { name: /Scan again when leaving/ });
    expect(leaving).toBeChecked();
    await user.click(leaving);
    await user.click(save);
    await waitFor(() => expect(calls.filter((c) => c.method === "PUT")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/attendance/qr/settings", body: { method: "qr", scanOut: false } });
    await waitFor(() => expect(within(ways).getByRole("radio", { name: /Scan the QR code/ })).toHaveAttribute("aria-checked", "true"));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });
});
