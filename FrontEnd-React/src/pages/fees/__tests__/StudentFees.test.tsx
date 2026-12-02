import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { stubDownloads } from "../../../test/downloads";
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
    await screen.findByRole("table", { name: "Fees by class" });
    expect(card("Total fee")).toHaveTextContent(/₹40,000.*2 students/);
    expect(card("Paid")).toHaveTextContent("₹25,000");
    expect(card("Still to pay")).toHaveTextContent(/₹15,000.*₹10,000 to pay now.*₹700 earlier years/);
    expect(card("Collected today")).toHaveTextContent("₹2,500");
    const table = within(screen.getByRole("table", { name: "Fees by class" }));
    expect(table.getByRole("row", { name: /Class 5/ })).toHaveTextContent(/2.*₹40,000.*₹25,000.*₹15,000.*₹10,000/);
    expect(sent("GET", "/fees/students")).toHaveLength(1);
  });

  it("opens a class's students with their parents, a WhatsApp message for those who owe, and their account", async () => {
    const { user, router } = open("/fees/students");
    await user.click(await screen.findByRole("button", { name: "View Class 5" }));
    const table = within(await screen.findByRole("table", { name: "Students" }));
    expect(sent("GET", "/fees/students").at(-1)!.query).toBe("?classId=c5");
    expect(table.getByRole("row", { name: /Ravi Kumar/ })).toHaveTextContent(/Suresh Kumar.*9876543210.*₹15,000.*\+ ₹700 earlier.*₹10,000/);
    const link = table.getByRole("link", { name: "WhatsApp Ravi Kumar's parent" });
    expect(link.getAttribute("href")).toContain("https://wa.me/919876543210?text=");
    expect(decodeURIComponent(link.getAttribute("href")!)).toContain("fee of ₹10,700 is pending for Ravi Kumar (Class 5)");
    expect(table.queryByRole("link", { name: "WhatsApp Sita Rao's parent" })).not.toBeInTheDocument();
    await user.click(table.getByRole("button", { name: "Open Ravi Kumar" }));
    expect(router.state.location.pathname).toBe("/fees/students/s1");
  });

  it("filters and searches, asking the server once when the typing stops", async () => {
    const { user } = open("/fees/students");
    await screen.findByRole("table", { name: "Fees by class" });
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

  it("gives someone who only takes payments the upload, but no choosing of new and old", async () => {
    open("/fees/students?class=c5", {}, { role: "receptionist", permissions: ["fees.view", "fees.collect"] });
    await screen.findByRole("table", { name: "Students" });
    expect(screen.getByRole("link", { name: "Upload paid fees" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Choose Ravi Kumar")).not.toBeInTheDocument();
  });
});

describe("a student's fee account", () => {
  const paid: FeeAccount = {
    ...ACCOUNT,
    totals: { ...ACCOUNT.totals, paid: 15000, due: 5000, dueNow: 0, late: 0 },
    payments: [...ACCOUNT.payments, payment("p2", "2026-2027/0002", 10000, { lines: [{ name: "Instalment 1 of 2", amount: 10000, off: 0 }] })],
  };

  it("shows what is owed, every fee and the receipts", async () => {
    open("/fees/students/s1");
    expect(await screen.findByRole("heading", { name: "Ravi Kumar" })).toBeInTheDocument();
    expect(card("Total fee")).toHaveTextContent("₹20,000");
    expect(card("Still to pay")).toHaveTextContent(/₹15,000.*₹10,000 to pay now/);
    expect(card("Late")).toHaveTextContent("₹10,000");
    const fees = within(screen.getByRole("table", { name: "Fees" }));
    expect(fees.getByRole("row", { name: /Instalment 1 of 2/ })).toHaveTextContent(/10 Apr 2026.*₹10,000.*Late/);
    expect(fees.getByRole("row", { name: /Admission fee/ })).toHaveTextContent("Paid");
    expect(within(screen.getByRole("table", { name: "Receipts" })).getByRole("row", { name: /0001/ })).toHaveTextContent(/2 Nov 2026.*Cash.*₹5,000.*Asha Verma/);
    expect(screen.getByRole("link", { name: "WhatsApp" }).getAttribute("href")).toContain("wa.me/919876543210");
  });

  it("takes a payment, starting with what is due now, and shows its receipt to print, reading nothing again", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": () => ({ receiptId: "p2", account: paid }) });
    await user.click(await screen.findByRole("button", { name: "Collect fee" }));
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    expect(dialog.getByLabelText("Amount*")).toHaveValue(10000);
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    const receipt = await dialogNamed("Receipt 2026-2027/0002");
    expect(sent("POST", "/fees/students/s1/payments")[0].body).toEqual({ amount: 10000, paidOn: "2026-11-28", mode: "cash", reference: null, note: null, yearId: "y1" });
    const sheet = receipt.getByRole("region", { name: "Receipt 2026-2027/0002" });
    expect(sheet).toHaveTextContent(/Sunrise Public School.*12 MG Road.*Ravi Kumar.*Instalment 1 of 2.*₹10,000.*Rupees Ten Thousand Only/);
    await user.click(receipt.getByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    await user.click(receipt.getByRole("button", { name: "Done" }));
    await waitFor(() => expect(card("Paid")).toHaveTextContent("₹15,000"));
    // The answer of the payment went into the page: nothing was read again.
    expect(sent("GET", "/fees/students/s1")).toHaveLength(1);
  });

  it("will not take more than is owed, and shows the server's reason", async () => {
    const { user } = open("/fees/students/s1", { "POST /fees/students/s1/payments": refuse(400, "Validation failed", [{ path: "amount", message: "The amount is more than the ₹50 still to pay" }]) });
    await user.click(await screen.findByRole("button", { name: "Collect fee" }));
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.clear(dialog.getByLabelText("Amount*"));
    await user.type(dialog.getByLabelText("Amount*"), "20000");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    expect(dialog.getByRole("alert")).toHaveTextContent("The amount is more than the ₹15,000 still to pay");
    expect(changes()).toHaveLength(0);
    await user.clear(dialog.getByLabelText("Amount*"));
    await user.type(dialog.getByLabelText("Amount*"), "100");
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    expect(await dialog.findByText("The amount is more than the ₹50 still to pay")).toBeInTheDocument();
  });

  it("offers the discount for paying the yearly fee at once", async () => {
    const offered = { ...ACCOUNT, onceOffer: { percent: 10, lastDay: "2026-12-31", yearly: 15000, off: 1500, pay: 13500 } };
    const { user } = open("/fees/students/s1", { "GET /fees/students/s1": answer(offered), "POST /fees/students/s1/payments": () => ({ receiptId: "p1", account: offered }) });
    await user.click(await screen.findByRole("button", { name: "Collect fee" }));
    const dialog = await dialogNamed("Collect fee: Ravi Kumar");
    await user.click(dialog.getByRole("switch"));
    expect(dialog.getByLabelText("Amount*")).toHaveValue(13500);
    await user.click(dialog.getByRole("button", { name: "Save payment" }));
    await waitFor(() => expect(sent("POST", "/fees/students/s1/payments")[0].body).toMatchObject({ amount: 13500, once: true }));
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

  it("gives a discount with a reason", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/discount": answer(ACCOUNT) });
    await user.click(await screen.findByRole("button", { name: "Discount" }));
    const dialog = await dialogNamed("Discount: Ravi Kumar");
    await user.type(dialog.getByLabelText("Percent off*"), "10");
    await user.click(dialog.getByRole("button", { name: "Save discount" }));
    expect(dialog.getByText("Say why the discount is given")).toBeInTheDocument();
    await user.type(dialog.getByLabelText("Reason*"), "Sibling");
    await user.click(dialog.getByRole("button", { name: "Save discount" }));
    await waitFor(() => expect(sent("PUT", "/fees/students/s1/discount")[0]?.body).toEqual({ mode: "percent", value: 10, reason: "Sibling" }));
  });

  it("changes the student's own fees: a paid one cannot go, a new one is added", async () => {
    const { user } = open("/fees/students/s1", { "PUT /fees/students/s1/lines": answer({ ...ACCOUNT, custom: true }) });
    await user.click(await screen.findByRole("button", { name: "Change fees" }));
    const dialog = await dialogNamed("Fees of Ravi Kumar");
    expect(dialog.getByRole("button", { name: "Remove fee 1" })).toBeDisabled();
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
    expect(await screen.findByRole("button", { name: "Use class fees" })).toBeInTheDocument();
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
    expect(screen.getByRole("button", { name: "Collect fee" })).toBeInTheDocument();
    for (const name of ["Change fees", "Discount", "Optional fees"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });

  it("only takes payments for someone who may not change fees, and changes nothing for someone who may only look", async () => {
    open("/fees/students/s1", {}, { role: "receptionist", permissions: ["fees.view", "fees.collect"] });
    await screen.findByRole("heading", { name: "Ravi Kumar" });
    expect(screen.getByRole("button", { name: "Collect fee" })).toBeInTheDocument();
    for (const name of ["Change fees", "Discount", "Cancel receipt 2026-2027/0001"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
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
