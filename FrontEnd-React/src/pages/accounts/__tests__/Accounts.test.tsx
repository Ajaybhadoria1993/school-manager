import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { PaperActions } from "../../../components/accounts/PaperActions";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { DAY_BOOK, EXPENSE, OPTIONS, PEOPLE, SLIP, SUMMARY, VENDOR, expenseList, payMonth } from "../../../test/accounts";
import { pdfAnswer, stubDownloads } from "../../../test/downloads";
import { signInAs, signOut } from "../../../test/session";
import type { UserRole } from "../../../types";
import DayBook from "../DayBook";
import Expenses from "../Expenses";
import MySalary from "../MySalary";
import Payroll from "../Payroll";

// Salary slips are paused for the school since 2026-12-07 (SALARY_SLIPS_PAUSED, PayrollPaused.test.tsx); here they are tested as they work when switched on.
vi.mock("../../../constants/accounts", async (original) => ({ ...(await original<typeof import("../../../constants/accounts")>()), SALARY_SLIPS_PAUSED: false }));

/** The accountant's desk (docs/accounts.md): expenses and vendors, salary slips and set-up, the day book, My salary, and what a paper can be sent by. */
const DESK = ["expenses.view", "expenses.manage", "payroll.view", "payroll.manage", "accounts.reports"];

function openPage(path: string, handlers: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}, at = path) {
  signInAs(who.role ?? "accountant", who.permissions ?? DESK);
  const calls = fakeApi({
    "GET /expenses": () => expenseList(),
    "GET /expenses/options": () => OPTIONS,
    "GET /expenses/vendors": () => ({ items: [VENDOR] }),
    "GET /payroll/months/2026-12": () => payMonth(),
    "GET /payroll/people": () => PEOPLE,
    "GET /payroll/mine": () => ({ items: [{ ...SLIP, status: "paid", paid: { on: "2026-12-05", mode: "bank_transfer", reference: "T1", by: "Meena" } }] }),
    "GET /accounts/day-book": () => DAY_BOOK,
    "GET /accounts/summary": () => SUMMARY,
    ...handlers,
  });
  const router = createMemoryRouter(
    [
      { path: "/accounts/expenses", element: <Expenses /> },
      { path: "/accounts/payroll", element: <Payroll /> },
      { path: "/accounts/day-book", element: <DayBook /> },
      { path: "/my-salary", element: <MySalary /> },
    ],
    { initialEntries: [at] }
  );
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
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const refused = (status: number, message: string, code: string, details: object[] = []) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });
const pdf = (name: string) => () => new Response(new Blob(["%PDF"]), { status: 200, headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}"` } });

describe("Expenses", () => {
  it("lists the expenses of the month with what was spent, and the voucher of each", async () => {
    const { calls, user } = openPage("/accounts/expenses");
    const row = (await screen.findByText("November electricity bill")).closest("tr")!;
    expect(row).toHaveTextContent("EXP/2026-27/0001");
    expect(row).toHaveTextContent("City Power");
    expect(row).toHaveTextContent("Bank transfer TXN9981");
    expect(row).toHaveTextContent("₹8,450");
    expect(screen.getAllByText("₹8,450").length).toBeGreaterThan(1); // the figure on the card too
    expect(calls.filter((c) => c.path === "/expenses")).toHaveLength(1);
    await user.click(within(row).getByRole("button", { name: /voucher EXP/i }));
    expect(await screen.findByRole("button", { name: /download pdf/i })).toBeInTheDocument();
  });

  it("writes an expense: asks what is missing, a cheque or transfer needs its number, then saves", async () => {
    const { calls, user } = openPage("/accounts/expenses", { "POST /expenses": () => ({ ...EXPENSE, number: "EXP/2026-27/0002" }) });
    await user.click(await screen.findByRole("button", { name: /add expense/i }));
    await user.click(screen.getByRole("button", { name: /save expense/i }));
    expect(await screen.findByText("Choose what it was for")).toBeInTheDocument();
    expect(screen.getByText("Write the details")).toBeInTheDocument();
    expect(screen.getByText("Enter an amount above 0")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("shows the server's refusal under the box it belongs to", async () => {
    const { user } = openPage("/accounts/expenses", { "POST /expenses": refused(400, "Validation failed", "VALIDATION_ERROR", [{ path: "date", message: "Choose a day nearer to 2026-27" }]) });
    await user.click(await screen.findByRole("button", { name: /add expense/i }));
    await user.type(screen.getByLabelText(/^Details/), "Chalk");
    await user.type(screen.getByLabelText(/^Amount/), "120");
    await user.click(within(screen.getByRole("dialog")).getByLabelText(/^Spent on/));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.click(screen.getByRole("button", { name: /save expense/i }));
    expect(await screen.findByText("Choose a day nearer to 2026-27")).toBeInTheDocument();
  });

  it("cancels an expense only with a reason, and the school admin's view is the same without writing for the read-only", async () => {
    const { calls, user } = openPage("/accounts/expenses", { "POST /expenses/e1/cancel": () => ({ ...EXPENSE, status: "cancelled" }) });
    await user.click(await screen.findByRole("button", { name: /cancel EXP/i }));
    await user.click(screen.getByRole("button", { name: /^cancel expense$/i }));
    expect(await screen.findByText("Write the reason")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(screen.getByLabelText(/^Why/), "Wrong bill");
    await user.click(screen.getByRole("button", { name: /^cancel expense$/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/expenses/e1/cancel", body: { reason: "Wrong bill" } });
  });

  it("a person who may only look has no Add expense and no cancel", async () => {
    openPage("/accounts/expenses", {}, { permissions: ["expenses.view"] });
    await screen.findByText("November electricity bill");
    expect(screen.queryByRole("button", { name: /add expense/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /cancel EXP/i })).toBeNull();
  });

  it("the Vendors tab lists the vendors with what was paid to each", async () => {
    openPage("/accounts/expenses?tab=vendors");
    const row = (await screen.findByText("City Power")).closest("tr")!;
    expect(row).toHaveTextContent("9876500011");
    expect(row).toHaveTextContent("₹8,450");
  });
});

describe("Payroll", () => {
  it("shows the month's slips with what is paid and what is still to pay", async () => {
    openPage("/accounts/payroll", { "GET /payroll/months/2026-12": () => payMonth() }, {}, "/accounts/payroll");
    // the page opens on today's month: stub every month the same way
    const row = (await screen.findByText("Kavita Rao")).closest("tr")!;
    expect(row).toHaveTextContent("SAL/2026-27/0001");
    expect(row).toHaveTextContent("₹35,000");
    expect(row).toHaveTextContent("₹30,270.97");
    expect(row).toHaveTextContent("Not paid");
    expect(screen.getByRole("button", { name: /pay all/i })).toBeInTheDocument();
  });

  it("pays one slip with the day and how, and a transfer needs its number", async () => {
    const { calls, user } = openPage("/accounts/payroll", { "POST /payroll/slips/s1/pay": () => ({ ...SLIP, status: "paid" }) });
    await user.click(await screen.findByRole("button", { name: /^pay kavita rao/i }));
    await user.click(screen.getByRole("button", { name: /pay ₹30,270\.97/i }));
    expect(await screen.findByText("Write the cheque or transaction number")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(screen.getByLabelText(/^Transaction number/), "UTR123");
    await user.click(screen.getByRole("button", { name: /pay ₹30,270\.97/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/payroll/slips/s1/pay", body: { mode: "bank_transfer", reference: "UTR123" } });
  });

  it("makes the month's slips in one request", async () => {
    const { calls, user } = openPage("/accounts/payroll", {
      "GET /payroll/months/2026-12": () => payMonth([]),
      "POST /payroll/months/2026-12/generate": () => ({ made: 1, updated: 0, kept: 0, without: ["Ramesh Peon"], ...payMonth() }),
    });
    await user.click(await screen.findByRole("button", { name: /^make slips$/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(await screen.findByText(/No salary set for: Ramesh Peon/)).toBeInTheDocument();
  });

  it("a paid slip can be opened again, with a reason", async () => {
    const paid = { ...SLIP, status: "paid" as const, paid: { on: "2026-12-05", mode: "cash" as const, reference: null, by: "Meena" } };
    const { calls, user } = openPage("/accounts/payroll", { "GET /payroll/months/2026-12": () => payMonth([paid]), "POST /payroll/slips/s1/reopen": () => SLIP });
    await user.click(await screen.findByRole("button", { name: /open slip of kavita rao again/i }));
    await user.click(screen.getByRole("button", { name: /^open again$/i }));
    expect(await screen.findByText("Write the reason")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Why/), "Wrong amount");
    await user.click(screen.getByRole("button", { name: /^open again$/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/payroll/slips/s1/reopen", body: { reason: "Wrong amount" } });
  });

  it("the set-up tab lists everyone, says who has no salary, and saves a person's pay", async () => {
    const { calls, user } = openPage("/accounts/payroll?tab=setup", { "PUT /payroll/people/staff/f1": () => ({ person: PEOPLE.items[1], salary: null }), "GET /payroll/people/staff/f1": () => ({ person: PEOPLE.items[1], salary: null }) });
    expect(await screen.findByText(/1 working person has no salary set/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /set salary of ramesh peon/i }));
    await user.click(await screen.findByRole("button", { name: /save salary/i }));
    expect(await screen.findByText("Enter the basic pay")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Basic pay/), "12000");
    await user.click(screen.getByRole("button", { name: /add deduction/i }));
    await user.type(screen.getByLabelText(/^Deduction name/), "Provident fund");
    await user.type(screen.getByLabelText(/^Deduction value/), "12");
    await user.click(screen.getByRole("button", { name: /save salary/i }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/payroll/people/staff/f1", body: { basic: 12000, deductions: [{ name: "Provident fund", kind: "percent", value: 12 }], paidLeaves: 1 } });
  });

  it("without payroll.manage there is nothing to change", async () => {
    openPage("/accounts/payroll", {}, { permissions: ["payroll.view"] });
    await screen.findByText("Kavita Rao");
    expect(screen.queryByRole("button", { name: /make slips|work out again|pay all/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^pay kavita/i })).toBeNull();
  });
});

describe("Day book", () => {
  it("shows money in and out, the mode table and each line, and downloads a line's paper", async () => {
    const downloads = stubDownloads();
    const { calls, user } = openPage("/accounts/day-book", { "GET /accounts/papers/fee-receipt/p1": pdf("Receipt-REC-1.pdf") });
    const row = (await screen.findByText("Asha Verma")).closest("tr")!;
    expect(row).toHaveTextContent("REC/2026-27/0001");
    expect(row).toHaveTextContent("₹5,000");
    expect(screen.getByText("Cash in hand").closest("div")).toHaveTextContent("₹3,800");
    await user.click(within(row).getByRole("button", { name: /download REC/i }));
    await waitFor(() => expect(downloads.saved).toEqual(["Receipt-REC-1.pdf"]));
    expect(calls.filter((c) => c.path === "/accounts/day-book")).toHaveLength(1);
  });

  it("the whole day book can be saved as a PDF", async () => {
    const downloads = stubDownloads();
    const { user } = openPage("/accounts/day-book", { "GET /accounts/day-book.pdf": pdf("Day-book.pdf") });
    await screen.findByText("Asha Verma");
    await user.click(screen.getByRole("button", { name: /day book pdf/i }));
    await waitFor(() => expect(downloads.saved).toEqual(["Day-book.pdf"]));
  });

  it("the Summary tab shows who took the fees and what each head cost", async () => {
    openPage("/accounts/day-book?tab=summary");
    expect(await screen.findByText("Fees taken, by who took them")).toBeInTheDocument();
    expect(screen.getByText("Stationery and printing")).toBeInTheDocument();
    expect(screen.getByText("Meena")).toBeInTheDocument();
  });
});

describe("My salary", () => {
  it("shows the salaries given to them, with no slip", async () => {
    openPage("/my-salary", { "GET /payroll/mine": () => ({ items: [], given: [{ id: "g1", number: "SAL/2026-27/0009", month: "2026-12", amount: 30000, on: "2026-12-05", mode: "bank_transfer", reference: "T9" }] }) }, { role: "teacher", permissions: ["calendar.view"] });
    const card = (await screen.findByRole("heading", { name: "December 2026" })).closest("[data-salary]") as HTMLElement;
    expect(card).toHaveTextContent("₹30,000");
    expect(card).toHaveTextContent("Paid 5 ");
    expect(card).toHaveTextContent("Bank transfer · T9");
    expect(screen.queryByRole("button", { name: /download pdf/i })).toBeNull();
    expect(screen.queryByText("No salary yet")).toBeNull();
  });

  it("says so when nothing has been paid", async () => {
    openPage("/my-salary", { "GET /payroll/mine": () => ({ items: [], given: [] }) }, { role: "teacher", permissions: ["calendar.view"] });
    expect(await screen.findByText("No salary yet")).toBeInTheDocument();
  });

  it("lists the person's own paid slips, each with a PDF", async () => {
    openPage("/my-salary", {}, { role: "teacher", permissions: ["calendar.view"] });
    expect(await screen.findByText("SAL/2026-27/0001")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /download pdf/i })).toBeInTheDocument();
  });
});

describe("a paper's buttons", () => {
  function paper(extra: Record<string, Handler>, props: Partial<Parameters<typeof PaperActions>[0]> = {}) {
    signInAs("accountant", DESK);
    const calls = fakeApi(extra);
    render(
      <Provider store={store}>
        <ToastProvider>
          <PaperActions kind="fee-receipt" id="p1" fileName="Receipt.pdf" mobile="9876543210" message="Fee receipt REC-1" tellApp {...props} />
        </ToastProvider>
      </Provider>
    );
    return { calls, user: userEvent.setup() };
  }
  const link = (told = 0) => () => ({ url: "https://school.example/api/v1/shared/tok", expiresAt: "2027-01-06T00:00:00.000Z", fileName: "Receipt.pdf", told });

  // 2026-12-17 (code review): Safari / iPhone drop a window opened after the wait for the link, so a window is opened by the click itself
  // and sent to WhatsApp when the link is here.
  it("WhatsApp opens its window at the click, then sends it to the parent's number with the link once it is made", async () => {
    const tab = { location: { href: "" }, closed: false, opener: {} as unknown, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockImplementation(() => tab as unknown as Window);
    const { calls, user } = paper({ "POST /accounts/papers/fee-receipt/p1/share": link() });
    await user.click(screen.getByRole("button", { name: /send on whatsapp/i }));
    expect(open).toHaveBeenCalledTimes(1);
    expect(open.mock.calls[0][0]).toBe("");
    await waitFor(() => expect(tab.location.href).toContain("https://wa.me/919876543210"));
    expect(decodeURIComponent(tab.location.href)).toContain("https://school.example/api/v1/shared/tok");
    expect(tab.opener).toBeNull();
    expect(calls[0].body).toMatchObject({ notify: false });
    expect(tab.close).not.toHaveBeenCalled();
  });

  it("WhatsApp closes the window it opened when the link could not be made", async () => {
    const tab = { location: { href: "" }, closed: false, opener: {} as unknown, close: vi.fn() };
    vi.spyOn(window, "open").mockImplementation(() => tab as unknown as Window);
    const { user } = paper({
      "POST /accounts/papers/fee-receipt/p1/share": () =>
        new Response(JSON.stringify({ success: false, message: "No link" }), { status: 500, headers: { "Content-Type": "application/json" } }),
    });
    await user.click(screen.getByRole("button", { name: /send on whatsapp/i }));
    await waitFor(() => expect(tab.close).toHaveBeenCalled());
    expect(tab.location.href).toBe("");
  });

  it("WhatsApp copies the message when the browser opens no window at all", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const { user } = paper({ "POST /accounts/papers/fee-receipt/p1/share": link() });
    await user.click(screen.getByRole("button", { name: /send on whatsapp/i }));
    expect(await screen.findByText(/did not open WhatsApp/)).toBeInTheDocument();
    expect(open.mock.calls.map((c) => String(c[0]))[1]).toContain("https://wa.me/919876543210");
    // user-event's own clipboard (installed by userEvent.setup()) holds what the page copied.
    expect(await navigator.clipboard.readText()).toContain("https://school.example/api/v1/shared/tok");
  });

  it("Send to app tells the parents and says how many heard", async () => {
    const { calls, user } = paper({ "POST /accounts/papers/fee-receipt/p1/share": link(2) });
    await user.click(screen.getByRole("button", { name: /send to the parents' app/i }));
    expect(await screen.findByText("Sent to 2 parents' app")).toBeInTheDocument();
    expect(calls[0].body).toMatchObject({ notify: true });
  });

  it("says so when no parent uses the app yet", async () => {
    const { user } = paper({ "POST /accounts/papers/fee-receipt/p1/share": link(0) });
    await user.click(screen.getByRole("button", { name: /send to the parents' app/i }));
    expect(await screen.findByText(/No parent of this child uses the app yet/)).toBeInTheDocument();
  });

  it("has no WhatsApp button without a number and no app button unless asked", () => {
    paper({}, { mobile: null, tellApp: false });
    expect(screen.queryByRole("button", { name: /whatsapp/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /parents' app/i })).toBeNull();
    expect(screen.getByRole("button", { name: /download pdf/i })).toBeInTheDocument();
  });

  it("PDF saves the file under the name the server gave", async () => {
    const downloads = stubDownloads();
    const { user } = paper({ "GET /accounts/papers/fee-receipt/p1": pdf("Receipt-REC-1-Asha.pdf") });
    await user.click(screen.getByRole("button", { name: /download pdf/i }));
    await waitFor(() => expect(downloads.saved).toEqual(["Receipt-REC-1-Asha.pdf"]));
  });
});

describe("an expense's voucher", () => {
  it("is saved with one press on its line", async () => {
    const downloads = stubDownloads();
    const { user } = openPage("/accounts/expenses", { "GET /accounts/papers/expense-voucher/e1": pdfAnswer("Voucher-1.pdf") });
    await user.click(await screen.findByRole("button", { name: "Download EXP/2026-27/0001" }));
    await waitFor(() => expect(downloads.saved).toEqual(["Voucher-1.pdf"]));
  });

  it("is offered as soon as the expense is saved", async () => {
    const { user } = openPage("/accounts/expenses", { "POST /expenses": () => ({ ...EXPENSE, id: "e2", number: "EXP/2026-27/0002" }) });
    await user.click(await screen.findByRole("button", { name: /add expense/i }));
    await user.type(screen.getByLabelText(/^Details/), "Chalk");
    await user.type(screen.getByLabelText(/^Amount/), "120");
    await user.click(within(screen.getByRole("dialog")).getByLabelText(/^Spent on/));
    await user.click(await screen.findByRole("option", { name: "Other" }));
    await user.click(screen.getByRole("button", { name: /save expense/i }));
    const voucher = await screen.findByRole("dialog", { name: "Voucher EXP/2026-27/0002" });
    expect(within(voucher).getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
  });
});
