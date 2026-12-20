import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router";
import { ReceiptSheet } from "../../../components/fees/FeeSheets";
import { ToastProvider } from "../../../components/ui/toast-context";
import { FeaturesOffContext, type FeatureKey } from "../../../features/featureFlags";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { SUMMARY } from "../../../test/accounts";
import { fakeApi } from "../../../test/fakeApi";
import { ACCOUNT, payment } from "../../../test/feeAccounts";
import { signInAs, signOut } from "../../../test/session";
import MoneyOverview from "../MoneyOverview";

const DUES = {
  year: { id: "y1", name: "2026-2027" },
  today: "2026-12-07",
  summary: { total: 100000, paid: 60000, due: 40000, dueNow: 15000, late: 9000, today: 0, students: 2, previousDue: 2500 },
  classes: [{ id: "c5", name: "Class 5", students: 2, total: 100000, paid: 60000, due: 40000, dueNow: 15000 }],
  items: null,
  count: 0,
  page: 1,
  pageSize: 20,
};

type Handlers = Parameters<typeof fakeApi>[0];

function open(permissions: string[], { off = [] as FeatureKey[], handlers = {} as Handlers } = {}) {
  signInAs("accountant", permissions);
  const calls = fakeApi({ "GET /accounts/summary": () => SUMMARY, "GET /fees/students": () => DUES, ...handlers });
  render(
    <Provider store={store}>
      <ToastProvider>
        <MemoryRouter>
          <FeaturesOffContext.Provider value={off}>
            <MoneyOverview />
          </FeaturesOffContext.Provider>
        </MemoryRouter>
      </ToastProvider>
    </Provider>
  );
  return calls;
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("Money overview", () => {
  it("shows what came in, where it went, and what parents still have to pay, class by class", async () => {
    open(["accounts.reports", "fees.collect"]);
    const went = await screen.findByRole("list", { name: "Where the money went" });
    expect(went).toHaveTextContent("Stationery and printing");
    expect(went).toHaveTextContent("₹1,200");
    expect(screen.getByRole("list", { name: "Where the money came from" })).toHaveTextContent("₹5,000");
    const table = await screen.findByRole("table", { name: "Fees by class" });
    expect(within(table).getByRole("row", { name: /Class 5/ })).toHaveTextContent("₹40,000");
    expect(screen.getByText("₹9,000 is late")).toBeInTheDocument();
  });

  it.each([
    [2500, "Nothing from this session is late"],
    [0, "Nothing is late"],
  ])("with %s still owed from earlier years says \"%s\"", async (previousDue, hint) => {
    open(["accounts.reports", "fees.manage"], { handlers: { "GET /fees/students": () => ({ ...DUES, summary: { ...DUES.summary, late: 0, previousDue } }) } });
    expect(await screen.findByText(hint)).toBeInTheDocument();
  });

  it.each([
    ["may not see fees", ["accounts.reports"], []],
    // The server refuses the fee list to someone who may only look.
    ["may only look at fees", ["accounts.reports", "fees.view"], []],
    ["has the fees feature switched off", ["accounts.reports", "fees.manage"], ["fees"]],
  ])("leaves the parents' dues out for a person who %s", async (_who, permissions, off) => {
    const calls = open(permissions, { off: off as FeatureKey[] });
    await screen.findByRole("list", { name: "Where the money went" });
    expect(screen.queryByRole("region", { name: /still to come/i })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path === "/fees/students")).toBe(false);
  });

  it("does not show the last range's totals under new dates that could not be loaded", async () => {
    let asked = 0;
    open(["accounts.reports"], {
      handlers: { "GET /accounts/summary": () => (++asked === 1 ? SUMMARY : new Response(JSON.stringify({ success: false, message: "The report is busy" }), { status: 500, headers: { "Content-Type": "application/json" } })) },
    });
    await screen.findByRole("list", { name: "Where the money went" });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "This Week" }));
    expect(await screen.findByText("The report is busy")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Where the money went" })).not.toBeInTheDocument();
  });
});

describe("the receipt on the screen", () => {
  it("shows the whole session: paid, due, what is due now and the next date", () => {
    render(<ReceiptSheet account={ACCOUNT} payment={payment("p1", "2026-2027/0001", 5000)} />);
    const fees = screen.getByRole("table", { name: "Fees of 2026-2027" });
    expect(within(fees).getByRole("row", { name: /Instalment 1 of 2/ })).toHaveTextContent("Overdue");
    expect(screen.getByText("Due now: ₹10,000")).toBeInTheDocument();
    expect(screen.getByText("Powered by EduCentrex")).toBeInTheDocument();
    expect(screen.getByText(/^Next payment: ₹5,000 by .*\(Instalment 2 of 2\)$/)).toBeInTheDocument();
    expect(screen.queryByText(/Also to pay|not cleared/)).not.toBeInTheDocument();
  });

  it("counts an earlier session still unpaid, and notes a cheque not cleared yet", () => {
    const account = {
      ...ACCOUNT,
      years: [...ACCOUNT.years, { id: "y0", name: "2025-2026", due: 3000 }],
      coming: { ...ACCOUNT.coming, due: 18000, now: 13000, cheques: [{ number: "2026-2027/0002", amount: 2000, mode: "cheque" }] },
    };
    render(<ReceiptSheet account={account} payment={payment("p1", "2026-2027/0001", 5000)} />);
    expect(screen.getByText("Also to pay for 2025-2026: ₹3,000")).toBeInTheDocument();
    expect(screen.getByText("Due now: ₹13,000")).toBeInTheDocument();
    expect(screen.getByText("Cheques not cleared yet (not counted as paid): 2026-2027/0002 ₹2,000")).toBeInTheDocument();
    expect(screen.queryByText("No further amount is due")).not.toBeInTheDocument();
  });
});
