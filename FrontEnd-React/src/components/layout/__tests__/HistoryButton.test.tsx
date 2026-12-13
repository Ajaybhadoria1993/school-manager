import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi } from "../../../test/fakeApi";
import { clearTokens, setTokens } from "../../../utils/auth";
import type { HistoryItem, UserRole } from "../../../types";
import { HistoryButton } from "../HistoryButton";

/**
 * "Har page par right top par ek icon, click karun to right side bar open ho aur saari activity dikhe: kisne banaya, kisne change kiya, time
 * date naam role ke saath" (2026-12-08).
 */

const STUDENT = "64b7f0c2a1b2c3d4e5f60718";
const now = new Date().toISOString();
const row = (id: string, over: Partial<HistoryItem> = {}): HistoryItem => ({
  id,
  at: now,
  by: { name: "Asha Verma", role: "school_admin", roleLabel: null },
  area: "students",
  areaLabel: "Students",
  did: "changed a student's details",
  detail: "Nehal Jain",
  link: `/school/students/${STUDENT}`,
  fields: [{ key: "firstName", value: "Nehal" }],
  changes: [{ model: "Student", key: "firstName", from: "Neha", to: "Nehal" }],
  ...over,
});
const ADMIN_EDIT = row("h2");
const DESK_ADMIT = row("h1", { by: { name: "Pooja Desk", role: "receptionist", roleLabel: null }, did: "admitted a student", detail: "Neha Jain", fields: [{ key: "firstName", value: "Neha" }], changes: [] });

function open(role: UserRole, path: string) {
  setTokens("token-1", "refresh-1");
  store.dispatch(
    sessionStarted({
      user: { id: "u1", name: "Asha Verma", email: "a@x.in", username: null, role, tenantId: "t1", emailVerifiedAt: null },
      tenant: { id: "t1", name: "Sunrise Public School", approvalStatus: "approved", isActive: true },
    } as never)
  );
  const calls = fakeApi({
    "GET /history": (_b, q) => (q.get("record") ? { items: [ADMIN_EDIT, DESK_ADMIT], hasMore: false } : { items: [row("h9", { did: "changed the fee structure", area: "fees", areaLabel: "Fees", detail: null, fields: [] })], hasMore: false }),
  });
  const router = createMemoryRouter([{ path: "*", element: <HistoryButton /> }], { initialEntries: [path] });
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
  store.dispatch(signedOut());
  clearTokens();
  vi.unstubAllGlobals();
});

describe("History button in the top bar", () => {
  it("on a student's page it opens on the right with that student's saves: who, their role, what, when", async () => {
    const { calls, user } = open("school_admin", `/school/students/${STUDENT}`);
    // Nothing is asked until the panel opens.
    expect(calls.filter((c) => c.path === "/history")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "History" }));

    const panel = await screen.findByRole("dialog", { name: "History" });
    expect(await within(panel).findByText("Pooja Desk")).toBeInTheDocument();
    expect(within(panel).getByText("Receptionist")).toBeInTheDocument();
    expect(within(panel).getByText("School Admin")).toBeInTheDocument();
    expect(within(panel).getByText("admitted a student")).toBeInTheDocument();
    expect(within(panel).getByText("Today")).toBeInTheDocument();
    expect(within(panel).getByRole("tab", { name: "This student", selected: true })).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/history")?.query).toBe(`?record=${STUDENT}`);

    // What the admin changed, before and after, on asking.
    const [edited, admitted] = within(panel).getAllByRole("button", { name: "Changes (1)" });
    await user.click(edited);
    expect(within(panel).getByText("First name")).toBeInTheDocument();
    expect(within(panel).getByText("Neha")).toBeInTheDocument();
    expect(within(panel).getByText("Nehal")).toBeInTheDocument();
    // A new record: what was sent.
    await user.click(admitted);
    expect(within(panel).getAllByText("First name")).toHaveLength(2);
  });

  it("Whole school shows every module's saves", async () => {
    const { calls, user } = open("school_admin", `/school/students/${STUDENT}`);
    await user.click(screen.getByRole("button", { name: "History" }));
    const panel = await screen.findByRole("dialog", { name: "History" });
    await user.click(within(panel).getByRole("tab", { name: "Whole school" }));
    expect(await within(panel).findByText("changed the fee structure")).toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/history").at(-1)?.query).toBe("");
  });

  it("a list page asks for its own modules; Escape closes the panel", async () => {
    const { calls, user } = open("principal", "/fees/students");
    await user.click(screen.getByRole("button", { name: "History" }));
    await screen.findByRole("dialog", { name: "History" });
    expect(decodeURIComponent(calls.find((c) => c.path === "/history")?.query ?? "")).toBe("?areas=fees");
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "History" })).not.toBeInTheDocument();
  });

  it("the receptionist has it by default (2026-12-08)", () => {
    open("receptionist", "/school/students");
    expect(screen.getByRole("button", { name: "History" })).toBeInTheDocument();
  });

  it("a teacher (no history.view) has no History button", () => {
    open("teacher", "/my-class");
    expect(screen.queryByRole("button", { name: "History" })).not.toBeInTheDocument();
  });
});
