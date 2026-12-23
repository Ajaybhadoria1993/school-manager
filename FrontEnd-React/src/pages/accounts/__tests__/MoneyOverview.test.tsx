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
  // 2026-12-22 (owner): a receipt says what THIS payment did and where the account stood right after it, never today's whole table.
  const PART = payment("p1", "2026-2027/0003", 3000, {
    lines: [{ name: "Instalment 1 of 3", amount: 3000, off: 0, left: 500 }],
    after: { paid: 3000, due: 7500, advance: 0, now: 500, next: { date: "2027-01-10", amount: 3500, names: ["Instalment 2 of 3"] } },
  });

  it("shows what this payment paid, what is left on that fee, and the account right after it", () => {
    // Today the account says everything is paid: the receipt must still say what it said that day.
    const paidUp = { ...ACCOUNT, totals: { ...ACCOUNT.totals, paid: 10500, due: 0 }, coming: { ...ACCOUNT.coming, due: 0, now: 0, next: null } };
    render(<ReceiptSheet account={paidUp} payment={PART} />);
    const row = screen.getByRole("row", { name: /Instalment 1 of 3/ });
    expect(row).toHaveTextContent("₹3,000");
    expect(row).toHaveTextContent("₹500");
    expect(screen.getByText("Total paid so far: ₹3,000")).toBeInTheDocument();
    expect(screen.getByText("Still to pay: ₹7,500")).toBeInTheDocument();
    expect(screen.getByText("Due now: ₹500")).toBeInTheDocument();
    expect(screen.getByText(/^Next payment: ₹3,500 by .*\(Instalment 2 of 3\)$/)).toBeInTheDocument();
    expect(screen.getByText("Powered by EduCentrex")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: /Fees of/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Advance with the school/)).not.toBeInTheDocument();
  });

  it("shows the advance a payment left, as its own line", () => {
    const over = payment("p3", "2026-2027/0005", 3000, {
      advance: 500,
      lines: [{ name: "Instalment 3 of 3", amount: 2500, off: 0, left: 0 }],
      after: { paid: 10500, due: 0, advance: 500, now: 0, next: null },
    });
    render(<ReceiptSheet account={ACCOUNT} payment={over} />);
    expect(screen.getByText("Kept as advance")).toBeInTheDocument();
    expect(screen.getByText("Advance with the school: ₹500")).toBeInTheDocument();
    expect(screen.getByText("Still to pay: ₹0")).toBeInTheDocument();
    expect(screen.getByText("No further amount is due")).toBeInTheDocument();
  });

  it("counts an earlier session still unpaid, and notes a cheque not cleared yet", () => {
    const account = {
      ...ACCOUNT,
      years: [...ACCOUNT.years, { id: "y0", name: "2025-2026", due: 3000 }],
      coming: { ...ACCOUNT.coming, cheques: [{ number: "2026-2027/0002", amount: 2000, mode: "cheque" }] },
    };
    render(<ReceiptSheet account={account} payment={PART} />);
    expect(screen.getByText("Also to pay for 2025-2026: ₹3,000")).toBeInTheDocument();
    expect(screen.getByText("Cheques not cleared yet (not counted as paid): 2026-2027/0002 ₹2,000")).toBeInTheDocument();
  });

  it("has no earlier-session or cheque line when there is none", () => {
    render(<ReceiptSheet account={ACCOUNT} payment={PART} />);
    expect(screen.queryByText(/Also to pay|not cleared/)).not.toBeInTheDocument();
  });
});
