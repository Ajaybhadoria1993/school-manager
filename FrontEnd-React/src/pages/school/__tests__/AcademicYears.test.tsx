import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import type { AcademicYear, Promotion, PromotionStatus, UserRole } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import AcademicYearsPage from "../AcademicYears";

const year = (id: string, name: string, startDate: string, endDate: string, status: AcademicYear["status"]): AcademicYear => ({ id, name, startDate, endDate, status, activatedAt: status === "pending" ? null : "2026-04-01T00:00:00.000Z" });
const RUNNING = year("y2", "2026-2027", "2026-04-01", "2027-03-31", "active");
const NEXT = year("y3", "2027-2028", "2027-04-01", "2028-03-31", "pending");
const OLD = year("y1", "2025-2026", "2025-04-01", "2026-03-31", "closed");

const promotion = (status: PromotionStatus, total = 40): Promotion => ({
  id: "p1",
  status,
  fromYear: { id: "y2", name: "2026-2027" },
  toYear: { id: "y3", name: "2027-2028" },
  summary: { total, promote: total, retain: 0, leave: 0 },
  createdBy: { name: "Dev Patel", role: "principal" },
  createdAt: "2026-10-26T10:00:00.000Z",
  submitted: null,
  decision: null,
  appliedAt: null,
  entries: [],
  targets: [],
});

function openPage(years: AcademicYear[], role: UserRole = "school_admin", extra: Record<string, Handler> = {}) {
  store.dispatch(sessionStarted({ user: { id: "u1", name: "Meena Singh", email: "m@school.example", username: null, role, tenantId: "t1", emailVerifiedAt: null }, tenant: null }));
  const calls = fakeApi({ "GET /academics/academic-years": () => years, "GET /students/promotions": () => null, ...extra });
  const router = createMemoryRouter([{ path: "/school/academic-years", element: <AcademicYearsPage /> }, { path: "/school/promotion", element: <p>The promotion</p> }], {
    initialEntries: ["/school/academic-years"],
  });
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
  store.dispatch(signedOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

describe("Academic years: the next year comes by itself", () => {
  it("shows the running year, and the next one with the day it starts; nothing is made or switched on by hand", async () => {
    const { calls } = openPage([RUNNING, OLD]);
    expect(await screen.findByRole("heading", { name: "Academic years", level: 1 })).toBeInTheDocument();
    const running = await screen.findByRole("region", { name: "Running year" });
    expect(running).toHaveTextContent("2026-2027");
    expect(running).toHaveTextContent("1 Apr 2026 to 31 Mar 2027");
    const next = screen.getByRole("region", { name: "Next year" });
    expect(next).toHaveTextContent("2027-2028");
    expect(next).toHaveTextContent("1 Apr 2027 to 31 Mar 2028");
    expect(next).toHaveTextContent("Starts by itself on 1 Apr 2027");
    expect(within(next).getByText("Not started")).toBeInTheDocument();
    expect(within(next).getByRole("link", { name: "Promote the students" })).toHaveAttribute("href", "/school/promotion");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make the next year|Switch on/ })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Years that are over" })).toHaveTextContent("2025-2026");
    // No next year yet, so there is no list to ask for.
    expect(calls.filter((c) => c.path === "/students/promotions")).toHaveLength(0);
  });

  it.each([
    ["draft", "Being made: 40 students"],
    ["submitted", "Waiting for the school admin to approve"],
    ["approved", "Approved: the students move up on 1 Apr 2027"],
  ] as const)("a promotion list that is %s says so", async (status, text) => {
    openPage([NEXT, RUNNING], "school_admin", { "GET /students/promotions": () => promotion(status) });
    const next = await screen.findByRole("region", { name: "Next year" });
    expect(await within(next).findByText(text)).toBeInTheDocument();
  });
});

describe("Academic years: a staff member with only Set up the next academic year", () => {
  it("never asks for the promotion list, which is not theirs to see", async () => {
    const { calls } = openPage([NEXT, RUNNING], "receptionist");
    store.dispatch(sessionStarted({ user: { id: "u1", name: "Meena Singh", email: "m@school.example", username: null, role: "receptionist", tenantId: "t1", emailVerifiedAt: null, permissions: ["classes.view", "years.manage"] }, tenant: null }));
    const next = await screen.findByRole("region", { name: "Next year" });
    expect(next).toHaveTextContent("2027-2028");
    expect(within(next).queryByRole("link", { name: "Promote the students" })).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path === "/students/promotions")).toHaveLength(0);
  });
});
