import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import LoginActivityPage from "../LoginActivity";

/** Login activity (docs/login-activity.md): every teacher and staff member, searched by name, and one person's days. */
const person = (id: string, name: string, extra: object = {}) => ({
  id,
  userId: id,
  name,
  role: "Teacher",
  isTeacher: true,
  isStaff: false,
  login: "ready",
  online: false,
  lastSeenAt: null,
  lastLoginAt: null,
  minutes: 0,
  days: 0,
  ...extra,
});

/** 24 hours, midnight first, with these minutes. */
const hoursWith = (used: Record<number, number>) => Array.from({ length: 24 }, (_, h) => used[h] ?? 0);
const group = (minutes: number, people: number) => ({ all: { minutes, people }, teachers: { minutes, people }, staff: { minutes: 0, people: 0 } });

const LIST = {
  hours: { all: hoursWith({ 9: 90, 10: 45 }), teachers: hoursWith({ 9: 90, 10: 45 }), staff: hoursWith({}) },
  trend: [
    { day: "2026-12-12", ...group(60, 1) },
    { day: "2026-12-13", ...group(135, 1) },
  ],
  from: "2026-12-13",
  to: "2026-12-13",
  summary: { total: 3, online: 1, used: 1, notUsed: 2 },
  people: [
    person("u2", "Poonam Jain", { online: true, lastSeenAt: "2026-12-13T05:00:00.000Z", lastLoginAt: "2026-12-13T03:35:00.000Z", minutes: 135, days: 1 }),
    person("u3", "Ravi Kumar", { role: "Receptionist", isTeacher: false, isStaff: true, lastSeenAt: "2026-12-10T10:40:00.000Z", lastLoginAt: "2026-12-10T03:30:00.000Z" }),
    person("t4", "Meena Shah", { userId: null, login: "none" }),
  ],
};

const DAYS = {
  hours: hoursWith({ 9: 45 }),
  person: LIST.people[0],
  from: "2026-11-14",
  to: "2026-12-13",
  days: [{ day: "2026-12-13", firstAt: "2026-12-13T03:35:00.000Z", lastAt: "2026-12-13T05:00:00.000Z", minutes: 45, logins: [{ at: "2026-12-13T03:35:00.000Z", platform: "app" }], platforms: ["app"] }],
};

function openPage() {
  signInAs("school_admin");
  const calls = fakeApi({ "GET /login-activity": () => LIST, "GET /login-activity/u2": () => DAYS });
  const router = createMemoryRouter([{ path: "/login-activity", element: <LoginActivityPage /> }], { initialEntries: ["/login-activity"] });
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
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

const rowOf = (name: string) => screen.getByText(name).closest("tr")!;

describe("Login activity", () => {
  it("shows everyone with who is online, how long they used it and their last sign-in", async () => {
    const { calls } = openPage();
    await screen.findByRole("button", { name: "Poonam Jain" });
    expect(within(rowOf("Poonam Jain")).getByText("Online")).toBeInTheDocument();
    expect(within(rowOf("Poonam Jain")).getByText("2 h 15 min")).toBeInTheDocument();
    expect(within(rowOf("Poonam Jain")).getByText("13 Dec 26, 9:05 AM")).toBeInTheDocument();
    expect(within(rowOf("Ravi Kumar")).getByText("Last seen 10 Dec 26, 4:10 PM")).toBeInTheDocument();
    expect(within(rowOf("Meena Shah")).getByText("No login")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/login-activity")).toHaveLength(1);
  });

  it("finds a person by name or role, and by the Teachers and Staff tabs, without asking the server again", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("button", { name: "Poonam Jain" });
    await user.type(screen.getByRole("textbox", { name: "Search" }), "recep");
    expect(screen.queryByRole("button", { name: "Poonam Jain" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ravi Kumar" })).toBeInTheDocument();
    await user.clear(screen.getByRole("textbox", { name: "Search" }));
    await user.click(screen.getByRole("tab", { name: /teachers/i }));
    expect(screen.queryByRole("button", { name: "Ravi Kumar" })).toBeNull();
    expect(screen.getByText("Meena Shah")).toBeInTheDocument();
    expect(calls).toHaveLength(1);
  });

  it("shows the figures and the time of day of the people of the open tab, and the days once more than one day is chosen", async () => {
    const { user } = openPage();
    await screen.findByRole("button", { name: "Poonam Jain" });
    const tile = (label: string) => screen.getByText(label).parentElement!;
    expect(within(tile("Average time")).getByText("2 h 15 min")).toBeInTheDocument();
    expect(within(tile("Used the software")).getByText("1 of 3")).toBeInTheDocument();
    const hours = screen.getByRole("figure", { name: "Time of day" });
    expect(within(hours).getByRole("button", { name: "9 AM to 10 AM: 1 h 30 min" })).toBeInTheDocument();
    expect(within(hours).getByRole("button", { name: "7 AM to 8 AM: 0 min" })).toBeInTheDocument();
    expect(screen.queryByRole("figure", { name: "Day by day" })).toBeNull();

    await user.click(screen.getByRole("button", { name: "This Week" }));
    const days = await screen.findByRole("figure", { name: "Day by day" });
    expect(within(days).getByRole("button", { name: "12 Dec 26: 1 h" })).toBeInTheDocument();

    await user.click(screen.getByRole("tab", { name: /staff/i }));
    expect(within(tile("Used the software")).getByText("0 of 1")).toBeInTheDocument();
    expect(within(screen.getByRole("figure", { name: "Time of day" })).getByRole("button", { name: "9 AM to 10 AM: 0 min" })).toBeInTheDocument();
  });

  it("lists everyone A to Z", async () => {
    openPage();
    await screen.findByRole("button", { name: "Poonam Jain" });
    const names = within(screen.getByRole("table", { name: "Login activity" }))
      .getAllByRole("row")
      .slice(1)
      .map((row) => /Poonam Jain|Ravi Kumar|Meena Shah/.exec(row.textContent ?? "")?.[0]);
    expect(names).toEqual(["Meena Shah", "Poonam Jain", "Ravi Kumar"]);
  });

  it("opens one person's days: first and last use, the time used and each sign-in", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Poonam Jain" }));
    const dialog = await screen.findByRole("dialog", { name: "Poonam Jain" });
    expect(await within(dialog).findByText("13 Dec 26")).toBeInTheDocument();
    expect(within(dialog).getByRole("figure", { name: "Day by day" })).toBeInTheDocument();
    expect(within(within(dialog).getByRole("figure", { name: "Time of day" })).getByRole("button", { name: "9 AM to 10 AM: 45 min" })).toBeInTheDocument();
    expect(within(dialog).getByText("9:05 AM to 10:30 AM")).toBeInTheDocument();
    expect(within(dialog).getAllByText("45 min").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Signed in 9:05 AM (App)")).toBeInTheDocument();
    await waitFor(() => expect(calls.some((c) => c.path === "/login-activity/u2")).toBe(true));
  });
});
