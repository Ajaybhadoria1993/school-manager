import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { StudentAttendanceButton } from "../../../components/students/detail/StudentAttendanceButton";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { StudentYearSummary, UserRole } from "../../../types";

/** The Attendance button on a student's page (2026-12-23): the school's working days, the ones gone, the child's present and absent, each month. */
const SUMMARY: StudentYearSummary = {
  student: { id: "s1", name: "Asha Verma" },
  year: "2026-2027",
  from: "2026-04-01",
  to: "2027-03-31",
  today: "2026-11-06",
  joined: null,
  workingDays: { total: 298, sofar: 150 },
  present: 120,
  absent: 20,
  leave: 5,
  notTaken: 10,
  beforeJoining: 0,
  percent: 86,
  months: [
    { month: "2026-10", total: 22, gone: 22, present: 18, absent: 2, leave: 1, notTaken: 1, beforeJoining: 0, percent: 86 },
    { month: "2026-11", total: 24, gone: 4, present: 0, absent: 0, leave: 0, notTaken: 4, beforeJoining: 0, percent: null },
  ],
};

function open(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({ "GET /attendance/students/s1/summary": () => SUMMARY, ...extra });
  render(
    <Provider store={store}>
      <ToastProvider>
        <StudentAttendanceButton studentId="s1" />
      </ToastProvider>
    </Provider>,
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("a student's attendance on their page", () => {
  it("the Attendance button (at the top of the student's page) opens the session: its working days, the days gone, present, absent, percentage and each month", async () => {
    const { calls, user } = open();
    // Nothing is asked until it is opened.
    expect(calls.filter((c) => c.path === "/attendance/students/s1/summary")).toHaveLength(0);
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    const dialog = await screen.findByRole("dialog", { name: "Attendance" });
    const figures = await within(dialog).findByRole("group", { name: "Attendance of the session" });
    expect(within(dialog).getByText(/298 working days/)).toBeInTheDocument();
    expect(within(figures).getByText("Working days").nextElementSibling).toHaveTextContent("298");
    expect(within(figures).getByText("Days gone").nextElementSibling).toHaveTextContent("150");
    expect(within(figures).getByText("Present").nextElementSibling).toHaveTextContent("120");
    expect(within(figures).getByText("Absent").nextElementSibling).toHaveTextContent("20");
    expect(within(figures).getByText("Leave").nextElementSibling).toHaveTextContent("5");
    expect(within(figures).getByText("Attendance").nextElementSibling).toHaveTextContent("86%");
    expect(within(dialog).getByText("Attendance was not taken for 10 days.")).toBeInTheDocument();
    const rows = within(within(dialog).getByRole("table", { name: "Month by month" })).getAllByRole("row");
    expect(within(rows[1]).getByRole("rowheader")).toHaveTextContent("October 2026");
    expect(rows[1]).toHaveTextContent("86%");
    // Leave has its own column.
    expect(within(within(dialog).getByRole("table", { name: "Month by month" })).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Month", "Working days", "Present", "Absent", "Leave", "Attendance"]);
    // A month nothing was marked in has no percentage.
    expect(rows[2]).toHaveTextContent("November 2026");
    expect(rows[2]).toHaveTextContent("-");
  });

  it("Monthly shows one month (the running one first, another can be chosen): its working days, the ones gone, present, absent", async () => {
    const { calls, user } = open();
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    const dialog = await screen.findByRole("dialog", { name: "Attendance" });
    await user.click(await within(dialog).findByRole("tab", { name: "Monthly" }));
    let figures = within(dialog).getByRole("group", { name: "Attendance of the month" });
    expect(within(figures).getByText("Working days").nextElementSibling).toHaveTextContent("24");
    expect(within(figures).getByText("Days gone").nextElementSibling).toHaveTextContent("4");
    expect(within(figures).getByText("Attendance").nextElementSibling).toHaveTextContent("-");
    // The session's own number stays on top, and the month table stays too (the window keeps its size), with the month being read tinted.
    expect(within(dialog).getByText(/298 working days/)).toBeInTheDocument();
    const table = within(dialog).getByRole("table", { name: "Month by month" });
    expect(within(table).getByRole("rowheader", { name: "November 2026" }).closest("tr")).toHaveAttribute("aria-current", "true");
    await user.click(within(dialog).getByRole("button", { name: /Month/ }));
    await user.click(await screen.findByRole("option", { name: "October 2026" }));
    expect(within(table).getByRole("rowheader", { name: "October 2026" }).closest("tr")).toHaveAttribute("aria-current", "true");
    figures = within(dialog).getByRole("group", { name: "Attendance of the month" });
    expect(within(figures).getByText("Present").nextElementSibling).toHaveTextContent("18");
    expect(within(figures).getByText("Absent").nextElementSibling).toHaveTextContent("2");
    expect(within(figures).getByText("Leave").nextElementSibling).toHaveTextContent("1");
    expect(within(figures).getByText("Attendance").nextElementSibling).toHaveTextContent("86%");
    // One question for all of it: switching is not another call.
    expect(calls.filter((c) => c.path === "/attendance/students/s1/summary")).toHaveLength(1);
    await user.click(within(dialog).getByRole("tab", { name: "Yearly" }));
    expect(within(dialog).getByRole("group", { name: "Attendance of the session" })).toBeInTheDocument();
  });

  it("a child who joined late is told that the days before are not counted for them", async () => {
    const { user } = open({ "GET /attendance/students/s1/summary": () => ({ ...SUMMARY, joined: "2026-10-20", beforeJoining: 140, notTaken: 0, months: [{ ...SUMMARY.months[0], beforeJoining: 140 }] }) });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    expect(await screen.findByText("Joined on 20 Oct 2026: 140 days before that are not counted for Asha Verma.")).toBeInTheDocument();
  });

  it("the server's word is shown when it refuses", async () => {
    const { user } = open({ "GET /attendance/students/s1/summary": () => new Response(JSON.stringify({ success: false, message: "Your school has no running academic year yet." }), { status: 409, headers: { "Content-Type": "application/json" } }) });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    expect(await screen.findByText("Your school has no running academic year yet.")).toBeInTheDocument();
  });

  it("only who may see students' attendance gets the button", async () => {
    open({}, { role: "receptionist", permissions: ["documents.view"] });
    await Promise.resolve();
    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
  });
});
