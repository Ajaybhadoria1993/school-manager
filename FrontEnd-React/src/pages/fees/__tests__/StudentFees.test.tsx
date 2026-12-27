import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { pdfAnswer, stubDownloads } from "../../../test/downloads";
import { fakeApi, spreadsheet, type Call, type Handler } from "../../../test/fakeApi";
import { ACCOUNT, CLASS_LIST, LIST, line, payment } from "../../../test/feeAccounts";
import { signInAs, signOut } from "../../../test/session";
import type { CheckedUploadRow, FeeAccount, UploadRead, UserRole } from "../../../types";
import StudentAccountPage from "../StudentAccount";
import StudentFeesPage from "../StudentFees";
import UploadPaidFeesPage from "../UploadPaidFees";

const YEARS = [{ id: "y1", name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: "active", activatedAt: null }];
const calls = { current: [] as Call[] };
const sent = (method: string, path: string) => calls.current.filter((c) => c.method === method && c.path === path);
const changes = () => calls.current.filter((c) => c.method !== "GET");
const refuse = (status: number, message: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, message, details }), { status, headers: { "Content-Type": "application/json" } });
const answer = (data: unknown) => () => data;
/** The key a Collect fee window sends with its payment. */
const KEY = /^[0-9a-f-]{36}$/;

function open(at: string, handlers: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  calls.current = fakeApi({
    "GET /fees/students": (_b, q) => (q.get("classId") || q.get("q") || q.get("show") ? CLASS_LIST : LIST),
    "GET /fees/students/s1": () => ACCOUNT,
    "GET /academics/academic-years": () => YEARS,
    ...handlers,
  });
  const router = createMemoryRouter(
    [
      { path: "/fees/students", element: <StudentFeesPage /> },
      { path: "/fees/students/upload", element: <UploadPaidFeesPage /> },
      { path: "/fees/students/:studentId", element: <StudentAccountPage /> },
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
  return { user: userEvent.setup(), router };
}

type User = ReturnType<typeof userEvent.setup>;
const card = (label: string) => within(screen.getByRole("region", { name: "Summary" })).getByText(label).closest("div")!.parentElement!;
const dialogNamed = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));
/** The top of the page has no Collect fee: the first fee still owed has its own, which starts with everything owed up to it. */
const collectFee = async (user: User) => user.click((await screen.findAllByRole("button", { name: /^Collect fee for / }))[0]);
const pick = async (user: User, box: string, option: string) => {
  await user.click(screen.getByLabelText(box));
  await user.click(await screen.findByRole("option", { name: option }));
};

let print: ReturnType<typeof vi.fn>;
beforeEach(() => {
  print = vi.fn();
  window.print = print as unknown as typeof window.print;
});
afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("Fees > Student fees", () => {
  it("shows the school's totals, today's collection and every class, asking once", async () => {
    open("/fees/students");
    await screen.findByRole("region", { name: "Fees by class" });
    expect(card("Total fee")).toHaveTextContent(/₹40,000.*2 students/);
    expect(card("Paid")).toHaveTextContent("₹25,000");
    expect(card("Still to pay")).toHaveTextContent(/₹15,000.*₹10,000 to pay now.*₹700 earlier years/);
    expect(card("Collected today")).toHaveTextContent("₹2,500");
    // A card per class (2026-12-07, owner), not a table: students, still to pay, how much is paid, total, paid, to pay now.
    expect(screen.queryByRole("table", { name: "Fees by class" })).not.toBeInTheDocument();
    const five = within(screen.getByRole("region", { name: "Fees by class" })).getByRole("article", { name: "Class 5" });
    expect(five).toHaveTextContent(/2 students.*Still to pay₹15,000.*63% paid.*Total fee₹40,000.*Paid₹25,000.*To pay now₹10,000/);
    expect(sent("GET", "/fees/students")).toHaveLength(1);
  });

  it("opens a class's students with their parents, a WhatsApp reminder for those who owe, and their account", async () => {
    const { user, router } = open("/fees/students", { "POST /fees/students/s1/remind": () => ({ mobile: "9876543210" }) });
    await user.click(await screen.findByRole("button", { name: "Open Class 5" }));
    const table = within(await screen.findByRole("table", { name: "Students" }));
    expect(sent("GET", "/fees/students").at(-1)!.query).toBe("?classId=c5");
    expect(table.getByRole("row", { name: /Ravi Kumar/ })).toHaveTextContent(/Suresh Kumar.*9876543210.*₹15,000.*\+ ₹700 earlier.*₹10,000/);
    await user.click(table.getByRole("button", { name: "Remind Ravi Kumar's parent on WhatsApp" }));
    const ask = await screen.findByRole("dialog", { name: "Send on WhatsApp?" });
    // A click on the window's words is not a click on the row under it.
    await user.click(within(ask).getByText(/A fee reminder for Ravi Kumar will be sent/));
    expect(router.state.location.pathname).toBe("/fees/students");
    expect(sent("POST", "/fees/students/s1/remind")).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Send" }));
    expect(await screen.findByText("Fee reminder for Ravi Kumar sent on WhatsApp to 9876543210")).toBeInTheDocument();
    expect(sent("POST", "/fees/students/s1/remind")).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(table.queryByRole("button", { name: "Remind Sita Rao's parent on WhatsApp" })).not.toBeInTheDocument();
    // 2026-12-07, owner: no Open button; the row opens the account (the name is its link, for the keyboard).
    expect(table.queryByRole("button", { name: "Open Ravi Kumar" })).not.toBeInTheDocument();
    expect(table.getByRole("link", { name: "Ravi Kumar" })).toHaveAttribute("href", "/fees/students/s1");
    await user.click(within(table.getByRole("row", { name: /Ravi Kumar/ })).getByText("Suresh Kumar"));
    expect(router.state.location.pathname).toBe("/fees/students/s1");
  });

  it("a click on the row's WhatsApp, Collect fee or tick does not open the account by itself", async () => {
    const { user, router } = open("/fees/students?class=c5", { "PUT /fees/students/type": () => ({ changed: 1 }) });
    const table = within(await screen.findByRole("table", { name: "Students" }));
    await user.click(table.getByLabelText("Choose Ravi Kumar"));
    expect(router.state.location.pathname).toBe("/fees/students");
    await user.click(table.getByRole("button", { name: "Collect fee of Ravi Kumar" }));
    expect(router.state.location.pathname).toBe("/fees/students/s1");
    // Collect fee opens the account with its payment window (the page takes ?pay=1 off the address once it has opened it).
    expect(await screen.findByRole("dialog", { name: /Collect fee: Ravi Kumar/ })).toBeInTheDocument();
  });

  it("filters and searches, asking the server once when the typing stops", async () => {
    const { user } = open("/fees/students");
    await screen.findByRole("region", { name: "Fees by class" });
    await pick(user, "Show", "Fee due");
    await screen.findByRole("table", { name: "Students" });
    expect(sent("GET", "/fees/students").at(-1)!.query).toBe("?show=due");
    await user.type(screen.getByLabelText("Search students"), "ravi");
    await waitFor(() => expect(sent("GET", "/fees/students").at(-1)!.query).toBe("?show=due&q=ravi"));
    expect(sent("GET", "/fees/students")).toHaveLength(3);
  });

  it("marks the chosen students old or new", async () => {
    const { user } = open("/fees/students?class=c5", { "PUT /fees/students/type": () => ({ changed: 1 }) });
    await screen.findByRole("table", { name: "Students" });
    await user.click(screen.getByLabelText("Choose Ravi Kumar"));
    await user.click(within(screen.getByRole("region", { name: "Chosen students" })).getByRole("button", { name: "Mark old" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/type")).toHaveLength(1));
    expect(sent("PUT", "/fees/students/type")[0].body).toEqual({ studentIds: ["s1"], type: "old" });
    expect(await screen.findByText("1 student marked old")).toBeInTheDocument();
  });

  it("gives someone who only takes payments no choosing of new and old, and no Upload paid fees button (2026-12-07, owner: removed)", async () => {
    open("/fees/students?class=c5", {}, { role: "receptionist", permissions: ["fees.view", "fees.collect"] });
    await screen.findByRole("table", { name: "Students" });
    expect(screen.queryByRole("link", { name: "Upload paid fees" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Choose Ravi Kumar")).not.toBeInTheDocument();
  });

  it("Collect fee on a student who owes opens their fees with the payment window open", async () => {
    const { user, router } = open("/fees/students?class=c5");
    const table = within(await screen.findByRole("table", { name: "Students" }));
    await user.click(table.getByRole("button", { name: "Collect fee of Ravi Kumar" }));
    expect(router.state.location.pathname).toBe("/fees/students/s1");
    expect(await screen.findByRole("dialog", { name: "Collect fee: Ravi Kumar" })).toBeInTheDocument();
    // The address forgets it: a reload does not open the window again.
    expect(router.state.location.search).toBe("");
  });

  it("gives Collect fee only to someone who takes payments", async () => {
    open("/fees/students?class=c5", {}, { role: "accountant", permissions: ["fees.view", "fees.manage"] });
    await screen.findByRole("table", { name: "Students" });
    expect(screen.queryByRole("button", { name: /^Collect fee of/ })).not.toBeInTheDocument();
  });

  it("gives no Collect fee on a student who owes nothing", async () => {
    const paid = { ...CLASS_LIST, items: CLASS_LIST.items!.map((r) => ({ ...r, due: 0, dueNow: 0, previousDue: 0 })) };
    open("/fees/students?class=c5", { "GET /fees/students": () => paid });
    await screen.findByRole("table", { name: "Students" });
    expect(screen.queryByRole("button", { name: /^Collect fee of/ })).not.toBeInTheDocument();
  });
});

describe("a student's fee account", () => {
  const paid: FeeAccount = {
    ...ACCOUNT,
    totals: { ...ACCOUNT.totals, paid: 15000, due: 5000, dueNow: 0, late: 0 },
    payments: [...ACCOUNT.payments, payment("p2", "2026-2027/0002", 10000, { lines: [{ name: "Instalment 1 of 2", amount: 10000, off: 0, left: 0 }] })],
  };

  it("shows what is owed, every fee and the receipts", async () => {
    open("/fees/students/s1");
    expect(await screen.findByRole("heading", { name: "Ravi Kumar" })).toBeInTheDocument();
    expect(card("Total fee")).toHaveTextContent("₹20,000");
    expect(card("Still to pay")).toHaveTextContent(/₹15,000.*₹5,000 later in the year/);
    expect(card("To pay now")).toHaveTextContent(/₹10,000.*₹10,000 of it late/);
    const fees = within(screen.getByRole("table", { name: "Fees" }));
    expect(fees.getByRole("row", { name: /Instalment 1 of 2/ })).toHaveTextContent(/10 Apr 2026.*₹10,000.*Late/);
    expect(fees.getByRole("row", { name: /Admission fee/ })).toHaveTextContent("Paid");
    expect(within(screen.getByRole("table", { name: "Receipts" })).getByRole("row", { name: /0001/ })).toHaveTextContent(/2 Nov 2026.*Cash.*₹5,000.*Asha Verma/);
    expect(screen.getByRole("button", { name: "Remind on WhatsApp" })).toBeInTheDocument();
  });

  describe("a part payment (2026-12-07, owner): kept on record, the rest asked again with the next instalment", () => {
    // Instalment 1 of ₹2,500 had ₹1,500 paid and is late; instalment 2 is due today; instalment 3 comes later.
    const PART: FeeAccount = {
      ...ACCOUNT,
      lines: [
        line("l1", "Admission fee", "2026-04-05", 5000, { kind: "admission", paid: 5000, due: 0, status: "paid" }),
        line("l2", "Instalment 1 of 3", "2026-07-10", 2500, { paid: 1500, due: 1000, status: "late" }),
        line("l3", "Instalment 2 of 3", "2026-11-28", 2500, { status: "due" }),
        line("l4", "Instalment 3 of 3", "2027-01-10", 2500, { status: "upcoming" }),
      ],
      totals: { total: 12500, discount: 0, paid: 6500, due: 6000, dueNow: 3500, late: 1000, refunded: 0, received: 6500, advance: 0, pending: 0 },
    };
    // `pay`: opens the Collect fee window at once (?pay=1), as the Student fees list does; the page has no Collect fee at the top any more.
    const openPart = (pay = false) => open(`/fees/students/s1${pay ? "?pay=1" : ""}`, { "GET /fees/students/s1": () => PART });

    it("the page says what is paid, what is left and what is to be paid now, in the cards and the fees table only", async () => {
      openPart();
      await screen.findByRole("heading", { name: "Ravi Kumar" });
      expect(card("Paid")).toHaveTextContent("₹6,500");
      expect(card("Still to pay")).toHaveTextContent(/₹6,000.*₹2,500 later in the year/);
      expect(card("To pay now")).toHaveTextContent(/₹3,500.*₹1,000 of it late/);
      // 2026-12-07, owner: the separate To pay now box repeated the table, so it is gone; the table's own rows take the fee.
      expect(screen.queryByRole("region", { name: "To pay now" })).not.toBeInTheDocument();
      const fees = within(screen.getByRole("table", { name: "Fees" }));
      expect(fees.getByRole("row", { name: /Instalment 1 of 3/ })).toHaveTextContent(/₹1,500.*₹1,000.*Late.*Part paid.*Collect fee/);
      expect(fees.getByRole("row", { name: /Instalment 2 of 3/ })).toHaveTextContent(/Due.*Collect fee/);
      // An upcoming fee can be paid before its day too (2026-12-07, owner).
      expect(fees.getByRole("row", { name: /Instalment 3 of 3/ })).toHaveTextContent(/Upcoming.*Collect fee/);
      expect(fees.getByRole("row", { name: /Instalment 3 of 3/ })).not.toHaveTextContent("Part paid");
      expect(fees.getByRole("row", { name: /Admission fee/ })).not.toHaveTextContent("Collect fee");
    });

    it("a row's own Collect fee opens the payment with what pays everything owed up to it, the admission fee first", async () => {
      const withAdmission: FeeAccount = {
        ...PART,
        lines: [line("l1", "Admission fee", "2026-11-20", 5000, { kind: "admission", status: "late" }), ...PART.lines.slice(1)],
        totals: { ...PART.totals, paid: 1500, due: 11000, dueNow: 8500, late: 6000 },
      };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => withAdmission });
      const fees = within(await screen.findByRole("table", { name: "Fees" }));
      await user.click(fees.getByRole("button", { name: "Collect fee for Admission fee" }));
      expect((await dialogNamed("Collect fee: Ravi Kumar")).getByLabelText("Amount*")).toHaveValue(5000);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      // The instalment left from before and the one due now are paid together, after the admission fee.
      await user.click(fees.getByRole("button", { name: "Collect fee for Instalment 1 of 3" }));
      expect((await dialogNamed("Collect fee: Ravi Kumar")).getByLabelText("Amount*")).toHaveValue(6000);
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      await user.click(fees.getByRole("button", { name: "Collect fee for Instalment 2 of 3" }));
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      expect(dialog.getByLabelText("Amount*")).toHaveValue(8500);
      expect(within(dialog.getByRole("region", { name: "After this payment" })).getAllByRole("row")[1]).toHaveTextContent("Admission fee₹5,000₹0₹5,000₹0");
      await user.click(screen.getByRole("button", { name: "Cancel" }));
      // Before its day: everything owed up to the upcoming instalment, which is all of it.
      await user.click(fees.getByRole("button", { name: "Collect fee for Instalment 3 of 3" }));
      expect((await dialogNamed("Collect fee: Ravi Kumar")).getByLabelText("Amount*")).toHaveValue(11000);
    });

    it("an amount box takes at most six digits (2026-12-07, owner)", async () => {
      const { user } = openPart(true);
      const box = (await dialogNamed("Collect fee: Ravi Kumar")).getByLabelText("Amount*");
      await user.clear(box);
      await user.type(box, "12345678");
      expect(box).toHaveValue(123456);
    });

    it("the payment window shows the fees so far and where the money typed goes; what is short stays due", async () => {
      const { user } = openPart(true);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      const sofar = dialog.getByLabelText("Fees so far");
      expect(sofar).toHaveTextContent(/Total fee₹12,500.*Paid so far₹6,500.*Still to pay₹6,000.*To pay now₹3,500/);
      expect(within(dialog.getByRole("list", { name: "What is to be paid now" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Instalments 1 + 2 of 3Instalment 1 of 3: ₹1,000, due on 10 Jul 2026 (₹1,500 paid of ₹2,500), lateInstalment 2 of 3: ₹2,500, due on 28 Nov 2026₹3,500"]);
      // It starts with what is due now: both instalments are paid in full.
      expect(dialog.getByLabelText("Amount*")).toHaveValue(3500);
      const after = () => within(dialog.getByRole("region", { name: "After this payment" }));
      // 2026-12-22 (owner): a table of fee, paid earlier, paying now and left, not "paid in full".
      expect(after().getAllByRole("row").map((r) => r.textContent)).toEqual(["FeeAmountPaid earlierPaying nowLeft", "Instalment 1 of 3₹2,500₹1,500₹1,000₹0", "Instalment 2 of 3₹2,500₹0₹2,500₹0"]);
      expect(after().getByText("Still to pay after this: ₹2,500")).toBeInTheDocument();
      // ₹1,500 only: it clears what was left of the first and starts on the second; the rest stays due.
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "1500");
      expect(after().getAllByRole("row").slice(1).map((r) => r.textContent)).toEqual(["Instalment 1 of 3₹2,500₹1,500₹1,000₹0", "Instalment 2 of 3₹2,500₹0₹500₹2,000"]);
      expect(after().getByText("Still to pay after this: ₹4,500")).toBeInTheDocument();
      expect(after().getByText("₹2,000 of what is due now stays due. It is asked again with the next instalment.")).toBeInTheDocument();
    });
  });

  it("takes a payment, starting with what is due now, and shows its receipt to print, reading nothing again", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
    await collectFee(user);
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    expect(dialog.getByLabelText("Amount*")).toHaveValue(10000);
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    const receipt = await dialogNamed("Receipt 2026-2027/0002");
    expect(sent("POST", "/fees/students/s1/payments")[0].body).toEqual({ amount: 10000, paidOn: "2026-11-28", mode: "cash", reference: null, note: null, yearId: "y1", key: expect.stringMatching(KEY) });
    const sheet = receipt.getByRole("region", { name: "Receipt 2026-2027/0002" });
    expect(sheet).toHaveTextContent(/Sunrise Public School.*12 MG Road.*Ravi Kumar.*Instalment 1 of 2.*₹10,000.*Rupees Ten Thousand Only/);
    await user.click(receipt.getByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    await user.click(receipt.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(card("Paid")).toHaveTextContent("₹15,000"));
    // The answer of the payment went into the page: nothing was read again.
    expect(sent("GET", "/fees/students/s1")).toHaveLength(1);
  });

  it("sends the same payment key again after a failure, so the server never makes two receipts; the next payment gets a new key", async () => {
    let tries = 0;
    const { user } = open("/fees/students/s1", {
      "POST /fees/students/s1/payments": (body) => (++tries === 1 ? refuse(503, "The server is busy, try again")() : { receiptId: "p2", account: paid, body }),
    });
    await collectFee(user);
    let dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    expect(await dialog.findByText("The server is busy, try again")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    await dialogNamed("Receipt 2026-2027/0002");
    const [first, second] = sent("POST", "/fees/students/s1/payments").map((c) => (c.body as { key: string }).key);
    expect(first).toMatch(KEY);
    expect(second).toBe(first);
    // A payment made afresh is another payment: another key.
    await user.click((await screen.findAllByRole("button", { name: "Done" }))[0]);
    await collectFee(user);
    dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")).toHaveLength(3));
    expect((sent("POST", "/fees/students/s1/payments")[2].body as { key: string }).key).not.toBe(first);
  });

  it("lets only the school admin and the principal choose an earlier day; the accountant enters today", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) }, { role: "accountant", permissions: ["fees.collect"] });
    await collectFee(user);
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    expect(dialog.getByDisplayValue("Today, 28 Nov 2026")).toHaveAttribute("readonly");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ paidOn: "2026-11-28" }));
  });

  describe("money over what is owed, and cheques (2026-12-07, owner)", () => {
    // 2026-12-27 (owner): more than is owed is never refused; Save asks first in a window with a tick, and the rest is kept as advance.
    it("takes more than is owed as advance after a tick in the window Save opens, and shows where it goes", async () => {
      const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "16000");
      expect(dialog.getByRole("region", { name: "After this payment" })).toHaveTextContent(/Instalment 1 of 2₹10,000₹0₹10,000₹0.*Instalment 2 of 2₹5,000₹0₹5,000₹0.*Kept as advance₹1,000/);
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      const ask = await dialogNamed("Extra money kept as advance");
      expect(ask.getByText(/This payment of ₹16,000 is ₹1,000 more than the ₹15,000 still to pay\. The ₹1,000 stays with the school as advance\./)).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
      const save = ask.getByRole("button", { name: "Save payment" });
      expect(save).toBeDisabled();
      await user.click(ask.getByRole("checkbox", { name: "Keep ₹1,000 as advance" }));
      await user.click(save);
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 16000, advance: true }));
    });

    // 2026-12-22 (owner): the year's last fee paid short is asked about in a window, with a tick; the amount is not lost, it goes to next year.
    // The last instalment, its day already come: only then is a short payment of it asked about.
    const LAST_DUE = { ...ACCOUNT, lines: [ACCOUNT.lines[0], ACCOUNT.lines[1], line("l3", "Instalment 2 of 2", "2026-11-20", 5000, { status: "late" })] };

    it("asks before the year's last fee is paid short: a tick is needed, Cancel goes back, and nothing is saved until then", async () => {
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => LAST_DUE, "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "14000");
      await user.click(dialog.getByRole("button", { name: "Save payment" }));

      const ask = await dialogNamed("Last fee not paid in full");
      expect(ask.getByText("₹1,000 of Instalment 2 of 2 is left when this payment is taken. It stays on 2026-2027 and is added to the fees of next year as the earlier year's fee.")).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
      const save = ask.getByRole("button", { name: "Save payment" });
      expect(save).toBeDisabled();
      await user.click(ask.getByRole("checkbox", { name: "Ask the ₹1,000 in next year's fees" }));
      expect(save).toBeEnabled();
      await user.click(save);
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 14000 }));
    });

    it("a last fee still to come, paid in part, is only a part payment: nothing is asked", async () => {
      const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "14000");
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 14000 }));
      expect(screen.queryByRole("dialog", { name: "Last fee not paid in full" })).not.toBeInTheDocument();
    });

    it("Cancel in that window goes back to the payment, and a payment that leaves an earlier fee short asks nothing", async () => {
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => LAST_DUE, "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      let dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "14000");
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      await user.click((await dialogNamed("Last fee not paid in full")).getByRole("button", { name: "Cancel" }));
      dialog = await dialogNamed("Collect fee: Ravi Kumar");
      expect(dialog.getByLabelText("Amount*")).toHaveValue(14000);
      expect(changes()).toHaveLength(0);
      // The first instalment short: the last fee is untouched, so it is asked again with the next one and nothing is asked here.
      await user.clear(dialog.getByLabelText("Amount*"));
      await user.type(dialog.getByLabelText("Amount*"), "6000");
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 6000 }));
    });

    it("on a year's account another year still owes, says which fee of an earlier year is still to pay", async () => {
      open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, years: [{ id: "y1", name: "2026-2027", due: 15000 }, { id: "y0", name: "2025-2026", due: 500 }] }) });
      await screen.findByRole("heading", { name: "Ravi Kumar" });
      expect(screen.getByText("Earlier year's fee still to pay: ₹500 of 2025-2026")).toBeInTheDocument();
    });

    // 2026-12-22 (owner): an optional late fee in the Collect fee window; days late give a fee by the amount for a day, the cashier may type her own.
    it("adds a late fee to an instalment: the days late and the amount for a day make it, it can be changed, and the payment goes up by it", async () => {
      const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      expect(dialog.queryByLabelText("Per day")).not.toBeInTheDocument();
      await user.click(dialog.getByRole("switch", { name: "Add late fee" }));
      // The oldest fee that is late is chosen; 10 Apr to 28 Nov is 232 days.
      expect(dialog.getByLabelText("Late fee for")).toHaveTextContent("Instalment 1 of 2");
      expect(dialog.getByText("232 days late")).toBeInTheDocument();
      await user.type(dialog.getByLabelText("Per day"), "1");
      expect(dialog.getByLabelText("Late fee")).toHaveValue(232);
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10232);
      expect(within(dialog.getByRole("region", { name: "After this payment" })).getByText("Late fine: Instalment 1 of 2")).toBeInTheDocument();
      // Her own amount instead of the days.
      await user.clear(dialog.getByLabelText("Late fee"));
      await user.type(dialog.getByLabelText("Late fee"), "300");
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10300);
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 10300, lateFee: { lineId: "l2", amount: 300 } }));
    });

    // 2026-12-23 (owner): the amount for a day comes from the school's own late-fine rule, by itself; she may clear it and write her own.
    it("starts the late fee from the school's late-fine rule, after its days of grace, and the cashier may write her own instead", async () => {
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, lateFine: { per: "day", amount: 2, graceDays: 12, max: null } }), "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.click(dialog.getByRole("switch", { name: "Add late fee" }));
      // 232 days late, 12 of grace: 220 days at ₹2.
      expect(dialog.getByLabelText("Per day")).toHaveValue(2);
      expect(dialog.getByText("232 days late, 12 days of grace")).toBeInTheDocument();
      expect(dialog.getByLabelText("Late fee")).toHaveValue(440);
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10440);
      // Her own amount for a day.
      await user.clear(dialog.getByLabelText("Per day"));
      await user.type(dialog.getByLabelText("Per day"), "1");
      expect(dialog.getByLabelText("Late fee")).toHaveValue(220);
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10220);
    });

    it("switching the late fee off takes it out of the payment again and sends none", async () => {
      const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.click(dialog.getByRole("switch", { name: "Add late fee" }));
      await user.type(dialog.getByLabelText("Late fee"), "250");
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10250);
      await user.click(dialog.getByRole("switch", { name: "Add late fee" }));
      expect(dialog.getByLabelText("Amount*")).toHaveValue(10000);
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")).toHaveLength(1));
      expect(sent("POST", "/fees/students/s1/payments")[0].body).not.toHaveProperty("lateFee");
    });

    it("asks an amount above 0 and does not offer a fee that already has a late fine", async () => {
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, lines: [...ACCOUNT.lines, line("f1", "Late fine: Instalment 1 of 2", "2026-04-11", 100, { kind: "fine", status: "late" })].map((l) => (l.id === "l3" ? { ...l, dueDate: "2026-05-10", status: "late" as const } : l)) }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      await user.click(dialog.getByRole("switch", { name: "Add late fee" }));
      // Instalment 1 has its fine already: the next fee is offered.
      expect(dialog.getByLabelText("Late fee for")).toHaveTextContent("Instalment 2 of 2");
      await user.click(dialog.getByRole("button", { name: "Save payment" }));
      expect(dialog.getByText("Enter an amount above 0")).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
    });

    it("a cheque waits to be cleared: nothing goes on the fees until then", async () => {
      const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: ACCOUNT }) });
      await collectFee(user);
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      expect(dialog.getByRole("region", { name: "After this payment" })).toBeInTheDocument();
      await pick(user, "Paid by*", "Cheque");
      expect(dialog.getByText("Counted when you mark the cheque cleared. Until then the fees stay due.")).toBeInTheDocument();
      expect(dialog.queryByRole("region", { name: "After this payment" })).not.toBeInTheDocument();
    });

    it("calls a demand draft not cleared a demand draft, never a cheque", async () => {
      const waiting: FeeAccount = {
        ...ACCOUNT,
        totals: { ...ACCOUNT.totals, pending: 2000 },
        payments: [payment("p3", "2026-2027/0003", 2000, { mode: "dd", reference: "DD-7", status: "pending", clearance: { status: "pending", on: null, by: null }, lines: [] })],
      };
      open("/fees/students/s1", { "GET /fees/students/s1": () => waiting });
      await screen.findByRole("table", { name: "Receipts" });
      expect(card("Still to pay")).toHaveTextContent("₹2,000 by demand draft, not cleared");
    });

    it("shows a cheque not cleared, and lets the school mark it cleared or bounced with a charge", async () => {
      const waiting: FeeAccount = {
        ...ACCOUNT,
        totals: { ...ACCOUNT.totals, pending: 2000, advance: 300, received: 5300, paid: 5000 },
        payments: [
          payment("p1", "2026-2027/0001", 5300, { advance: 300 }),
          payment("p2", "2026-2027/0002", 2000, { mode: "cheque", reference: "CHQ-77", status: "pending", clearance: { status: "pending", on: null, by: null }, lines: [] }),
        ],
      };
      const { user } = open("/fees/students/s1", {
        "GET /fees/students/s1": () => waiting,
        "POST /fees/students/s1/payments/p2/clear": () => ACCOUNT,
        "POST /fees/students/s1/payments/p2/bounce": () => ACCOUNT,
      });
      const receipts = within(await screen.findByRole("table", { name: "Receipts" }));
      expect(receipts.getByRole("row", { name: /0002/ })).toHaveTextContent(/Not cleared.*Cheque.*CHQ-77.*₹2,000/);
      expect(receipts.getByRole("row", { name: /0001/ })).toHaveTextContent("₹300 advance");
      expect(receipts.queryByRole("button", { name: "Cancel receipt 2026-2027/0002" })).not.toBeInTheDocument();
      expect(card("Still to pay")).toHaveTextContent("₹2,000 by cheque, not cleared");
      expect(card("Paid")).toHaveTextContent("₹300 advance");

      await user.click(receipts.getByRole("button", { name: "Cleared: receipt 2026-2027/0002" }));
      const dialog = await dialogNamed("Cheque CHQ-77 cleared?");
      await user.click(dialog.getByRole("button", { name: "Yes, cleared" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments/p2/clear")).toHaveLength(1));
    });

    it("a bounced cheque needs a reason; the charge is optional", async () => {
      const waiting: FeeAccount = {
        ...ACCOUNT,
        totals: { ...ACCOUNT.totals, pending: 2000 },
        payments: [payment("p2", "2026-2027/0002", 2000, { mode: "dd", reference: "DD-5", status: "pending", clearance: { status: "pending", on: null, by: null }, lines: [] })],
      };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => waiting, "POST /fees/students/s1/payments/p2/bounce": () => ACCOUNT });
      await user.click(await screen.findByRole("button", { name: "Bounced: receipt 2026-2027/0002" }));
      const dialog = await dialogNamed("Demand draft DD-5 bounced?");
      await user.click(dialog.getByRole("button", { name: "Mark bounced" }));
      expect(await dialog.findByText("Say why it came back")).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
      await user.type(dialog.getByLabelText("Reason*"), "Signature does not match");
      await user.type(dialog.getByLabelText(/Bounce charge/), "300");
      await user.click(dialog.getByRole("button", { name: "Mark bounced" }));
      await waitFor(() => expect(sent("POST", "/fees/students/s1/payments/p2/bounce")[0].body).toEqual({ reason: "Signature does not match", charge: 300 }));
    });

    it("a late fine can be let go by the school with a reason; Change fees leaves it out", async () => {
      const fined: FeeAccount = {
        ...ACCOUNT,
        lines: [...ACCOUNT.lines, line("f1", "Late fine: Instalment 1 of 2", "2026-04-16", 500, { kind: "fine", status: "late" })],
        totals: { ...ACCOUNT.totals, total: 20500, due: 15500 },
      };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => fined, "PUT /fees/students/s1/fines/f1/waive": () => ACCOUNT });
      const fees = within(await screen.findByRole("table", { name: "Fees" }));
      expect(fees.queryByRole("button", { name: "Let go: Instalment 1 of 2" })).not.toBeInTheDocument();
      await user.click(fees.getByRole("button", { name: "Let go: Late fine: Instalment 1 of 2" }));
      const dialog = await dialogNamed("Let go late fine: instalment 1 of 2?");
      expect(dialog.getByText("₹500 is not asked.")).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Let it go" }));
      expect(await dialog.findByText("Say why the fine is let go")).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
      await user.type(dialog.getByLabelText(/Reason/), "Was ill");
      await user.click(dialog.getByRole("button", { name: "Let it go" }));
      await waitFor(() => expect(sent("PUT", "/fees/students/s1/fines/f1/waive")[0]?.body).toEqual({ reason: "Was ill" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      // The school's own fees are written without the fine: the server keeps it.
      await user.click(screen.getByRole("button", { name: "Change fees" }));
      const own = await dialogNamed("Fees of Ravi Kumar");
      expect(own.queryByDisplayValue("Late fine: Instalment 1 of 2")).not.toBeInTheDocument();
      expect(own.queryByText("Late fine: Instalment 1 of 2")).not.toBeInTheDocument();
    });

    it("a fee manager without fees.manage sees no Let go", async () => {
      const fined: FeeAccount = { ...ACCOUNT, lines: [...ACCOUNT.lines, line("f1", "Late fine: Instalment 1 of 2", "2026-04-16", 500, { kind: "fine", status: "late" })] };
      open("/fees/students/s1", { "GET /fees/students/s1": () => fined }, { role: "management", permissions: ["fees.view", "fees.collect"] });
      const fees = within(await screen.findByRole("table", { name: "Fees" }));
      expect(fees.getByText("Late fine: Instalment 1 of 2")).toBeInTheDocument();
      expect(fees.queryByRole("button", { name: /Let go/ })).not.toBeInTheDocument();
    });

    it("the bus fee: off until chosen, starts from the stop's fee, months from this one ticked; a month paid stays", async () => {
      const riding: FeeAccount = { ...ACCOUNT, busStop: { route: "Route 1", stop: "Arera Colony", fee: 900 } };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => riding, "PUT /fees/students/s1/bus": () => riding });
      await user.click(await screen.findByRole("button", { name: "Bus fee" }));
      let dialog = await dialogNamed("Bus fee");
      expect(dialog.getByText("Route 1 · Arera Colony · ₹900 a month")).toBeInTheDocument();
      expect(dialog.queryByLabelText(/^Fee for each month/)).not.toBeInTheDocument();
      await user.click(dialog.getByRole("switch", { name: "Bus fee" }));
      expect(dialog.getByLabelText(/^Fee for each month/)).toHaveValue(900);
      // Today is 28 Nov 2026: November to March are ticked.
      expect(dialog.getByRole("button", { name: "Oct 2026" })).toHaveAttribute("aria-pressed", "false");
      expect(dialog.getByRole("button", { name: "Nov 2026" })).toHaveAttribute("aria-pressed", "true");
      await user.click(dialog.getByRole("button", { name: "Mar 2027" }));
      expect(dialog.getByText("4 months × ₹900 = ₹3,600, each due on the 10th")).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(sent("PUT", "/fees/students/s1/bus")[0]?.body).toEqual({ bus: { way: "months", amount: 900, months: ["2026-11", "2026-12", "2027-01", "2027-02"] } }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      // Once for the year, on a day: the stop's fee for every month to start from.
      await user.click(screen.getByRole("button", { name: "Bus fee" }));
      dialog = await dialogNamed("Bus fee");
      await user.click(dialog.getByRole("switch", { name: "Bus fee" }));
      await user.click(dialog.getByRole("radio", { name: "Once for the year" }));
      expect(dialog.getByLabelText(/^Fee for the year/)).toHaveValue(10800);
      await user.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(sent("PUT", "/fees/students/s1/bus")[1]?.body).toEqual({ bus: { way: "year", amount: 10800, dueDate: "2026-11-28" } }));
    });

    it("the bus fee already on: a month paid is locked; switched off, only off is sent", async () => {
      const on: FeeAccount = {
        ...ACCOUNT,
        bus: { way: "months", amount: 900, months: ["2026-10", "2026-11"], dueDate: null },
        lines: [...ACCOUNT.lines, line("b1", "Bus fee: October 2026", "2026-10-10", 900, { kind: "bus", paid: 900, due: 0, status: "paid" }), line("b2", "Bus fee: November 2026", "2026-11-10", 900, { kind: "bus", status: "late" })],
      };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => on, "PUT /fees/students/s1/bus": () => ACCOUNT });
      await user.click(await screen.findByRole("button", { name: "Bus fee: on" }));
      const dialog = await dialogNamed("Bus fee");
      expect(dialog.getByRole("button", { name: "Oct 2026, paid" })).toBeDisabled();
      expect(dialog.getByRole("button", { name: "Nov 2026" })).toHaveAttribute("aria-pressed", "true");
      expect(dialog.getByRole("button", { name: "Dec 2026" })).toHaveAttribute("aria-pressed", "false");
      await user.click(dialog.getByRole("switch", { name: "Bus fee" }));
      expect(dialog.getByText("₹900 paid of the bus fee stays.")).toBeInTheDocument();
      await user.click(dialog.getByRole("button", { name: "Save" }));
      await waitFor(() => expect(sent("PUT", "/fees/students/s1/bus")[0]?.body).toEqual({ bus: null }));
    });

    it("a parent with two children here: the sibling is named and the sibling discount offered, written as Sibling", async () => {
      const family: FeeAccount = { ...ACCOUNT, siblings: [{ id: "s2", name: "Kabir Kumar", classLabel: "Class 2" }] };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => family, "PUT /fees/students/s1/discount": () => family });
      const strip = within(await screen.findByLabelText("Siblings"));
      expect(strip.getByRole("link", { name: "Kabir Kumar" })).toHaveAttribute("href", "/fees/students/s2");
      expect(strip.getByText(/(Class 2)/)).toBeInTheDocument();
      await user.click(strip.getByRole("button", { name: "Sibling concession" }));
      const dialog = await dialogNamed(/Concession/);
      expect(dialog.getByDisplayValue("Sibling")).toBeInTheDocument();
      expect(changes()).toHaveLength(0);
    });

    it("no sibling: no strip; a given discount hides the offer", async () => {
      open("/fees/students/s1");
      await screen.findByRole("table", { name: "Fees" });
      expect(screen.queryByLabelText("Siblings")).not.toBeInTheDocument();
      cleanup();
      const given: FeeAccount = { ...ACCOUNT, siblings: [{ id: "s2", name: "Kabir Kumar", classLabel: null }], discount: { mode: "amount", value: 500, on: "total", of: null, reason: "Sibling", amount: 500, by: "Asha Verma", at: "2026-11-28T06:00:00.000Z" } };
      open("/fees/students/s1", { "GET /fees/students/s1": () => given });
      expect(within(await screen.findByLabelText("Siblings")).queryByRole("button", { name: "Sibling concession" })).not.toBeInTheDocument();
    });

    it("a child of the school's teacher: shown, and the staff discount offered, written as Staff child", async () => {
      const ward: FeeAccount = { ...ACCOUNT, staffWard: { personId: "t1", kind: "teacher", name: "Ramesh Sharma", relation: "child" } };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => ward });
      const strip = within(await screen.findByLabelText("School staff family"));
      expect(strip.getByText("Child of Ramesh Sharma (teacher)")).toBeInTheDocument();
      await user.click(strip.getByRole("button", { name: "Staff concession" }));
      const dialog = await dialogNamed(/Concession/);
      expect(dialog.getByDisplayValue("Staff child")).toBeInTheDocument();
    });

    it("offers Take advance when nothing is owed", async () => {
      const done: FeeAccount = { ...ACCOUNT, totals: { ...ACCOUNT.totals, paid: 20000, received: 20000, due: 0, dueNow: 0, late: 0 } };
      const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => done });
      await user.click(await screen.findByRole("button", { name: "Take advance" }));
      const dialog = await dialogNamed("Collect fee: Ravi Kumar");
      expect(dialog.getByLabelText("Amount*")).toHaveValue(null);
      await user.type(dialog.getByLabelText("Amount*"), "500");
      expect(dialog.getByRole("region", { name: "After this payment" })).toHaveTextContent(/Kept as advance₹500/);
    });
  });

  it("asks before keeping more than is owed, and shows the server's reason", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": refuse(400, "Validation failed", [{ path: "amount", message: "The amount is more than the ₹50 still to pay" }]) });
    await collectFee(user);
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.clear(dialog.getByLabelText("Amount*"));
    await user.type(dialog.getByLabelText("Amount*"), "20000");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    const ask = await dialogNamed("Extra money kept as advance");
    expect(changes()).toHaveLength(0);
    await user.click(ask.getByRole("button", { name: "Cancel" }));
    const back = await dialogNamed("Collect fee: Ravi Kumar");
    await user.clear(back.getByLabelText("Amount*"));
    await user.type(back.getByLabelText("Amount*"), "100");
    await user.click(back.getByRole("button", { name: "Save payment" }));
    expect(await back.findByText("The amount is more than the ₹50 still to pay")).toBeInTheDocument();
  });

  it("offers the discount for paying the yearly fee at once", async () => {
    const offered = { ...ACCOUNT, onceOffer: { percent: 10, lastDay: "2026-12-31", yearly: 15000, off: 1500, pay: 13500 } };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": answer(offered), "POST /fees/students/s1/payments": () => ({ receiptId: "p1", account: offered }) });
    await collectFee(user);
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.click(dialog.getByRole("switch", { name: /Whole yearly fee at once/ }));
    expect(dialog.getByLabelText("Amount*")).toHaveValue(13500);
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 13500, once: true }));
  });

  // 2026-12-22 (owner): the top Collect fee is replaced by one receipt for everything paid: each fee with its amount, paid and left, and the totals.
  it("has a Total receipt at the top instead of Collect fee: every fee with what is paid and left, the receipts and the totals", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "Total receipt" }));
    expect(screen.queryByRole("button", { name: "Collect fee" })).not.toBeInTheDocument();
    const paper = (await dialogNamed("Total receipt")).getByRole("region", { name: "Total receipt of Ravi Kumar" });
    const rows = within(paper).getAllByRole("row").map((r) => r.textContent);
    expect(rows).toEqual(["FeeAmountPaidLeft", "Admission fee₹5,000₹5,000₹0", "Instalment 1 of 2₹10,000₹0₹10,000", "Instalment 2 of 2₹5,000₹0₹5,000", "Total₹20,000₹5,000₹15,000", "Receipt no.DatePaid byAmount", expect.stringMatching(/^2026-2027\/0001/), "Receipt no.FeePaidLeft on the fee", "2026-2027/0001Admission fee₹5,000₹0"]);
    // The window already says Total receipt: the paper shows its own title only when printed.
    expect(within(paper).getByText("Total receipt")).toHaveClass("hidden");
    expect(paper).toHaveTextContent("Paid so far: ₹5,000");
    expect(paper).toHaveTextContent("Still to pay: ₹15,000");
    // Like the bill: a PDF to download and send, not only Print.
    expect(within(screen.getByRole("dialog", { name: "Total receipt" })).getByRole("button", { name: /Download/ })).toBeInTheDocument();
  });

  it("has no To pay now card when nothing is to be paid now", async () => {
    open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, totals: { ...ACCOUNT.totals, dueNow: 0, late: 0 } }) });
    await screen.findByRole("heading", { name: "Ravi Kumar" });
    expect(within(screen.getByRole("region", { name: "Summary" })).queryByText("To pay now")).not.toBeInTheDocument();
    expect(screen.queryByText("Nothing due today")).not.toBeInTheDocument();
  });

  it("the fee bill says To pay now only when something is to be paid now", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "Fee bill" }));
    expect(within(await screen.findByRole("region", { name: "Fee bill of Ravi Kumar" })).getByText("To pay now: ₹10,000")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, totals: { ...ACCOUNT.totals, dueNow: 0, late: 0 } }) });
    await user.click((await screen.findAllByRole("button", { name: "Fee bill" })).at(-1)!);
    expect(within((await screen.findAllByRole("region", { name: "Fee bill of Ravi Kumar" })).at(-1)!).queryByText(/To pay now/)).not.toBeInTheDocument();
  });

  it("a receipt does not say no further amount is due while an earlier year still owes", async () => {
    const closed = payment("p1", "2026-2027/0001", 5000, { after: { paid: 20000, due: 0, advance: 0, now: 0, next: null } });
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, payments: [closed], years: [{ id: "y1", name: "2026-2027", due: 0 }, { id: "y0", name: "2025-2026", due: 500 }] }) });
    await user.click(await screen.findByRole("button", { name: "Receipt 2026-2027/0001" }));
    const sheet = (await dialogNamed("Receipt 2026-2027/0001")).getByRole("region", { name: "Receipt 2026-2027/0001" });
    expect(sheet).toHaveTextContent("Also to pay for 2025-2026: ₹500");
    expect(sheet).not.toHaveTextContent("No further amount is due");
  });

  it("tells the school who put a late fee on by hand, on the fee itself", async () => {
    open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, lines: [...ACCOUNT.lines, line("f1", "Late fine: Instalment 1 of 2", "2026-04-11", 120, { kind: "fine", status: "late", addedBy: "Asha Verma" })] }) });
    const fees = within(await screen.findByRole("table", { name: "Fees" }));
    expect(fees.getByRole("row", { name: /Late fine: Instalment 1 of 2/ })).toHaveTextContent("Added by Asha Verma");
    expect(fees.getByRole("row", { name: /Instalment 2 of 2/ })).not.toHaveTextContent("Added by");
  });

  it("has no Total receipt while nothing is paid", async () => {
    open("/fees/students/s1", { "GET /fees/students/s1": () => ({ ...ACCOUNT, payments: [] }) });
    await screen.findByRole("heading", { name: "Ravi Kumar" });
    expect(screen.queryByRole("button", { name: "Total receipt" })).not.toBeInTheDocument();
  });

  it("cancels a receipt only with a reason, and shows it crossed out", async () => {
    const cancelled = { ...ACCOUNT, payments: [payment("p1", "2026-2027/0001", 5000, { status: "cancelled", cancelled: { at: "2026-11-28T06:00:00.000Z", by: "Asha Verma", reason: "Wrong student" } })] };
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments/p1/cancel": answer(cancelled) });
    await user.click(await screen.findByRole("button", { name: "Cancel receipt 2026-2027/0001" }));
    const dialog = await dialogNamed("Cancel receipt 2026-2027/0001?");
    await user.click(dialog.getByRole("button", { name: "Cancel receipt" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("Say why it is cancelled");
    await user.type(dialog.getByLabelText("Reason*"), "Wrong student");
    await user.click(dialog.getByRole("button", { name: "Cancel receipt" }));
    expect(await screen.findByText("Wrong student")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel receipt 2026-2027/0001" })).not.toBeInTheDocument();
    expect(sent("POST", "/fees/students/s1/payments/p1/cancel")[0].body).toEqual({ reason: "Wrong student" });
  });

  it("fills the reason of a cancelled receipt with one click", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments/p1/cancel": answer(ACCOUNT) });
    await user.click(await screen.findByRole("button", { name: "Cancel receipt 2026-2027/0001" }));
    const dialog = await dialogNamed("Cancel receipt 2026-2027/0001?");
    for (const reason of ["Wrong amount", "Wrong student", "Made twice", "Money not received"]) expect(dialog.getByRole("button", { name: reason })).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Made twice" }));
    expect(dialog.getByLabelText("Reason*")).toHaveValue("Made twice");
    await user.click(dialog.getByRole("button", { name: "Cancel receipt" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/payments/p1/cancel")[0]?.body).toEqual({ reason: "Made twice" }));
  });

  // 2026-12-27 (owner): the discount is the Concession, on the fees ticked (or Overall); a percent is the same on each fee ticked.
  const HEADS = [
    { key: "yearly:tuition fee", name: "Tuition fee", kind: "yearly", amount: 15000, share: 1 },
    { key: "fee:admission fee", name: "Admission fee", kind: "admission", amount: 5000, share: null },
  ];

  it("gives a concession on the fees ticked, with a reason", async () => {
    const withHeads = { ...ACCOUNT, concessionHeads: HEADS };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => withHeads, "PUT /fees/students/s1/discount": answer(withHeads) });
    await user.click(await screen.findByRole("button", { name: "Concession" }));
    const dialog = await dialogNamed("Concession: Ravi Kumar");
    await user.type(dialog.getByLabelText("Percent off*"), "10");
    await user.click(dialog.getByRole("button", { name: "Save concession" }));
    expect(dialog.getByText("Choose the fees the concession is on")).toBeInTheDocument();
    expect(dialog.getByText("Say why the concession is given")).toBeInTheDocument();
    await user.click(within(dialog.getByRole("listitem", { name: "Tuition fee" })).getByRole("checkbox"));
    await user.type(dialog.getByLabelText("Reason*"), "Sibling");
    await user.click(dialog.getByRole("button", { name: "Save concession" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/discount")[0]?.body).toEqual({ mode: "percent", value: 10, on: "total", reason: "Sibling", parts: [{ key: "yearly:tuition fee" }] }));
  });

  it("once something is paid, asks if the discount is of what is left or of the whole yearly fee, and shows it instalment by instalment (2026-12-07, owner)", async () => {
    const part = { ...ACCOUNT, concessionHeads: HEADS, lines: ACCOUNT.lines.map((l) => (l.id === "l2" ? { ...l, paid: 4000, due: 6000 } : l)) };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => part, "PUT /fees/students/s1/discount": answer(part) });
    await user.click(await screen.findByRole("button", { name: "Concession" }));
    const dialog = await dialogNamed("Concession: Ravi Kumar");
    await user.click(within(dialog.getByRole("listitem", { name: "Tuition fee" })).getByRole("checkbox"));
    expect(dialog.getByRole("radio", { name: "What is left: ₹11,000" })).toBeChecked();
    await user.type(dialog.getByLabelText("Percent off*"), "10");
    const after = within(dialog.getByRole("region", { name: "After the concession" }));
    expect(dialog.getByRole("region", { name: "After the concession" })).toHaveTextContent("Fees chosen₹15,000Paid₹4,000Left to pay₹11,000Concession- ₹1,100Left after concession₹9,900");
    expect(after.getByRole("listitem", { name: "Instalment 1 of 2" })).toHaveTextContent("₹6,000 - ₹733 = ₹5,267");
    expect(after.getByRole("listitem", { name: "Instalment 2 of 2" })).toHaveTextContent("₹5,000 - ₹367 = ₹4,633");
    await user.click(dialog.getByRole("radio", { name: "Whole yearly fee: ₹15,000" }));
    expect(after.getByRole("listitem", { name: "Instalment 1 of 2" })).toHaveTextContent("₹6,000 - ₹1,000 = ₹5,000");
    expect(after.getByRole("listitem", { name: "Instalment 2 of 2" })).toHaveTextContent("₹5,000 - ₹500 = ₹4,500");
    await user.type(dialog.getByLabelText("Reason*"), "Sibling");
    await user.click(dialog.getByRole("button", { name: "Save concession" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/discount")[0]?.body).toEqual({ mode: "percent", value: 10, on: "total", reason: "Sibling", parts: [{ key: "yearly:tuition fee" }] }));
  });

  it("changes the student's own fees: a paid one is locked, a new one is added", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/lines": answer({ ...ACCOUNT, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    // 2026-12-07, owner: what is paid cannot be changed or removed: it is shown, with no box and no bin.
    const paidRow = dialog.getByRole("listitem", { name: "Admission fee, paid, cannot be changed" });
    expect(paidRow).toHaveTextContent(/Admission fee.*Paid.*5 Apr 2026.*₹5,000/);
    expect(dialog.queryByLabelText("Fee name 1")).not.toBeInTheDocument();
    expect(dialog.queryByLabelText("Amount 1")).not.toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Remove fee 1" })).not.toBeInTheDocument();
    expect(dialog.getByLabelText("Amount 2")).toBeEnabled();
    await user.click(dialog.getByRole("button", { name: "Remove fee 3" }));
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await user.type(dialog.getByLabelText("Fee name 3"), "Lab fee");
    await user.type(dialog.getByLabelText("Amount 3"), "400");
    await user.click(dialog.getByRole("button", { name: "Save fees" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/lines")).toHaveLength(1));
    expect((sent("PUT", "/fees/students/s1/lines")[0].body as { lines: object[] }).lines).toEqual([
      { id: "l1", name: "Admission fee", dueDate: "2026-04-05", amount: 5000 },
      { id: "l2", name: "Instalment 1 of 2", dueDate: "2026-04-10", amount: 10000 },
      { name: "Lab fee", dueDate: "2026-11-28", amount: 400 },
    ]);
    // Back to the class fees: inside Change fees and How it is paid, not a button of the page (2026-12-07, owner).
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Use class fees" })).not.toBeInTheDocument();
  });

  it("brings the class fees back from inside Change fees or How it is paid, for a student with fees of their own", async () => {
    const own = { ...ACCOUNT, custom: true };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => own, "DELETE /fees/students/s1/lines": answer({ ...ACCOUNT, custom: false }) });
    await user.click(await screen.findByRole("button", { name: "How it is paid" }));
    expect((await dialogNamed("How Ravi Kumar pays the yearly fee")).getByRole("button", { name: "Use class fees" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    await user.click((await dialogNamed("Fees of Ravi Kumar")).getByRole("button", { name: "Use class fees" }));
    const confirm = await dialogNamed("Use the class fees for Ravi Kumar?");
    await user.click(confirm.getByRole("button", { name: "Use class fees" }));
    await waitFor(() => expect(sent("DELETE", "/fees/students/s1/lines")).toHaveLength(1));
  });

  it("offers no way back to the class fees for a student who has the class fees", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    expect((await dialogNamed("Fees of Ravi Kumar")).queryByRole("button", { name: "Use class fees" })).not.toBeInTheDocument();
  });

  it("locks a fee paid in part too, and still sends it as it is", async () => {
    const part = { ...ACCOUNT, lines: ACCOUNT.lines.map((l) => (l.id === "l2" ? { ...l, paid: 4000, due: 6000 } : l)) };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => part, "PUT /fees/students/s1/lines": answer({ ...part, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    expect(dialog.getByRole("listitem", { name: "Instalment 1 of 2, paid, cannot be changed" })).toHaveTextContent("Part paid: ₹4,000");
    expect(dialog.queryByLabelText("Amount 2")).not.toBeInTheDocument();
    await user.clear(dialog.getByLabelText("Amount 3"));
    await user.type(dialog.getByLabelText("Amount 3"), "6000");
    await user.click(dialog.getByRole("button", { name: "Save fees" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/lines")).toHaveLength(1));
    expect((sent("PUT", "/fees/students/s1/lines")[0].body as { lines: object[] }).lines).toEqual([
      { id: "l1", name: "Admission fee", dueDate: "2026-04-05", amount: 5000 },
      { id: "l2", name: "Instalment 1 of 2", dueDate: "2026-04-10", amount: 10000 },
      { id: "l3", name: "Instalment 2 of 2", dueDate: "2027-01-10", amount: 6000 },
    ]);
  });

  // 2026-12-27 (owner): a part-paid instalment keeps only what is paid on it; its rest is placed again with the unpaid ones.
  it("lets the school choose how one student pays the yearly fee, once or in instalments; a part paid keeps what is on it (2026-12-07, owner)", async () => {
    const part = { ...ACCOUNT, lines: ACCOUNT.lines.map((l) => (l.id === "l2" ? { ...l, paid: 4000, due: 6000 } : l)) };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => part, "PUT /fees/students/s1/plan": answer({ ...part, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "How it is paid" }));
    const dialog = await dialogNamed("How Ravi Kumar pays the yearly fee");
    expect(dialog.getByRole("listitem", { name: "Instalment 1 of 2, paid, cannot be changed" })).toHaveTextContent("₹4,000Paid");
    // The student's own days are no way of the list: Custom, with what is left of the yearly fee (₹6,000 of instalment 1 too).
    expect(dialog.getByRole("radio", { name: "Custom" })).toBeChecked();
    expect(dialog.getAllByLabelText(/^Amount of instalment/).map((box) => (box as HTMLInputElement).value)).toEqual(["6000", "5000"]);
    await user.click(dialog.getByRole("radio", { name: "Every 3 months" }));
    expect(dialog.getAllByLabelText(/^Amount of instalment/).map((box) => (box as HTMLInputElement).value)).toEqual(["3666", "3666", "3668"]);
    await user.click(dialog.getByRole("button", { name: "Save instalments" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/plan")).toHaveLength(1));
    expect(sent("PUT", "/fees/students/s1/plan")[0].body).toEqual({
      type: "quarterly",
      instalments: [
        { dueDate: "2026-07-10", amount: 3666 },
        { dueDate: "2026-10-10", amount: 3666 },
        { dueDate: "2027-01-10", amount: 3668 },
      ],
    });
    expect(await screen.findByText("Instalments saved")).toBeInTheDocument();
  });

  it("asks for the whole of what is left of the yearly fee before saving the way it is paid", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "How it is paid" }));
    const dialog = await dialogNamed("How Ravi Kumar pays the yearly fee");
    await user.click(dialog.getByRole("radio", { name: "Once" }));
    expect(dialog.getByLabelText("Amount of instalment 1")).toHaveValue(15000);
    await user.clear(dialog.getByLabelText("Amount of instalment 1"));
    await user.type(dialog.getByLabelText("Amount of instalment 1"), "10000");
    expect(dialog.getByText("₹5,000 still to place")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save instalments" }));
    expect(dialog.getByText("The instalments add up to ₹10,000, but ₹15,000 of the yearly fee is to be placed")).toBeInTheDocument();
    expect(sent("PUT", "/fees/students/s1/plan")).toHaveLength(0);
  });

  it("offers fee names to search and pick in a new row, leaving out the ones another row has", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/lines": answer({ ...ACCOUNT, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    // The new row's list opens by itself, with the usual names and the class's own (Uniform), but not a name already in a row.
    expect(await screen.findByRole("option", { name: "Library fee" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Uniform" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Admission fee" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /^Instalment/ })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText("Fee name 4", { selector: "input" }), "libr");
    await waitFor(() => expect(screen.queryByRole("option", { name: "Uniform" })).not.toBeInTheDocument());
    await user.click(screen.getByRole("option", { name: "Library fee" }));
    expect(screen.getByLabelText("Fee name 4", { selector: "input" })).toHaveValue("Library fee");
    await user.type(dialog.getByLabelText("Amount 4"), "250");
    await user.click(dialog.getByRole("button", { name: "Save fees" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/lines")).toHaveLength(1));
    expect((sent("PUT", "/fees/students/s1/lines")[0].body as { lines: object[] }).lines.at(-1)).toEqual({ name: "Library fee", dueDate: "2026-11-28", amount: 250 });
  });

  // 2026-12-13, owner: the button says Add fees while there is none; the bus fee is the Bus fee button's, not a name to pick here.
  it("says Add fees while the student has none, and does not offer the bus fee as a name", async () => {
    const empty: FeeAccount = { ...ACCOUNT, lines: [line("b1", "Bus fee for the year", "2026-11-30", 2500, { kind: "bus" })] };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": () => empty });
    await user.click(await screen.findByRole("button", { name: "Add fees" }));
    expect(screen.queryByRole("button", { name: "Change fees" })).not.toBeInTheDocument();
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    expect(await screen.findByRole("option", { name: "Library fee" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /bus fee/i })).not.toBeInTheDocument();
  });

  it("adds a fee name that is in no list, from the row that says so, and keeps it", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/lines": answer({ ...ACCOUNT, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    const box = screen.getByLabelText("Fee name 4", { selector: "input" });
    await user.type(box, "Robotics club");
    await user.click(await screen.findByRole("option", { name: "Add “Robotics club”" }));
    expect(box).toHaveValue("Robotics club");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    // Coming back to the box, closing its list with Escape and leaving again does not lose the name, nor offer to add it twice.
    await user.click(dialog.getByLabelText("Amount 4"));
    await user.click(box);
    expect(await screen.findByRole("option", { name: "Library fee" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Add “Robotics club”" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("listbox")).not.toBeInTheDocument());
    expect(box).toHaveValue("Robotics club");
    await user.type(dialog.getByLabelText("Amount 4"), "900");
    await user.click(dialog.getByRole("button", { name: "Save fees" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/lines")).toHaveLength(1));
    expect((sent("PUT", "/fees/students/s1/lines")[0].body as { lines: object[] }).lines.at(-1)).toEqual({ name: "Robotics club", dueDate: "2026-11-28", amount: 900 });
  });

  it("keeps a typed fee name when the box is left without picking anything", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    const box = screen.getByLabelText("Fee name 4", { selector: "input" });
    await user.type(box, "Lab");
    await user.click(dialog.getByLabelText("Amount 4"));
    expect(box).toHaveValue("Lab");
  });

  it("takes an optional fee, and marks the student old", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/optional": answer(ACCOUNT), "PUT /fees/students/type": () => ({ changed: 1 }) });
    await user.click(await screen.findByRole("button", { name: "Optional fees" }));
    const dialog = await dialogNamed("Optional fees: Ravi Kumar");
    await user.click(dialog.getByLabelText("Uniform"));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/optional")[0]?.body).toEqual({ itemIds: ["u"] }));
    await pick(user, "New or old student", "Old student");
    await waitFor(() => expect(sent("PUT", "/fees/students/type")[0]?.body).toEqual({ studentIds: ["s1"], type: "old" }));
  });

  it("sets the final fees of a student who left, and records money given back", async () => {
    const left: FeeAccount = { ...ACCOUNT, student: { ...ACCOUNT.student, status: "inactive" } };
    const { user } = open("/fees/students/s1", {
      "GET /fees/students/s1": answer(left),
      "POST /fees/students/s1/settle": answer({ ...left, settlement: { total: 7000, note: "Left in July", by: "Asha Verma", at: "2026-11-28T06:00:00.000Z" } }),
      "POST /fees/students/s1/refunds": answer(left),
    });
    await user.click(await screen.findByRole("button", { name: "Set final fees" }));
    const settle = await dialogNamed("Final fees: Ravi Kumar");
    await user.clear(settle.getByLabelText("Total fee to take*"));
    await user.type(settle.getByLabelText("Total fee to take*"), "4000");
    await user.click(settle.getByRole("button", { name: "Save final fees" }));
    expect(settle.getByText("The total cannot be less than the ₹5,000 already paid")).toBeInTheDocument();
    await user.clear(settle.getByLabelText("Total fee to take*"));
    await user.type(settle.getByLabelText("Total fee to take*"), "7000");
    await user.type(settle.getByLabelText("Note*"), "Left in July");
    await user.click(settle.getByRole("button", { name: "Save final fees" }));
    expect(await screen.findByText("Final fees ₹7,000, set by Asha Verma: Left in July")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Give money back" }));
    const back = await dialogNamed("Give money back: Ravi Kumar");
    await user.type(back.getByLabelText("Amount*"), "2000");
    await user.type(back.getByLabelText("What is given back*"), "Caution money");
    await user.click(back.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/refunds")[0]?.body).toEqual({ amount: 2000, paidOn: "2026-11-28", mode: "cash", reference: null, note: "Caution money", yearId: "y1" }));
  });

  it("prints the fee bill", async () => {
    const { user } = open("/fees/students/s1");
    await user.click(await screen.findByRole("button", { name: "Fee bill" }));
    const dialog = await dialogNamed("Fee bill");
    expect(dialog.getByRole("region", { name: "Fee bill of Ravi Kumar" })).toHaveTextContent(/Sunrise Public School.*Instalment 2 of 2.*To pay now: ₹10,000.*2026-2027\/0001/);
  });

  it("an earlier year only takes payments", async () => {
    const old: FeeAccount = {
      ...ACCOUNT,
      year: { id: "y0", name: "2025-2026", status: "closed", startDate: "2025-04-01", endDate: "2026-03-31" },
      years: [
        { id: "y1", name: "2026-2027", due: 0 },
        { id: "y0", name: "2025-2026", due: 15000 },
      ],
      lines: [line("o1", "Yearly fee", "2025-04-10", 20000, { paid: 5000, due: 15000, status: "late" })],
    };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": (_b, q) => (q.get("yearId") === "y0" ? old : { ...ACCOUNT, years: old.years }) });
    await user.click(await screen.findByRole("button", { name: /2025-2026/ }));
    expect(await screen.findByText("2025-2026 is over: payments can still be added to it.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Collect fee for Yearly fee" })).toBeInTheDocument();
    for (const name of ["Change fees", "Discount", "Optional fees"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("only takes payments for someone who may not change fees, and changes nothing for someone who may only look", async () => {
    open("/fees/students/s1", {}, { role: "receptionist", permissions: ["fees.view", "fees.collect"] });
    await screen.findByRole("heading", { name: "Ravi Kumar" });
    expect(screen.getByRole("button", { name: "Collect fee for Instalment 1 of 2" })).toBeInTheDocument();
    for (const name of ["Change fees", "Discount", "Cancel receipt 2026-2027/0001"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  // 2026-12-07, owner chose "sirf dekhna" for the vice principal and the director: the account, from the student's page, to look at only.
  it("whoever may only look sees the fees and the receipts, and takes, sends or changes nothing", async () => {
    open("/fees/students/s1", {}, { role: "staff", permissions: ["calendar.view", "fees.view"] });
    expect(await screen.findByRole("heading", { name: "Ravi Kumar" })).toBeInTheDocument();
    expect(card("Still to pay")).toHaveTextContent("₹15,000");
    expect(within(screen.getByRole("table", { name: "Receipts" })).getByRole("row", { name: /0001/ })).toBeInTheDocument();
    for (const name of ["Collect fee", "Take advance", "Change fees", "Discount", "Bus fee", "Cancel receipt 2026-2027/0001"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "WhatsApp" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Students" })).toHaveAttribute("href", "/school/students");
    await userEvent.setup().click(screen.getByRole("button", { name: "Fee bill" }));
    expect(await screen.findByRole("dialog", { name: "Fee bill" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /WhatsApp|Download|Send/ })).not.toBeInTheDocument();
    expect(changes()).toHaveLength(0);
  });

  it("says when there is nothing to show", async () => {
    open("/fees/students/s9", { "GET /fees/students/s9": refuse(404, "This student has no fees for that year") });
    expect(await screen.findByText("This student has no fees for that year")).toBeInTheDocument();
  });
});

describe("Fees > Upload paid fees", () => {
  const checked = (n: number, over: Partial<CheckedUploadRow> = {}): CheckedUploadRow => ({
    row: n,
    admissionNumber: "ADM-2026-0001",
    studentId: "s1",
    name: "Ravi Kumar",
    classLabel: "Class 5",
    amount: 500,
    paidOn: "2026-11-02",
    mode: "cash",
    reference: null,
    note: null,
    status: "ready",
    problem: null,
    raw: { row: n, admissionNumber: "ADM-2026-0001", amount: "500", paidOn: "02-11-2026", mode: "", reference: "", note: "" },
    ...over,
  });
  const read: UploadRead = { fileName: "paid.xlsx", rows: [checked(2), checked(3, { status: "problem", problem: "Amount must be a number above 0", amount: null })], counts: { ready: 1, already: 0, problems: 1 } };

  it("gives the sample, shows each row checked, and enters the good ones", async () => {
    const { saved } = stubDownloads();
    const { user } = open("/fees/students/upload", {
      "GET /fees/collection/template": () => spreadsheet("paid-fees-2026-2027.xlsx"),
      "POST /fees/collection/read": answer(read),
      "POST /fees/collection/import": () => ({ added: 1, skipped: 0, failed: [{ row: 3, message: "Amount must be a number above 0" }], amount: 500 }),
    });
    await user.click(screen.getByRole("button", { name: "Download sample" }));
    await waitFor(() => expect(saved).toEqual(["paid-fees-2026-2027.xlsx"]));
    await user.upload(screen.getByLabelText("Choose the filled file"), new File(["x"], "paid.xlsx"));
    const table = within(await screen.findByRole("table", { name: "Rows" }));
    expect(table.getByRole("row", { name: /^2 Ravi Kumar/ })).toHaveTextContent(/₹500.*2 Nov 2026.*Cash.*Ready/);
    expect(table.getByText("Amount must be a number above 0")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Add 1 payment" }));
    expect(await screen.findByRole("heading", { name: "1 payment added: ₹500" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Rows not added" })).toHaveTextContent("Row 3: Amount must be a number above 0");
    expect((sent("POST", "/fees/collection/import")[0].body as { rows: unknown[] }).rows).toEqual(read.rows.map((r) => r.raw));
  });

  it("refuses a file that is not a spreadsheet, and shows the server's reason", async () => {
    const { user } = open("/fees/students/upload", { "POST /fees/collection/read": refuse(400, "The file needs the columns Admission number and Amount paid. Download the sample file.") });
    const input = screen.getByLabelText("Choose the filled file");
    await user.upload(input, new File(["x"], "paid.xlsx"));
    expect(await screen.findByRole("alert")).toHaveTextContent("The file needs the columns Admission number and Amount paid.");
  });
});

// 2026-12-12, owner: every payment has a paper, and a button that downloads it.
describe("downloading the papers of a student's money", () => {
  const back = { id: "x1", number: "RF/2026-2027/A12/1", paidOn: "2026-11-28", mode: "cash" as const, reference: null, amount: 2000, note: "Caution money", fromAdvance: 0, moved: false, by: "Asha Verma", status: "valid" as const, cancelled: null };

  it("saves a receipt with one press on its line", async () => {
    const downloads = stubDownloads();
    const { user } = open("/fees/students/s1", { "GET /accounts/papers/fee-receipt/p1": pdfAnswer("Receipt-1.pdf") });
    await user.click(await screen.findByRole("button", { name: "Download 2026-2027/0001" }));
    await waitFor(() => expect(downloads.saved).toEqual(["Receipt-1.pdf"]));
  });

  it("saves the voucher of money given back, and there is none for an advance moved into a later year", async () => {
    const downloads = stubDownloads();
    const { user } = open("/fees/students/s1", {
      "GET /fees/students/s1": answer({ ...ACCOUNT, refunds: [back, { ...back, id: "x2", number: "RF/2026-2027/A12/2", moved: true }] }),
      "GET /accounts/papers/refund-voucher/x1": pdfAnswer("Refund-1.pdf"),
    });
    await user.click(await screen.findByRole("button", { name: "Download RF/2026-2027/A12/1" }));
    await waitFor(() => expect(downloads.saved).toEqual(["Refund-1.pdf"]));
    expect(screen.queryByRole("button", { name: "Download RF/2026-2027/A12/2" })).not.toBeInTheDocument();
  });

  it("opens the voucher's window as soon as money is given back", async () => {
    // Money is given back to a student who has left.
    const left: FeeAccount = { ...ACCOUNT, student: { ...ACCOUNT.student, status: "inactive" } };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": answer(left), "POST /fees/students/s1/refunds": answer({ ...left, refunds: [back] }) });
    await user.click(await screen.findByRole("button", { name: "Give money back" }));
    const give = await dialogNamed("Give money back: Ravi Kumar");
    await user.type(give.getByLabelText("Amount*"), "2000");
    await user.type(give.getByLabelText("What is given back*"), "Caution money");
    await user.click(give.getByRole("button", { name: "Save" }));
    const voucher = await dialogNamed("Voucher RF/2026-2027/A12/1");
    expect(voucher.getByRole("button", { name: "Download PDF" })).toHaveTextContent("Download");
  });
});
