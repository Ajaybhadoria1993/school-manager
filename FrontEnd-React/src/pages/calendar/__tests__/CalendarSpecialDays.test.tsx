import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { REGULAR } from "../../../test/timetableFixtures";
import type { SpecialDay, SpecialDayInput, UserRole } from "../../../types";
import { setClock, clockOf } from "../../../test/clock";
import CalendarPage from "../CalendarPage";

/**
 * Special days on the calendar (2026-12-04, user: "calendar par sab show karega, calendar par ja kar dekh sakte hain special day hai, kya time
 * rahega, kya hoga"): a bar of their own, everything of them in the day's window, and the one window to add or change them. "Today" is
 * Thursday 5 November 2026.
 */
const ANNUAL: SpecialDay = {
  id: "s1",
  date: "2026-11-28",
  endDate: "2026-11-28",
  title: "Annual day",
  classIds: [],
  classNames: [],
  slots: [],
  activity: { name: "Annual function", start: "09:00", end: "12:00" },
  note: "Come in white dress",
};

function openPage(role: UserRole = "school_admin", extra: Record<string, Handler> = {}) {
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "admin@sunrise.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
    } as never)
  );
  const calls = fakeApi({
    "GET /classroom/calendar": () => ({ items: [], hidden: [], special: [ANNUAL] }),
    "GET /timetable/schedules": () => ({ items: [REGULAR] }),
    "GET /academics/structure": () => ({ academicYear: { id: "y1", name: "2026-2027" }, settings: {}, departments: [], classes: [], totals: {} }),
    "POST /timetable/special-days": (body) => ({ id: "s9", classNames: [], ...(body as SpecialDayInput) }),
    "DELETE /timetable/special-days/s1": () => null,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/calendar", element: <CalendarPage /> }], { initialEntries: ["/calendar"] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-05T06:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const theDay = () => screen.findByRole("button", { name: /^28 November 2026.*Annual day/ });

describe("special days on the calendar", () => {
  it("shows one on its day, counts it, and lists everything of it beside the calendar", async () => {
    const { calls } = openPage();
    expect(await theDay()).toBeInTheDocument();
    expect(screen.getByText("1 Special day")).toBeInTheDocument();
    const list = screen.getByRole("region", { name: "Holidays and events" });
    for (const line of ["Whole school · No classes", "Annual function 9:00 AM to 12:00 PM", "Come in white dress"]) expect(list).toHaveTextContent(line);
    // Read with the calendar: nothing asked for the window until it is opened.
    expect(calls.filter((c) => c.path === "/timetable/schedules")).toHaveLength(0);
  });

  it("a click on the day says what happens, for a teacher too, who cannot change it", async () => {
    const { user } = openPage("teacher");
    await user.click(await theDay());
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Annual function 9:00 AM to 12:00 PM");
    expect(within(dialog).queryByRole("button", { name: /Change Annual day|Remove Annual day/ })).not.toBeInTheDocument();
  });

  it("the school adds one from the calendar: Special day in the window of a new entry, with the day clicked", async () => {
    const { calls, user } = openPage();
    await theDay();
    await user.click(screen.getByRole("button", { name: /^10 November 2026/ }));
    const first = await screen.findByRole("dialog", { name: "Add holiday or event" });
    await user.click(within(first).getByRole("radio", { name: "Special day" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Special day" }));
    expect(screen.queryByRole("dialog", { name: "Add holiday or event" })).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: /What is the day/ }));
    await user.click(await screen.findByRole("option", { name: "PTM" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/timetable/special-days", body: { date: "2026-11-10", title: "PTM" } });
  });

  it("the school takes one off from its day, after being asked", async () => {
    const { calls, user } = openPage();
    await user.click(await theDay());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Remove Annual day" }));
    const ask = await screen.findByRole("dialog", { name: "Remove Annual day?" });
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(writes(calls)[0]).toMatchObject({ method: "DELETE", path: "/timetable/special-days/s1" }));
  });

  it("changing one opens the same window with its program and note; no money (an event's money is on Events & functions since 2026-12-07)", async () => {
    const { user } = openPage();
    await user.click(await theDay());
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Change Annual day" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Change Annual day" }));
    expect(dialog.getByLabelText(/^Program name/)).toHaveValue("Annual function");
    expect(clockOf(dialog.getByLabelText("Program from"))).toBe("9:00 AM");
    expect(dialog.getByLabelText(/^Note for parents/)).toHaveValue("Come in white dress");
    expect(dialog.queryByRole("checkbox", { name: "Money to bring" })).toBeNull();
    expect(dialog.queryByLabelText(/^Amount/)).toBeNull();
  });
});

describe("the special day window", () => {
  const open = async (extra: Record<string, Handler> = {}) => {
    const page = openPage("school_admin", extra);
    await theDay();
    await page.user.click(screen.getByRole("button", { name: /^10 November 2026/ }));
    await page.user.click(within(await screen.findByRole("dialog")).getByRole("radio", { name: "Special day" }));
    const dialog = within(await screen.findByRole("dialog", { name: "Special day" }));
    await page.user.click(dialog.getByRole("button", { name: /What is the day/ }));
    await page.user.click(await screen.findByRole("option", { name: "Independence Day" }));
    return { ...page, dialog };
  };

  it("sends no classes with a program and a note", async () => {
    const { calls, user, dialog } = await open();
    await user.click(dialog.getByRole("checkbox", { name: "Classes this day" }));
    await user.click(dialog.getByRole("checkbox", { name: "Program or activity" }));
    const save = dialog.getByRole("button", { name: "Save" });
    // Save stays on; a click says what is missing and sends nothing.
    await user.click(save);
    expect(await dialog.findByRole("alert")).toHaveTextContent("Enter the program name");
    expect(writes(calls)).toHaveLength(0);
    await user.type(dialog.getByLabelText(/^Program name/), "Flag hoisting");
    await setClock(dialog.getByLabelText("Program from"), "08:00");
    await setClock(dialog.getByLabelText("Program to"), "10:00");
    await user.type(dialog.getByLabelText(/^Note for parents/), "White dress");
    await user.click(save);
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({
      title: "Independence Day",
      slots: [],
      activity: { name: "Flag hoisting", start: "08:00", end: "10:00" },
      note: "White dress",
    });
    expect(writes(calls)[0].body).not.toHaveProperty("payment");
  });

  it("sends none of them when they are not switched on", async () => {
    const { calls, user, dialog } = await open();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ activity: null, note: null });
  });

  it("says the reason the server gave, not just that the request was wrong", async () => {
    const { user, dialog } = await open({
      "POST /timetable/special-days": () =>
        new Response(JSON.stringify({ success: false, message: "Invalid request data", code: "VALIDATION_ERROR", details: [{ path: "date", message: "Choose a date inside the running academic year (1 Apr 2026 to 31 Mar 2027)" }] }), { status: 400, headers: { "Content-Type": "application/json" } }),
    });
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByText(/Choose a date inside the running academic year/)).toBeInTheDocument();
    expect(dialog.queryByText("Invalid request data")).not.toBeInTheDocument();
  });
});
