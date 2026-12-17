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
import { monthTitle } from "../../../utils/calendar";
import { todayInIndia } from "../../../utils/students";
import Payroll from "../Payroll";

/**
 * Giving a month's salary (2026-12-13, owner: "button do aur upar all ka button do; galti se click na ho to modal, phir bhi galti ho jaye to 24 ghante
 * ke andar revert"): a Pay button on each person, Pay all on top, a window before anything is saved, and Undo.
 */

const MONTH = todayInIndia().slice(0, 7);
const salary = (gross: number) => ({ basic: gross, allowances: [], deductions: [], paidLeaves: 1, gross, updatedBy: "Meena", updatedAt: "2026-12-01T00:00:00.000Z" });
const PAY = {
  ...PEOPLE,
  items: [
    { type: "teacher", id: "t1", name: "Kavita Rao", post: "Teacher", employeeCode: "T-01", working: true, salary: salary(35000), paid: null, canPay: true },
    { type: "staff", id: "f1", name: "Ramesh Peon", post: "Peon", employeeCode: null, working: true, salary: null, paid: null, canPay: false },
    { type: "staff", id: "f2", name: "Sita Devi", post: "Receptionist", employeeCode: null, working: true, salary: salary(15000), paid: { id: "p1", amount: 15000, last: 15000, left: 0, on: `${MONTH}-05`, mode: "cash", reference: null, by: "Meena", undoUntil: "2099-01-01T00:00:00.000Z", canUndo: true }, canPay: false },
    { type: "staff", id: "f3", name: "Mohan Guard", post: "Guard", employeeCode: null, working: true, salary: salary(9000), paid: { id: "p2", amount: 9000, last: 9000, left: 0, on: `${MONTH}-02`, mode: "cash", reference: null, by: "Meena", undoUntil: null, canUndo: false }, canPay: false },
  ],
  month: { month: MONTH, first: "2000-01", last: MONTH, paid: { people: 2, amount: 24000 }, due: { people: 1, amount: 35000 }, batch: { id: "b1", people: 2, amount: 24000, undoUntil: "2099-01-01T00:00:00.000Z" } },
};

function openPage(may: string[] = ["payroll.view", "payroll.manage"], data: object = PAY) {
  signInAs("accountant", may);
  const calls = fakeApi({
    "GET /payroll/people": () => data,
    "POST /payroll/payments": () => ({ paid: 1, amount: 35000, batch: null }),
    "POST /payroll/payments/p1/undo": () => ({ undone: 1, amount: 15000 }),
    "POST /payroll/payments/batch/b1/undo": () => ({ undone: 2, amount: 24000 }),
  });
  const router = createMemoryRouter([{ path: "/accounts/payroll", element: <Payroll /> }], { initialEntries: ["/accounts/payroll"] });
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
const rowOf = (name: string) => screen.getByText(name).closest("tr")!;

describe("giving a month's salary", () => {
  it("shows who has it, a Pay button for who does not, and what is left", async () => {
    const { calls } = openPage();
    expect(await screen.findByRole("button", { name: "Pay salary of Kavita Rao" })).toBeInTheDocument();
    expect(calls[0].query).toContain(`month=${MONTH}`);
    expect(screen.getByRole("columnheader", { name: monthTitle(MONTH) })).toBeInTheDocument();
    expect(within(rowOf("Sita Devi")).getByText(/^Paid 5 /)).toBeInTheDocument();
    expect(within(rowOf("Sita Devi")).getByRole("button", { name: "Undo salary of Sita Devi" })).toBeInTheDocument();
    // Its 24 hours are over: nothing to undo.
    expect(within(rowOf("Mohan Guard")).queryByRole("button", { name: /undo/i })).toBeNull();
    expect(screen.queryByRole("button", { name: "Pay salary of Ramesh Peon" })).toBeNull();
    expect(screen.getByText("₹24,000 paid to 2 · ₹35,000 left for 1")).toBeInTheDocument();
  });

  it("asks in a window first, and saves only on Save", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Pay salary of Kavita Rao" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^Amount/)).toHaveValue(35000);
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes(calls)).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Pay salary of Kavita Rao" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/payroll/payments", body: { month: MONTH, paidOn: todayInIndia(), mode: "cash", people: [{ type: "teacher", id: "t1", amount: 35000 }] } });
  });

  it("Pay all says how many and how much, then pays everyone left", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Pay all" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("1 person · ₹35,000")).toBeInTheDocument();
    expect(within(dialog).queryByLabelText(/^Amount/)).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toEqual({ month: MONTH, paidOn: todayInIndia(), mode: "cash" });
  });

  it("undoes one salary, and a whole Pay all, after asking", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Undo salary of Sita Devi" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].path).toBe("/payroll/payments/p1/undo");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(screen.getByRole("button", { name: "Undo Pay all (2)" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(writes(calls)[1].path).toBe("/payroll/payments/batch/b1/undo");
  });

  // The school admin takes a mistake back at any time: the server says who may (2026-12-13).
  it("offers Undo after 24 hours to the one the server says may", async () => {
    const late = { ...PAY, items: [{ ...PAY.items[3], paid: { ...PAY.items[3].paid!, canUndo: true } }], month: { ...PAY.month, batch: { ...PAY.month.batch, undoUntil: null } } };
    openPage(undefined, late);
    expect(await screen.findByRole("button", { name: "Undo salary of Mohan Guard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Undo Pay all (2)" })).toBeInTheDocument();
  });

  it("has no Pay or Undo for someone who may only look", async () => {
    openPage(["payroll.view"]);
    expect(await screen.findByText("Kavita Rao")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pay|undo/i })).toBeNull();
  });

  // 2026-12-17: ₹1 of ₹1,000 showed the month as "Paid".
  it("shows a part-paid month as part paid, and pays only what is left", async () => {
    const part = { id: "p3", amount: 1000, last: 1000, left: 34000, on: `${MONTH}-05`, mode: "cash", reference: null, by: "Meena", undoUntil: "2099-01-01T00:00:00.000Z", canUndo: true };
    const { calls, user } = openPage(undefined, { ...PAY, items: [{ ...PAY.items[0], paid: part }] });
    const row = (await screen.findByText("Kavita Rao")).closest("tr")!;
    expect(within(row).getByText("Part paid")).toBeInTheDocument();
    expect(within(row).getByText("₹1,000 paid, ₹34,000 left")).toBeInTheDocument();
    await user.click(within(row).getByRole("button", { name: "Pay salary of Kavita Rao" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText(/^Amount/)).toHaveValue(34000);
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ people: [{ type: "teacher", id: "t1", amount: 34000 }] });
    expect(writes(calls)[0].body).not.toHaveProperty("people.0.final");
  });

  it("says what stays to be paid when less is given, or closes the month with less", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Pay salary of Kavita Rao" }));
    const dialog = await screen.findByRole("dialog");
    const amount = within(dialog).getByLabelText(/^Amount/);
    await user.clear(amount);
    await user.type(amount, "30000");
    expect(within(dialog).getByText("₹5,000 will stay to be paid.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: /nothing more to pay/i }));
    expect(within(dialog).getByText("₹5,000 will not be paid. The month is marked Paid.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ people: [{ type: "teacher", id: "t1", amount: 30000, final: true }] });
  });
});
