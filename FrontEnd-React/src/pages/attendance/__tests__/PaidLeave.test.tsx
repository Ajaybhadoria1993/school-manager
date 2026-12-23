import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { NAV_ITEMS, navVisible } from "../../../components/layout/nav-config";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { PaidLeaveRule } from "../../../types";
import PaidLeavePage from "../PaidLeave";

/**
 * Attendance > Paid leave (2026-12-23, the owner): the days of leave a year the school pays for its teachers and for its staff (a role may have
 * its own number), and extra days for one person. Set once; changed with Save.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  signOut();
  allApiSlices.forEach((api) => store.dispatch(api.util.resetApiState()));
});

const NONE: PaidLeaveRule = { set: false, teacherDays: 0, teacherPerMonth: null, staffDays: 0, staffPerMonth: null, roles: [], extras: [], halfDayCut: 0, halfDayUsesLeave: false };
const SAVED: PaidLeaveRule = {
  set: true,
  teacherDays: 8,
  teacherPerMonth: 1,
  staffDays: 6,
  staffPerMonth: null,
  halfDayCut: 0.5,
  halfDayUsesLeave: true,
  roles: [{ role: "accountant", days: 10, perMonth: 2 }],
  extras: [{ personType: "teacher", personId: "t1", name: "Meena Singh", days: 2 }],
};
const PEOPLE: Record<string, Handler> = {
  "GET /staff/teachers": () => ({ items: [{ id: "t1", name: "Meena Singh" }, { id: "t2", name: "Dev Patel" }] }),
  "GET /staff/members": () => ({ items: [{ id: "s1", name: "Asha Rao", role: "receptionist" }], counts: {}, summary: {} }),
};

function open(handlers: Record<string, Handler>) {
  signInAs("school_admin");
  const calls = fakeApi({ ...PEOPLE, ...handlers });
  const router = createMemoryRouter([{ path: "/page", element: <PaidLeavePage /> }], { initialEntries: ["/page"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}
const puts = (calls: { method: string; path: string; body: unknown }[]) => calls.filter((c) => c.method === "PUT");

describe("Attendance > Paid leave", () => {
  it("is a row under Attendance for the school admin and the principal, and for a role the school ticked it for", () => {
    const row = NAV_ITEMS.find((i) => i.href === "/attendance/paid-leave")!;
    expect(row).toMatchObject({ label: "Paid leave", submenu: "Attendance", roles: ["school_admin", "principal"] });
    signInAs("receptionist", ["attendance.paidLeave"]);
    expect(navVisible(row, store.getState().auth.user!)).toBe(true);
    signInAs("receptionist", ["attendance.staff"]);
    expect(navVisible(row, store.getState().auth.user!)).toBe(false);
  });

  it("shows what the school set: the teachers' days and limit a month, the staff's, a role's own, the extra of one person and the half day rule", async () => {
    open({ "GET /attendance/paid-leave": () => SAVED });
    await screen.findByRole("heading", { name: "Teachers" });
    const yearly = screen.getAllByLabelText("Paid leave a year");
    expect(yearly.map((b) => (b as HTMLInputElement).value)).toEqual(["8", "6"]);
    expect(screen.getAllByLabelText("Most in one month").map((b) => (b as HTMLInputElement).value)).toEqual(["1", ""]);
    expect(screen.getAllByLabelText("Most in one month")[1]).toHaveAttribute("placeholder", "No limit");
    expect(screen.getByLabelText("A year")).toHaveValue("10");
    expect(screen.getByLabelText("Most in a month")).toHaveValue("2");
    expect(screen.getByLabelText("Extra days a year")).toHaveValue("2");
    expect(screen.getByRole("radio", { name: "Half a day's pay" })).toBeChecked();
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
    // Each level says what it gives, in a line.
    expect(screen.getByText("8 a year, at most 1 a month")).toBeInTheDocument();
    expect(screen.getByText("6 a year")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("sets the first rule with Save: a limit a month, a role, a person and the half day rule, sent whole", async () => {
    let rule: PaidLeaveRule = NONE;
    const { calls, user } = open({ "GET /attendance/paid-leave": () => rule, "PUT /attendance/paid-leave": (body) => (rule = { set: true, ...(body as object) } as unknown as PaidLeaveRule) });
    await screen.findByRole("heading", { name: "Teachers" });
    const [teacherYear, staffYear] = screen.getAllByLabelText("Paid leave a year");
    await user.clear(teacherYear);
    await user.type(teacherYear, "8");
    await user.type(screen.getAllByLabelText("Most in one month")[0], "1");
    // The plus beside the staff's days: 0 to 1, then typed over.
    await user.click(screen.getAllByRole("button", { name: "More paid leave a year" })[1]);
    expect(staffYear).toHaveValue("1");
    await user.clear(staffYear);
    await user.type(staffYear, "6");
    await user.click(screen.getByRole("button", { name: "Add a role" }));
    await user.click(screen.getByRole("button", { name: /Choose a role/ }));
    await user.click(await screen.findByRole("option", { name: "Accountant" }));
    // A new role starts with the staff's own numbers.
    expect(screen.getByLabelText("A year")).toHaveValue("6");
    await user.clear(screen.getByLabelText("A year"));
    await user.type(screen.getByLabelText("A year"), "10");
    await user.click(screen.getByRole("button", { name: "Add a person" }));
    await user.click(screen.getByRole("button", { name: /Choose a person/ }));
    await user.click(await screen.findByRole("option", { name: "Meena Singh (Teacher)" }));
    await user.type(screen.getByLabelText("Extra days a year"), "2");
    await user.click(screen.getByRole("radio", { name: "Half a day's pay" }));
    await user.click(screen.getByRole("switch"));
    expect(puts(calls)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Paid leave is saved.")).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(1);
    expect(puts(calls)[0].body).toEqual({
      teacherDays: 8,
      teacherPerMonth: 1,
      staffDays: 6,
      staffPerMonth: null,
      roles: [{ role: "accountant", days: 10, perMonth: null }],
      extras: [{ personType: "teacher", personId: "t1", days: 2 }],
      halfDayCut: 0.5,
      halfDayUsesLeave: true,
    });
  });

  it("does not send a number that is not whole days or is too big, and Cancel brings back what was saved", async () => {
    const { calls, user } = open({ "GET /attendance/paid-leave": () => SAVED });
    await screen.findByRole("heading", { name: "Teachers" });
    const month = screen.getAllByLabelText("Most in one month")[0];
    await user.clear(month);
    await user.type(month, "40");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/whole numbers/)).toBeInTheDocument();
    expect(puts(calls)).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(month).toHaveValue("1");
  });

  it("takes a row off: the role is gone from what is sent", async () => {
    const { calls, user } = open({ "GET /attendance/paid-leave": () => SAVED, "PUT /attendance/paid-leave": () => SAVED });
    await user.click(await screen.findByRole("button", { name: "Remove this role" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await within(document.body).findByText("Paid leave is saved.");
    expect(puts(calls)[0].body).toMatchObject({ roles: [] });
  });
});
