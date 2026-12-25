import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { ToastProvider } from "../../../ui/toast-context";
import { allApiSlices } from "../../../../redux/api/apiRoot";
import store from "../../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../../test/fakeApi";
import { ACCOUNT, payment } from "../../../../test/feeAccounts";
import { signInAs, signOut } from "../../../../test/session";
import type { LeavingPreview, StudentDetail, UserRole } from "../../../../types";
import { TransferDialog } from "../../detail/TransferDialog";
import { DeactivateDialog } from "../DeactivateDialog";

/** A student who leaves in the middle of the session (docs/fees.md): the fee for the months studied, and two warnings while fees are due. */
const ASHA = { id: "s1", name: "Asha Verma", admissionNumber: "ADM-2026-0001" };
const KABIR = { id: "s2", name: "Kabir Rao", admissionNumber: "ADM-2026-0002" };
const MONTHS = ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03"];

type WithFees = Extract<LeavingPreview, { hasFees: true }>;
const PREVIEW: WithFees = {
  hasFees: true,
  year: { id: "y1", name: "2026-2027" },
  months: MONTHS,
  upTo: "2026-11",
  monthsCharged: 8,
  sessionMonths: 12,
  parts: [
    { name: "Yearly fee (8 of 12 months)", amount: 16000 },
    { name: "Admission fee", amount: 5000 },
    { name: "Exam fee", amount: 600 },
  ],
  suggested: 21600,
  paid: 10000,
  refunded: 0,
  currentDue: 19600,
  earlierDue: 0,
};
const OCTOBER: WithFees = { ...PREVIEW, upTo: "2026-10", monthsCharged: 7, parts: [{ name: "Yearly fee (7 of 12 months)", amount: 14000 }, ...PREVIEW.parts.slice(1)], suggested: 19600 };

const calls = { current: [] as Call[] };
const posts = () => calls.current.filter((c) => c.method === "POST");
const reads = (path: string) => calls.current.filter((c) => c.method === "GET" && c.path === path);
const refuse = (status: number, code: string, message: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, code, message, details }), { status, headers: { "Content-Type": "application/json" } });
const DONE = () => ({ deactivated: 1, skipped: 0 });

function show(node: React.ReactNode, handlers: Record<string, Handler>, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  calls.current = fakeApi(handlers);
  render(
    <Provider store={store}>
      <ToastProvider>{node}</ToastProvider>
    </Provider>
  );
  return userEvent.setup();
}
const onClose = vi.fn();
const leaving = (preview: LeavingPreview = PREVIEW, extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) =>
  show(<DeactivateDialog students={[ASHA]} onClose={onClose} />, { "GET /students/s1/leaving": (_b, q) => (q.get("upTo") === "2026-10" ? OCTOBER : preview), "POST /students/deactivate": DONE, ...extra }, who);
const dialog = async (name: string | RegExp) => within(await screen.findByRole("dialog", { name }));
const main = () => dialog("Make Asha Verma inactive?");
const fees = async () => within(await screen.findByRole("region", { name: "Fees of Asha Verma" }));

afterEach(() => {
  cleanup();
  signOut();
  vi.unstubAllGlobals();
  onClose.mockClear();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("a student who leaves: the fee window", () => {
  it("shows the fee for the months studied, the final fee filled in with it, and what is still due", async () => {
    leaving();
    const part = await fees();
    expect(part.getByRole("row", { name: /Yearly fee \(8 of 12 months\)/ })).toHaveTextContent("₹16,000");
    expect(part.getByRole("row", { name: /Admission fee/ })).toHaveTextContent("₹5,000");
    expect(part.getByLabelText("Final fee*")).toHaveValue(21600);
    expect(part.getByText("Paid").closest("div")).toHaveTextContent("₹10,000");
    expect(part.getByText("Still due").closest("div")).toHaveTextContent("₹11,600");
    expect(reads("/students/s1/leaving")).toHaveLength(1);
  });

  it("works the fee out again for another month, and the due follows a final fee the school writes", async () => {
    const user = leaving();
    const part = await fees();
    await user.click(part.getByLabelText("Fee up to"));
    await user.click(await screen.findByRole("option", { name: "October 2026" }));
    await waitFor(() => expect(screen.getByLabelText("Final fee*")).toHaveValue(19600));
    expect(reads("/students/s1/leaving").at(-1)!.query).toBe("?upTo=2026-10");
    await user.clear(screen.getByLabelText("Final fee*"));
    await user.type(screen.getByLabelText("Final fee*"), "12000");
    expect((await fees()).getByText("Still due").closest("div")).toHaveTextContent("₹2,000");
  });

  it("lets a student with nothing due go at once, with the final fee", async () => {
    const user = leaving();
    await fees();
    await user.clear(screen.getByLabelText("Final fee*"));
    await user.type(screen.getByLabelText("Final fee*"), "10000");
    await user.click((await main()).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ ids: ["s1"], finalFee: 10000, upTo: "2026-11" });
  });

  it("warns twice while fees are due, and asks the admin why before letting the student go", async () => {
    const user = leaving();
    await fees();
    await user.click((await main()).getByRole("button", { name: "Make inactive" }));
    const first = await dialog("Fees are still due");
    expect(first.getByText("Asha Verma still has ₹11,600 of fees due.")).toBeInTheDocument();
    await user.click(first.getByRole("button", { name: "Continue" }));
    const second = await dialog("Leave with ₹11,600 due?");
    await user.click(second.getByRole("button", { name: "Yes, make inactive" }));
    expect(second.getByText("Say why they leave with fees due")).toBeInTheDocument();
    expect(posts()).toHaveLength(0);
    await user.type(second.getByLabelText("Why they leave without paying*"), "Will pay later");
    await user.click(second.getByRole("button", { name: "Yes, make inactive" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(posts()).toHaveLength(1);
    expect(posts()[0].body).toEqual({ ids: ["s1"], finalFee: 21600, upTo: "2026-11", duesReason: "Will pay later" });
  });

  it("lets nobody but the school admin go on, and others cannot change the final fee", async () => {
    const user = leaving(PREVIEW, {}, { role: "receptionist", permissions: ["students.view", "students.status", "fees.view", "fees.collect"] });
    const part = await fees();
    expect(part.queryByLabelText("Final fee*")).not.toBeInTheDocument();
    expect(part.getByText("Still due").closest("div")).toHaveTextContent("₹19,600");
    await user.click((await main()).getByRole("button", { name: "Make inactive" }));
    const warning = await dialog("Fees are still due");
    expect(warning.getByText("Only the school admin can let a student leave with fees due.")).toBeInTheDocument();
    expect(warning.queryByRole("button", { name: "Continue" })).not.toBeInTheDocument();
    await user.click(warning.getByRole("button", { name: "Back" }));
    expect(await main()).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it("counts what earlier years owe", async () => {
    const user = leaving({ ...PREVIEW, paid: 21600, currentDue: 0, earlierDue: 700 });
    const part = await fees();
    expect(part.getByText("Earlier years").closest("div")).toHaveTextContent("₹700");
    await user.click((await main()).getByRole("button", { name: "Make inactive" }));
    expect((await dialog("Fees are still due")).getByText("Asha Verma still has ₹700 of fees due.")).toBeInTheDocument();
  });

  it("offers to give back what was paid over the final fee", async () => {
    const user = leaving({ ...PREVIEW, paid: 24000, currentDue: 0 });
    const part = await fees();
    expect(part.getByText("Still due").closest("div")).toHaveTextContent("₹0");
    await user.click(part.getByRole("switch", { name: "₹2,400 more is paid: give it back now" }));
    await user.click((await main()).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ ids: ["s1"], finalFee: 21600, upTo: "2026-11", refund: { mode: "cash", reference: null } });
  });

  it("takes the fee there, shows its receipt, and comes back with the new due", async () => {
    let paid = 10000;
    const user = leaving(PREVIEW, {
      "GET /students/s1/leaving": () => ({ ...PREVIEW, paid }),
      "GET /fees/students/s1": () => ACCOUNT,
      "POST /fees/students/s1/payments": () => {
        paid = 21600;
        return { receiptId: "p9", account: { ...ACCOUNT, payments: [...ACCOUNT.payments, payment("p9", "2026-2027/0009", 11600)] } };
      },
    });
    await user.click((await fees()).getByRole("button", { name: "Collect fee" }));
    const pay = await dialog("Collect fee: Ravi Kumar");
    expect(pay.getByLabelText("Amount*")).toHaveValue(11600);
    await user.click(pay.getByRole("button", { name: "Save payment" }));
    const receipt = await dialog("Receipt 2026-2027/0009");
    expect(receipt.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
    await user.click(receipt.getByRole("button", { name: "Done" }));
    await waitFor(async () => expect((await fees()).getByText("Still due").closest("div")).toHaveTextContent("₹0"));
    expect(posts().filter((c) => c.path === "/students/deactivate")).toHaveLength(0);
  });

  it("is only the old question for a student with no fees", async () => {
    const user = leaving({ hasFees: false, earlierDue: 0 });
    const box = await main();
    await waitFor(() => expect(box.getByRole("button", { name: "Make inactive" })).toBeEnabled());
    expect(screen.queryByRole("region", { name: "Fees of Asha Verma" })).not.toBeInTheDocument();
    await user.click(box.getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(posts()[0]?.body).toEqual({ ids: ["s1"] }));
  });

  it("shows the same warnings when the server says fees are due", async () => {
    let asked = 0;
    const user = leaving({ hasFees: false, earlierDue: 0 }, { "POST /students/deactivate": () => (++asked === 1 ? refuse(409, "FEES_DUE", "Asha Verma still has ₹50 of fees due.", [{ path: "duesReason", message: "x", studentId: "s1", name: "Asha Verma", due: 50 }])() : DONE()) });
    const box = await main();
    await waitFor(() => expect(box.getByRole("button", { name: "Make inactive" })).toBeEnabled());
    await user.click(box.getByRole("button", { name: "Make inactive" }));
    await user.click((await dialog("Fees are still due")).getByRole("button", { name: "Continue" }));
    const second = await dialog("Leave with ₹50 due?");
    await user.type(second.getByLabelText("Why they leave without paying*"), "Written off");
    await user.click(second.getByRole("button", { name: "Yes, make inactive" }));
    await waitFor(() => expect(posts()[1]?.body).toEqual({ ids: ["s1"], duesReason: "Written off" }));
  });

  it("names who owes how much when many are made inactive, and reads no fee before", async () => {
    let asked = 0;
    const details = [
      { path: "duesReason", message: "x", studentId: "s1", name: "Asha Verma", due: 1000 },
      { path: "duesReason", message: "x", studentId: "s2", name: "Kabir Rao", due: 2500 },
    ];
    const user = show(<DeactivateDialog students={[ASHA, KABIR]} onClose={onClose} />, { "POST /students/deactivate": () => (++asked === 1 ? refuse(409, "FEES_DUE", "2 students still have fees due.", details)() : { deactivated: 2, skipped: 0 }) });
    await user.click((await dialog("Make 2 students inactive?")).getByRole("button", { name: "Make inactive" }));
    const first = await dialog("Fees are still due");
    const list = within(first.getByRole("list", { name: "Fees due" }));
    expect(list.getByText("Asha Verma").closest("li")).toHaveTextContent("₹1,000");
    expect(list.getByText("Kabir Rao").closest("li")).toHaveTextContent("₹2,500");
    await user.click(first.getByRole("button", { name: "Continue" }));
    const second = await dialog("Leave with ₹3,500 due?");
    await user.type(second.getByLabelText("Why they leave without paying*"), "Moved away");
    await user.click(second.getByRole("button", { name: "Yes, make inactive" }));
    await waitFor(() => expect(posts()[1]?.body).toEqual({ ids: ["s1", "s2"], duesReason: "Moved away" }));
    // No fee read; the session is read again after the change (the subscription bar counts active students), which is not a fee.
    expect(calls.current.filter((c) => c.method === "GET" && c.path !== "/auth/me")).toHaveLength(0);
  });
});

describe("a transfer to another school", () => {
  const STUDENT = { ...ASHA, place: { enrolmentId: "e1", classId: "c1", className: "Class 1", sectionId: null, sectionName: null, rollNumber: null } } as unknown as StudentDetail;

  it("asks the fee only for another school, and follows the same warnings", async () => {
    const user = show(<TransferDialog student={STUDENT} onClose={onClose} />, {
      "GET /academics/structure": () => ({ academicYear: null, departments: [], classes: [] }),
      "GET /students/s1/leaving": () => PREVIEW,
      "POST /students/s1/transfer-out": () => ({ ...STUDENT, status: "inactive" }),
    });
    const box = await dialog("Transfer Asha Verma");
    expect(reads("/students/s1/leaving")).toHaveLength(0);
    await user.click(box.getByRole("radio", { name: "Another school" }));
    await fees();
    await user.type(box.getByLabelText("Name of the new school*"), "City School");
    await user.click(box.getByRole("button", { name: "Transfer student" }));
    await user.click((await dialog("Fees are still due")).getByRole("button", { name: "Continue" }));
    const second = await dialog("Leave with ₹11,600 due?");
    await user.type(second.getByLabelText("Why they leave without paying*"), "Will pay later");
    await user.click(second.getByRole("button", { name: "Yes, make inactive" }));
    await waitFor(() => expect(posts()[0]?.body).toEqual({ schoolName: "City School", finalFee: 21600, upTo: "2026-11", duesReason: "Will pay later" }));
  });
});
