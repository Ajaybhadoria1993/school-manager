import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call } from "../../../test/fakeApi";
import { PEOPLE } from "../../../test/accounts";
import { signInAs, signOut } from "../../../test/session";
import Payroll from "../Payroll";

/**
 * Salary slips paused (2026-12-07, owner: "salary ka abhi koi slip waghera generate nahi karo, abhi staff teacher ka salary daal do, jisse idea rahe
 * ki total monthly kharcha kitna hai"): Payroll is each person's salary and what the school pays a month; nothing about slips.
 */

const TOTALS = { teachers: { people: 12, monthly: 360000 }, staff: { people: 5, monthly: 62500 }, all: { people: 17, monthly: 422500 } };

function openPage(at = "/accounts/payroll") {
  signInAs("accountant", ["payroll.view", "payroll.manage"]);
  const calls = fakeApi({
    "GET /payroll/people": () => ({ ...PEOPLE, totals: TOTALS }),
    "GET /payroll/people/staff/f1": () => ({ person: PEOPLE.items[1], salary: null }),
    "PUT /payroll/people/staff/f1": () => ({ person: PEOPLE.items[1], salary: null }),
  });
  const router = createMemoryRouter([{ path: "/accounts/payroll", element: <Payroll /> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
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

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");

describe("Payroll while salary slips are paused", () => {
  it("opens on the salaries with what the school pays a month (teachers, staff, all, and a year), and nothing about slips", async () => {
    const { calls } = openPage();
    expect(await screen.findByText("Teachers a month")).toBeInTheDocument();
    expect(screen.getByText("₹3,60,000.00")).toBeInTheDocument();
    expect(screen.getByText("12 teachers")).toBeInTheDocument();
    expect(screen.getByText("₹62,500.00")).toBeInTheDocument();
    expect(screen.getByText("₹4,22,500.00")).toBeInTheDocument();
    expect(screen.getByText("₹50,70,000 a year")).toBeInTheDocument();
    expect(screen.getByText(/1 working person has no salary set yet and is not in the total/)).toBeInTheDocument();
    for (const name of [/salary slips/i, /make slips/i, /work out again/i, /pay all/i]) {
      expect(screen.queryByRole("button", { name }), String(name)).toBeNull();
      expect(screen.queryByRole("tab", { name }), String(name)).toBeNull();
    }
    // A link to the old slips tab opens the salaries too, and no month of slips is asked for.
    await waitFor(() => expect(calls.map((c) => c.path)).toEqual(["/payroll/people"]));
  });

  it("a salary is the basic and the allowances, with what it comes to a month; no paid leaves or deductions to fill", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: /set salary of ramesh peon/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByLabelText(/paid leaves/i)).toBeNull();
    expect(within(dialog).queryByRole("button", { name: /add deduction/i })).toBeNull();
    await user.type(within(dialog).getByLabelText(/^Basic pay/), "12000");
    await user.click(within(dialog).getByRole("button", { name: /add allowance/i }));
    await user.type(within(dialog).getByLabelText(/^Allowance name/), "Travel");
    await user.type(within(dialog).getByLabelText(/^Allowance amount/), "500");
    expect(within(dialog).getByText("Salary a month").parentElement).toHaveTextContent("₹12,500");
    await user.click(within(dialog).getByRole("button", { name: /save salary/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/payroll/people/staff/f1", body: { basic: 12000, allowances: [{ name: "Travel", amount: 500 }], deductions: [], paidLeaves: 1 } });
  });
});
