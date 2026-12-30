import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ClassFees, FeeGroup, FeeItem, FeeSection, FeeStructure, UserRole } from "../../../types";
import FeeStructurePage from "../FeeStructure";

const item = (id: string, name: string, group: FeeGroup, amount: number, over: Partial<FeeItem> = {}): FeeItem => ({ id, name, group, amount, oldAmount: group === "admission" ? 0 : amount, dueDate: null, optional: false, refundable: false, sectionId: group, ...over });
const SECTIONS: FeeSection[] = [
  { id: "yearly", name: "Yearly fee", kind: "yearly" },
  { id: "plan", name: "How the yearly fee is paid", kind: "plan" },
  { id: "separate", name: "Separate fees", kind: "separate" },
  { id: "admission", name: "At admission", kind: "admission" },
];
const quarters = (each: number) => ["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"].map((dueDate) => ({ dueDate, amount: each }));
/** The instalments as the server sends them: what an old student pays beside the new one's. */
const kept = (each: number, old = each) => quarters(each).map((row) => ({ ...row, oldAmount: old }));

const CLASS_5: ClassFees = {
  id: "c5",
  name: "Class 5",
  department: "Primary",
  items: [
    item("i1", "Tuition fee", "yearly", 17000),
    item("i2", "Activity fee", "yearly", 3000),
    item("i3", "Uniform", "separate", 1500, { dueDate: "2026-04-10", optional: true }),
    item("i4", "Exam fee half yearly", "separate", 600, { dueDate: "2026-09-15" }),
    item("i5", "Exam fee annual", "separate", 600, { dueDate: "2027-02-15" }),
    item("i6", "Admission fee", "admission", 5000),
    item("i7", "Caution money", "admission", 2000, { refundable: true }),
  ],
  totals: { yearly: 20000, oldYearly: 20000, newStudent: 28200, existingStudent: 21200, optional: 1500, refundable: 2000 },
  plan: { type: "quarterly", instalments: kept(5000), total: 20000, matches: true },
  fullPay: { percent: 5, lastDay: "2026-04-30", itemIds: [], itemNames: [], off: 1000, oldOff: 1000, yearly: 19000, oldYearly: 19000, newStudent: 27200, existingStudent: 20200 },
  updatedAt: "2026-11-28T08:30:00.000Z",
  updatedBy: "KKR Admin",
  sameAs: null,
};
const EMPTY = { totals: { yearly: 0, oldYearly: 0, newStudent: 0, existingStudent: 0, optional: 0, refundable: 0 }, plan: null, fullPay: null, updatedAt: null, updatedBy: null, sameAs: null };
const CLASS_6: ClassFees = { id: "c6", name: "Class 6", department: "Primary", items: [], ...EMPTY };
const CLASS_7: ClassFees = {
  id: "c7",
  name: "Class 7",
  department: null,
  items: [item("j1", "School fee", "yearly", 1000)],
  totals: { yearly: 1000, oldYearly: 1000, newStudent: 1000, existingStudent: 1000, optional: 0, refundable: 0 },
  plan: null,
  fullPay: null,
  updatedAt: "2026-10-01T08:30:00.000Z",
  updatedBy: "Ravi",
  sameAs: null,
};
const STRUCTURE: FeeStructure = {
  year: { id: "y1", name: "2026-2027", status: "active", startDate: "2026-04-01", endDate: "2027-03-31" },
  sections: SECTIONS,
  classes: [CLASS_5, CLASS_6, CLASS_7],
  reminder: { beforeDays: 5, everyDays: 7 },
  lateFine: null,
};
const YEARS = [{ id: "y1", name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31", status: "active", activatedAt: null }];

const calls = { current: [] as Call[] };
const sent = (method: string, path: string) => calls.current.filter((c) => c.method === method && c.path === path);
const changes = () => calls.current.filter((c) => c.method !== "GET");
const refuse = (status: number, message: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, message, details }), { status, headers: { "Content-Type": "application/json" } });

function open(at = "/fees/structure?class=c5", extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  calls.current = fakeApi({ "GET /fees/structure": () => STRUCTURE, "GET /academics/academic-years": () => YEARS, ...extra });
  const router = createMemoryRouter([{ path: "/fees/structure", element: <FeeStructurePage /> }], { initialEntries: [at] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { user: userEvent.setup() };
}

type User = ReturnType<typeof userEvent.setup>;
const summary = () => screen.findByRole("region", { name: "Summary" });
/** A summary card: its label and what is written under it. */
const card = (label: string) => within(screen.getByRole("region", { name: "Summary" })).getByText(label).closest("div")!.parentElement!;
const part = (name: string) => within(screen.getByRole("region", { name }));
/** A part of a class's fees: always open (2026-12-07), what it holds said in its heading. */
const block = (name: string) => screen.getByRole("region", { name });
/** A class's card on the every-class page. */
const classCard = (name: string) => within(screen.getByRole("region", { name: "Fees of every class" })).getByRole("article", { name });
const dialogNamed = async (name: string) => within(await screen.findByRole("dialog", { name }));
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
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
});

describe("Fees > Fee structure: every class", () => {
  it("opens on every class: the filters, the summary and one card for each class", async () => {
    open("/fees/structure");
    await summary();
    const filters = within(screen.getByRole("region", { name: "Filters" }));
    expect(filters.getByLabelText("Class")).toHaveTextContent("All classes");
    expect(filters.getByLabelText("Fee type")).toHaveTextContent("All fee types");
    expect(card("Total classes")).toHaveTextContent(/3.*2 with fees set/);
    expect(card("Fee components")).toHaveTextContent("8");
    expect(card("Total annual fees")).toHaveTextContent("₹1,000 – ₹28,200");
    expect(card("Last updated")).toHaveTextContent(/28 Nov 2026.*by KKR Admin/);

    expect(screen.queryByRole("table", { name: "Fees of every class" })).not.toBeInTheDocument();
    // In the order of a class's page: at admission, the yearly fee and how it is paid, the separate fees, then the total.
    expect(classCard("Class 5")).toHaveTextContent(/At admission₹7,000.*Yearly feeEvery 3 months₹20,000.*Separate fees₹1,200.*Total₹28,200/);
    expect(classCard("Class 5")).not.toHaveTextContent("₹21,200");
    expect(within(classCard("Class 5")).getByRole("button", { name: "View Class 5" })).toHaveTextContent("View fees");
    expect(classCard("Class 6")).toHaveTextContent("Not set");
    expect(within(classCard("Class 6")).getByRole("button", { name: "View Class 6" })).toHaveTextContent("Set fees");
    expect(calls.current.filter((c) => c.path === "/fees/structure")).toHaveLength(1);
  });

  it("has the summary cards first and the filters under them, as the Students page does", async () => {
    open("/fees/structure");
    const cards = await summary();
    const filters = screen.getByRole("region", { name: "Filters" });
    expect(cards.compareDocumentPosition(filters) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a class's filters and buttons are on one line, with no separate Add fee button", async () => {
    open();
    await summary();
    const line = within(screen.getByRole("region", { name: "Filters" }));
    for (const name of ["Previous class", "Next class", "Reset", "Copy to classes", "Edit sections"]) expect(line.getByRole("button", { name })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add fee" })).not.toBeInTheDocument();
    // The class is named in its box; its heading is only for a screen reader.
    expect(screen.getByRole("heading", { name: "Class 5", level: 2 })).toHaveClass("sr-only");
  });

  it("the arrows beside Class step to the class before and after", async () => {
    const { user } = open("/fees/structure");
    await summary();
    expect(screen.getByRole("button", { name: "Previous class" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next class" }));
    expect(await screen.findByRole("heading", { name: "Class 5", level: 2 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next class" }));
    expect(await screen.findByRole("heading", { name: "Class 6", level: 2 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Previous class" }));
    await user.click(screen.getByRole("button", { name: "Previous class" }));
    expect(await screen.findByRole("region", { name: "Fees of every class" })).toBeInTheDocument();
  });

  it("a class is opened from its card or from the Class filter, and Reset goes back", async () => {
    const { user } = open("/fees/structure");
    await summary();
    await user.click(within(classCard("Class 5")).getByRole("button", { name: "View Class 5" }));
    expect(await screen.findByRole("heading", { name: "Class 5", level: 2 })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(await screen.findByRole("region", { name: "Fees of every class" })).toBeInTheDocument();
    await pick(user, "Class", "Class 7");
    expect(await screen.findByRole("heading", { name: "Class 7", level: 2 })).toBeInTheDocument();
    expect(calls.current.filter((c) => c.path === "/fees/structure")).toHaveLength(1);
  });

  it("says so when the school has no classes", async () => {
    open("/fees/structure", { "GET /fees/structure": () => ({ ...STRUCTURE, classes: [] }) });
    expect(await screen.findByText("Add your classes first")).toBeInTheDocument();
  });
});

describe("Fees > Fee structure: one class", () => {
  it("sums the class up in the order of its parts: at admission, the yearly fee, the separate fees, the total", async () => {
    open();
    const cards = await summary();
    expect(cards).toHaveTextContent(/At admission.*Yearly fee.*Separate fees.*Total annual fee/);
    expect(card("At admission")).toHaveTextContent(/₹7,000.*Paid once/);
    expect(card("Yearly fee")).toHaveTextContent(/₹20,000.*Every 3 months, 4 instalments/);
    expect(card("Separate fees")).toHaveTextContent(/₹1,200.*3 fees/);
    expect(card("Total annual fee")).toHaveTextContent(/₹28,200.*A new student/);
    expect(screen.getByText("Last changed on 28 Nov 2026 by KKR Admin")).toBeInTheDocument();
  });

  it("puts the fees side by side on one line and how the yearly fee is paid under them", async () => {
    open();
    await summary();
    const line = block("Yearly fee").parentElement!;
    expect(block("Separate fees").parentElement).toBe(line);
    expect(block("At admission").parentElement).toBe(line);
    expect(line).toHaveClass("lg:grid-cols-3");
    const plan = block("How the yearly fee is paid");
    expect(line.contains(plan)).toBe(false);
    expect(line.compareDocumentPosition(plan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows every part open, nothing to open or close, each with what it holds beside it", async () => {
    open();
    await summary();
    const yearly = part("Yearly fee");
    expect(yearly.getByRole("row", { name: /Tuition fee/ })).toHaveTextContent("₹17,000");
    expect(yearly.getByRole("row", { name: /Total/ })).toHaveTextContent("₹20,000");
    expect(block("How the yearly fee is paid")).toHaveTextContent("4 instalments");
    expect(block("Separate fees")).toHaveTextContent("₹1,200");
    for (const name of ["At admission", "Yearly fee", "Separate fees"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(block("At admission")).toHaveTextContent("₹7,000");

    const paid = part("How the yearly fee is paid");
    expect(paid.getByRole("button", { name: "Every 3 months" })).toHaveAttribute("aria-pressed", "true");
    expect(paid.getByRole("row", { name: /4th/ })).toHaveTextContent(/10 Jan 2027.*₹5,000/);
    expect(paid.getByText("Pay all at once by 30 Apr 2026: 5% off = ₹19,000")).toBeInTheDocument();

    expect(part("Separate fees").getByRole("row", { name: /Uniform/ })).toHaveTextContent("Only if wanted");
    expect(part("At admission").getByRole("row", { name: /Caution money/ })).toHaveTextContent("Returned");

    // The New student / Old student cards under the sections are gone (the summary card says it).
    expect(screen.queryByRole("region", { name: "Totals" })).not.toBeInTheDocument();
  });

  it("the Fee type filter shows only that part, open", async () => {
    const { user } = open();
    await summary();
    await pick(user, "Fee type", "Separate fees");
    expect(part("Separate fees").getByRole("row", { name: /Exam fee annual/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Yearly fee" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "At admission" })).not.toBeInTheDocument();
  });

  it("an empty class offers to add a fee or copy another class's", async () => {
    open("/fees/structure?class=c6");
    await summary();
    expect(part("Yearly fee").getByText("No yearly fee yet")).toBeInTheDocument();
    expect(part("At admission").getByText("No admission fee yet")).toBeInTheDocument();
    // The Add of an empty part is inside it, once.
    expect(part("Yearly fee").getAllByRole("button", { name: "Add to Yearly fee" })).toHaveLength(1);
    expect(part("Yearly fee").getByRole("button", { name: "Add to Yearly fee" })).toHaveTextContent("Add fee");
    expect(screen.getByRole("button", { name: "Copy from another class" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add to Yearly fee" })).toBeInTheDocument();
  });

  it("warns when the school's own instalments no longer add up, with the part open", async () => {
    const { user } = open("/fees/structure?class=c5", { "GET /fees/structure": () => ({ ...STRUCTURE, classes: [{ ...CLASS_5, plan: { type: "custom", instalments: kept(4000, 5000), total: 16000, matches: false } }] }) });
    await summary();
    expect(screen.getByText("The instalments add up to ₹16,000, but the yearly fee is ₹20,000.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Fix instalments" }));
    const dialog = await dialogNamed("How the yearly fee is paid (Class 5)");
    expect(dialog.getByText("₹4,000 still to place")).toBeInTheDocument();
  });

  it("Download PDF prints the class's fee structure", async () => {
    const { user } = open();
    await summary();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    const sheet = document.querySelector(".print-root") as HTMLElement;
    expect(sheet).toHaveTextContent(/Fee structure.*2026-2027.*Class 5/);
    expect(sheet).toHaveTextContent(/Tuition fee.*₹17,000/);
    expect(sheet).toHaveTextContent(/Exam fee annual.*15 Feb 2027/);
  });

  it("offers no change to a person who may only look", async () => {
    open("/fees/structure?class=c5", {}, { role: "accountant", permissions: ["fees.view"] });
    await summary();
    for (const name of [/^Add/, /Copy/, /^Change/, /^Remove/, "Fee reminder", "Late fine", "Edit sections"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
  });
});

describe("Fees > Fee structure: the New student and Old student tabs", () => {
  /** An old student pays 14,000 tuition (a new one 17,000) and nothing at admission. */
  const OWN: ClassFees = {
    ...CLASS_5,
    items: CLASS_5.items.map((i) => (i.id === "i1" ? { ...i, oldAmount: 14000 } : i)),
    totals: { ...CLASS_5.totals, oldYearly: 17000, existingStudent: 18200 },
    plan: { ...CLASS_5.plan!, instalments: kept(5000, 4250) },
    fullPay: { ...CLASS_5.fullPay!, oldOff: 850, oldYearly: 16150, existingStudent: 17350 },
  };
  const openOwn = (at = "/fees/structure?class=c5", extra: Record<string, Handler> = {}) => open(at, { "GET /fees/structure": () => ({ ...STRUCTURE, classes: [OWN, CLASS_6, CLASS_7] }), ...extra });
  const tab = (name: string) => screen.getByRole("tab", { name });
  const chip = (dialog: Awaited<ReturnType<typeof dialogNamed>>, name: string) => dialog.getByRole("radio", { name });

  it("opens on New student, with the tabs between the cards and the filters", async () => {
    openOwn();
    const cards = await summary();
    expect(tab("New student")).toHaveAttribute("aria-selected", "true");
    expect(tab("Old student")).toHaveAttribute("aria-selected", "false");
    const tabs = screen.getByRole("tablist", { name: "Whose fees to show" });
    expect(cards.compareDocumentPosition(tabs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tabs.compareDocumentPosition(screen.getByRole("region", { name: "Filters" })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const yearly = part("Yearly fee");
    expect(yearly.getByRole("columnheader", { name: "Amount" })).toBeInTheDocument();
    expect(yearly.queryByRole("columnheader", { name: "Old student" })).not.toBeInTheDocument();
    // The one fee that differs says what the other kind pays.
    expect(yearly.getByRole("row", { name: /Tuition fee/ })).toHaveTextContent(/₹17,000.*Old ₹14,000/);
    expect(yearly.getByRole("row", { name: /Activity fee/ })).not.toHaveTextContent("Old ₹");
    expect(yearly.getByRole("row", { name: /Total/ })).toHaveTextContent("₹20,000");
  });

  it("shows an old student's amounts everywhere on the Old student tab, asking nothing again", async () => {
    const { user } = openOwn();
    await summary();
    await user.click(tab("Old student"));
    expect(card("Total annual fee")).toHaveTextContent(/₹18,200.*An old student/);
    const yearly = part("Yearly fee");
    expect(yearly.getByRole("row", { name: /Tuition fee/ })).toHaveTextContent(/₹14,000.*New ₹17,000/);
    expect(yearly.getByRole("row", { name: /Total/ })).toHaveTextContent("₹17,000");
    expect(block("Yearly fee")).toHaveTextContent("₹17,000");
    const paid = part("How the yearly fee is paid");
    expect(paid.getByRole("row", { name: /1st/ })).toHaveTextContent("₹4,250");
    expect(paid.getByRole("row", { name: /1st/ })).not.toHaveTextContent("₹5,000");
    expect(paid.getByText("Pay all at once by 30 Apr 2026: 5% off = ₹16,150")).toBeInTheDocument();
    const admission = part("At admission");
    expect(admission.getByRole("row", { name: /Admission fee/ })).toHaveTextContent(/-.*New ₹5,000/);
    // Nothing of it is theirs to remove here: it can be given an amount.
    expect(admission.getByRole("button", { name: "Change Admission fee" })).toBeInTheDocument();
    expect(admission.queryByRole("button", { name: "Remove Admission fee" })).not.toBeInTheDocument();
    expect(calls.current.filter((c) => c.path === "/fees/structure")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Reset" }));
    expect(tab("New student")).toHaveAttribute("aria-selected", "true");
  });

  it("shows every class's card for the tab chosen", async () => {
    const { user } = openOwn("/fees/structure");
    await summary();
    const row = () => classCard("Class 5");
    expect(row()).toHaveTextContent(/₹20,000.*₹28,200/);
    expect(row()).not.toHaveTextContent("₹18,200");
    expect(card("Total annual fees")).toHaveTextContent(/₹28,200.*A new student/);
    await user.click(tab("Old student"));
    expect(row()).toHaveTextContent(/₹17,000.*₹18,200/);
    expect(row()).not.toHaveTextContent("₹28,200");
    expect(card("Total annual fees")).toHaveTextContent(/₹18,200.*An old student/);
  });

  it("adds a fee for both unless the school says only this tab's students", async () => {
    const { user } = openOwn("/fees/structure?class=c5", { "POST /fees/structure/c5/items": () => OWN });
    await summary();
    await user.click(screen.getByRole("button", { name: "Add to Yearly fee" }));
    const dialog = await dialogNamed("Add to Yearly fee (Class 5)");
    expect(chip(dialog, "New and old students")).toBeChecked();
    await user.type(dialog.getByLabelText(/^Fee name/), "Abacus");
    await user.type(dialog.getByLabelText(/^Amount for the whole year/), "3000");
    await user.click(chip(dialog, "Only new students"));
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/items")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/items")[0].body).toMatchObject({ amount: 3000, oldAmount: 0 });
  });

  it("adds an admission fee for the tab's students only to start with", async () => {
    const { user } = openOwn("/fees/structure?class=c5&for=old", { "POST /fees/structure/c5/items": () => OWN });
    await summary();
    await user.click(part("At admission").getByRole("button", { name: "Add to At admission" }));
    const dialog = await dialogNamed("Add to At admission (Class 5)");
    expect(chip(dialog, "Only old students")).toBeChecked();
    await user.type(dialog.getByLabelText(/^Fee name/), "Re-registration");
    await user.type(dialog.getByLabelText(/^Amount/), "400");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/items")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/items")[0].body).toMatchObject({ amount: 0, oldAmount: 400 });
  });

  it("changes only the tab's students of a fee that already differs, or both when asked", async () => {
    const { user } = openOwn("/fees/structure?class=c5&for=old", { "PUT /fees/structure/c5/items/i1": () => OWN });
    await summary();
    await user.click(screen.getByRole("button", { name: "Change Tuition fee" }));
    let dialog = await dialogNamed("Change Tuition fee (Class 5)");
    expect(dialog.getByLabelText(/^Amount/)).toHaveValue(14000);
    expect(chip(dialog, "Only old students")).toBeChecked();
    await user.clear(dialog.getByLabelText(/^Amount/));
    await user.type(dialog.getByLabelText(/^Amount/), "15000");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/items/i1")).toHaveLength(1));
    expect(sent("PUT", "/fees/structure/c5/items/i1")[0].body).toMatchObject({ amount: 17000, oldAmount: 15000 });
    await vi.waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Change Tuition fee" }));
    dialog = await dialogNamed("Change Tuition fee (Class 5)");
    await user.click(chip(dialog, "New and old students"));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/items/i1")).toHaveLength(2));
    expect(sent("PUT", "/fees/structure/c5/items/i1")[1].body).toMatchObject({ amount: 14000, oldAmount: 14000 });
  });

  it("changes one kind of a fee that is the same for both, keeping the other's", async () => {
    const { user } = openOwn("/fees/structure?class=c5", { "PUT /fees/structure/c5/items/i2": () => OWN });
    await summary();
    await user.click(screen.getByRole("button", { name: "Change Activity fee" }));
    const dialog = await dialogNamed("Change Activity fee (Class 5)");
    expect(chip(dialog, "New and old students")).toBeChecked();
    await user.click(chip(dialog, "Only new students"));
    await user.clear(dialog.getByLabelText(/^Amount/));
    await user.type(dialog.getByLabelText(/^Amount/), "3500");
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/items/i2")[0]?.body).toMatchObject({ amount: 3500, oldAmount: 3000 }));
  });

  it("will not save a fee nobody pays", async () => {
    const { user } = openOwn();
    await summary();
    await user.click(screen.getByRole("button", { name: "Add to Yearly fee" }));
    const dialog = await dialogNamed("Add to Yearly fee (Class 5)");
    await user.type(dialog.getByLabelText(/^Fee name/), "Nothing");
    await user.click(chip(dialog, "Only new students"));
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    expect(await dialog.findByText("Enter an amount above 0")).toBeInTheDocument();
    expect(changes()).toHaveLength(0);
  });

  it("removes a fee that differs for the tab's students only, unless both are chosen", async () => {
    const { user } = openOwn("/fees/structure?class=c5&for=old", { "PUT /fees/structure/c5/items/i1": () => OWN });
    await summary();
    await user.click(screen.getByRole("button", { name: "Remove Tuition fee" }));
    const dialog = await dialogNamed("Remove Tuition fee from Class 5?");
    expect(chip(dialog, "Only old students")).toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/items/i1")).toHaveLength(1));
    expect(sent("PUT", "/fees/structure/c5/items/i1")[0].body).toEqual({ name: "Tuition fee", group: "yearly", amount: 17000, oldAmount: 0, dueDate: null, optional: false, refundable: false, sectionId: "yearly" });
    expect(sent("DELETE", "/fees/structure/c5/items/i1")).toHaveLength(0);
  });

  it("removes for good a fee that only the tab's students pay", async () => {
    const { user } = openOwn("/fees/structure?class=c5", { "DELETE /fees/structure/c5/items/i6": () => OWN });
    await summary();
    await user.click(screen.getByRole("button", { name: "Remove Admission fee" }));
    const dialog = await dialogNamed("Remove Admission fee from Class 5?");
    expect(dialog.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    await vi.waitFor(() => expect(sent("DELETE", "/fees/structure/c5/items/i6")).toHaveLength(1));
  });

  it("Download PDF prints the tab that is open", async () => {
    const { user } = openOwn("/fees/structure?class=c5&for=old");
    await summary();
    await user.click(screen.getByRole("button", { name: "Download PDF" }));
    await vi.waitFor(() => expect(print).toHaveBeenCalled());
    const sheet = document.querySelector(".print-root") as HTMLElement;
    expect(sheet).toHaveTextContent(/Fee structure.*2026-2027.*Old students.*Class 5/);
    expect(sheet).toHaveTextContent(/Tuition fee.*₹14,000/);
    expect(sheet).not.toHaveTextContent("Admission fee");
    expect(sheet).toHaveTextContent("Old student: ₹18,200");
  });

  it("the instalments and the discount windows say what old students get", async () => {
    const { user } = openOwn();
    await summary();
    await user.click(part("How the yearly fee is paid").getByRole("button", { name: "Every 3 months" }));
    const plan = await dialogNamed("How the yearly fee is paid (Class 5)");
    expect(plan.getByText("Old students pay ₹17,000 on the same dates")).toBeInTheDocument();
    await user.click(plan.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Change discount" }));
    const discount = await dialogNamed("Discount for paying at once (Class 5)");
    expect(discount.getByText("New student: ₹20,000 becomes ₹19,000")).toBeInTheDocument();
    expect(discount.getByText("Old student: ₹17,000 becomes ₹16,150")).toBeInTheDocument();
  });
});

describe("Fees > Fee structure: adding and changing a fee", () => {
  it("a fee of the school's own (Abacus) is added with the yearly fee's Add", async () => {
    const { user } = open("/fees/structure?class=c5", { "POST /fees/structure/c5/items": () => CLASS_5 });
    await summary();
    await user.click(screen.getByRole("button", { name: "Add to Yearly fee" }));
    const dialog = await dialogNamed("Add to Yearly fee (Class 5)");
    await user.type(dialog.getByLabelText(/^Fee name/), "Abacus");
    await user.type(dialog.getByLabelText(/^Amount for the whole year/), "3000");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/items")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/items")[0].body).toEqual({ name: "Abacus", group: "yearly", amount: 3000, oldAmount: 3000, dueDate: null, optional: false, refundable: false, sectionId: "yearly" });
    await vi.waitFor(() => expect(sent("GET", "/fees/structure")).toHaveLength(2));
  });

  it("a separate fee asks for its due date; nothing is sent while something is missing", async () => {
    const { user } = open();
    await summary();
    await user.click(screen.getByRole("button", { name: "Add to Separate fees" }));
    const dialog = await dialogNamed("Add to Separate fees (Class 5)");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    expect(await dialog.findByText("Enter the name of the fee")).toBeInTheDocument();
    expect(dialog.getByText("Enter an amount above 0")).toBeInTheDocument();
    expect(dialog.getByText("Choose the due date")).toBeInTheDocument();
    expect(changes()).toHaveLength(0);
  });

  it("an admission fee may be marked as returned", async () => {
    const { user } = open("/fees/structure?class=c5", { "POST /fees/structure/c5/items": () => CLASS_5 });
    await summary();
    await user.click(part("At admission").getByRole("button", { name: "Add to At admission" }));
    const dialog = await dialogNamed("Add to At admission (Class 5)");
    expect(dialog.getByRole("radio", { name: "Only new students" })).toBeChecked();
    await user.type(dialog.getByLabelText(/^Fee name/), "Library deposit");
    await user.type(dialog.getByLabelText(/^Amount/), "1000");
    await user.click(dialog.getByRole("switch", { name: "Returned when the child leaves" }));
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/items")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/items")[0].body).toMatchObject({ group: "admission", amount: 1000, oldAmount: 0, refundable: true, dueDate: null });
  });

  it("changes a separate fee, filled in as it is", async () => {
    const { user } = open("/fees/structure?class=c5", { "PUT /fees/structure/c5/items/i5": () => CLASS_5 });
    await summary();
    await user.click(screen.getByRole("button", { name: "Change Exam fee annual" }));
    const dialog = await dialogNamed("Change Exam fee annual (Class 5)");
    expect(dialog.getByLabelText(/^Fee name/)).toHaveValue("Exam fee annual");
    await user.clear(dialog.getByLabelText(/^Amount/));
    await user.type(dialog.getByLabelText(/^Amount/), "700");
    await user.click(dialog.getByRole("switch", { name: "Only for students who want it" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/items/i5")).toHaveLength(1));
    expect(sent("PUT", "/fees/structure/c5/items/i5")[0].body).toEqual({ name: "Exam fee annual", group: "separate", amount: 700, oldAmount: 700, dueDate: "2027-02-15", optional: true, refundable: false, sectionId: "separate" });
  });

  it("shows the server's word under the box it is about", async () => {
    const { user } = open("/fees/structure?class=c5", { "POST /fees/structure/c5/items": refuse(409, "This class already has Tuition fee.", [{ path: "name", message: "This class already has a fee with this name" }]) });
    await summary();
    await user.click(screen.getByRole("button", { name: "Add to Yearly fee" }));
    const dialog = await dialogNamed("Add to Yearly fee (Class 5)");
    await user.type(dialog.getByLabelText(/^Fee name/), "Tuition fee");
    await user.type(dialog.getByLabelText(/^Amount/), "1");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    expect(await dialog.findByText("This class already has a fee with this name")).toBeInTheDocument();
  });

  it("removes a fee only after it is confirmed", async () => {
    const { user } = open("/fees/structure?class=c5", { "DELETE /fees/structure/c5/items/i1": () => CLASS_5 });
    await summary();
    await user.click(screen.getByRole("button", { name: "Remove Tuition fee" }));
    const dialog = await dialogNamed("Remove Tuition fee from Class 5?");
    expect(changes()).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: "Remove" }));
    await vi.waitFor(() => expect(sent("DELETE", "/fees/structure/c5/items/i1")).toHaveLength(1));
  });
});

describe("Fees > Fee structure: instalments", () => {
  const forClass7 = async (way: string) => {
    const opened = open("/fees/structure?class=c7", { "PUT /fees/structure/c7/plan": () => CLASS_7 });
    await summary();
    expect(block("How the yearly fee is paid")).toHaveTextContent("Not chosen");
    await opened.user.click(part("How the yearly fee is paid").getByRole("button", { name: way }));
    return { ...opened, dialog: await dialogNamed("How the yearly fee is paid (Class 7)") };
  };
  const saved = async () => {
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c7/plan")).toHaveLength(1));
    return sent("PUT", "/fees/structure/c7/plan")[0].body as { type: string; instalments: { dueDate: string; amount: number }[] };
  };

  it("choosing a way fills in the due dates and equal amounts, saved with one button", async () => {
    const { user, dialog } = await forClass7("Every 3 months");
    expect(dialog.getByLabelText("Amount of instalment 4")).toHaveValue(250);
    expect(dialog.getByText("₹1,000 of ₹1,000")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save instalments" }));
    expect(await saved()).toEqual({ type: "quarterly", instalments: quarters(250) });
  });

  it("an amount the school changes must still add up; Split equally puts it right", async () => {
    const { user, dialog } = await forClass7("Every 6 months");
    await user.clear(dialog.getByLabelText("Amount of instalment 1"));
    await user.type(dialog.getByLabelText("Amount of instalment 1"), "200");
    expect(dialog.getByText("₹300 still to place")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save instalments" }));
    expect(await dialog.findByText("The instalments add up to ₹700, but the yearly fee is ₹1,000")).toBeInTheDocument();
    expect(changes()).toHaveLength(0);
    await user.click(dialog.getByRole("button", { name: "Split equally" }));
    expect(dialog.getByLabelText("Amount of instalment 1")).toHaveValue(500);
  });

  it("taking an instalment off makes it Custom", async () => {
    const { user, dialog } = await forClass7("Every 3 months");
    await user.click(dialog.getByRole("button", { name: "Remove instalment 4" }));
    expect(dialog.getByRole("radio", { name: "Custom" })).toBeChecked();
    await user.click(dialog.getByRole("button", { name: "Split equally" }));
    await user.click(dialog.getByRole("button", { name: "Save instalments" }));
    expect((await saved()).instalments.map((i) => i.amount)).toEqual([333, 333, 334]);
  });
});

describe("Fees > Fee structure: discount, reminder, copy", () => {
  it("the discount is on every yearly fee to start with and shows what the yearly fee becomes", async () => {
    const { user } = open("/fees/structure?class=c5", { "GET /fees/structure": () => ({ ...STRUCTURE, classes: [{ ...CLASS_5, fullPay: null }] }), "PUT /fees/structure/c5/full-pay": () => CLASS_5 });
    await summary();
    await user.click(screen.getByRole("button", { name: "Add discount for paying at once" }));
    const dialog = await dialogNamed("Discount for paying at once (Class 5)");
    expect(dialog.getByRole("checkbox", { name: "Tuition fee" })).toBeChecked();
    await user.type(dialog.getByLabelText(/^Percentage off/), "5");
    expect(dialog.getByText("A yearly fee of ₹20,000 becomes ₹19,000")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save discount" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/structure/c5/full-pay")).toHaveLength(1));
    expect(sent("PUT", "/fees/structure/c5/full-pay")[0].body).toEqual({ percent: 5, lastDay: "2026-04-30", itemIds: [] });
  });

  it("the fee reminder is saved with a part switched off", async () => {
    const { user } = open("/fees/structure?class=c5", { "PUT /fees/reminder": (body) => body as object });
    await summary();
    await user.click(screen.getByRole("button", { name: "Fee reminder" }));
    const dialog = await dialogNamed("Fee reminder");
    expect(dialog.getByLabelText("Days before the due date")).toHaveValue(5);
    await user.click(dialog.getByRole("switch", { name: "Remind after the due date until paid" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/reminder")).toHaveLength(1));
    expect(sent("PUT", "/fees/reminder")[0].body).toEqual({ beforeDays: 5, everyDays: null });
  });

  it("copies the class's fees to the classes ticked, warning about one that has fees", async () => {
    const { user } = open("/fees/structure?class=c5", { "POST /fees/structure/c5/copy": () => ({ copied: 2 }) });
    await summary();
    await user.click(screen.getByRole("button", { name: "Copy to classes" }));
    const dialog = await dialogNamed("Copy fees");
    await user.click(dialog.getByRole("checkbox", { name: "Class 6" }));
    await user.click(dialog.getByRole("checkbox", { name: "Class 7" }));
    expect(dialog.getByText("Class 7 already has fees. They will be replaced.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Copy" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/copy")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/copy")[0].body).toEqual({ toClassIds: ["c6", "c7"] });
  });
});

describe("Fees > Fee structure: the way back and the school's own sections", () => {
  it("has the app's Back arrow and trail under the title", async () => {
    open();
    await summary();
    expect(screen.getByRole("button", { name: "Back to Dashboard" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
  });

  it("draws the sections the school made, in its order and with its names; a fee of its own section is in it", async () => {
    const own: FeeSection[] = [{ id: "yearly", name: "School fee", kind: "yearly" }, { id: "s-act", name: "Activities", kind: "yearly" }, SECTIONS[1], SECTIONS[3]];
    const abacus = item("i9", "Abacus", "yearly", 3000, { sectionId: "s-act" });
    const { user } = open("/fees/structure?class=c5", { "GET /fees/structure": () => ({ ...STRUCTURE, sections: own, classes: [{ ...CLASS_5, items: [...CLASS_5.items, abacus] }] }), "POST /fees/structure/c5/items": () => CLASS_5 });
    await summary();
    const names = screen.getAllByRole("region").map((r) => r.getAttribute("aria-label")).filter((n) => n !== "Summary" && n !== "Filters");
    // The fee sections first, in the school's order; how the yearly fee is paid under them.
    expect(names).toEqual(["School fee", "Activities", "At admission", "How the yearly fee is paid"]);
    expect(screen.queryByRole("region", { name: "Separate fees" })).not.toBeInTheDocument();
    expect(part("Activities").getByRole("row", { name: /Abacus/ })).toHaveTextContent("₹3,000");

    await user.click(part("Activities").getByRole("button", { name: "Add to Activities" }));
    const dialog = await dialogNamed("Add to Activities (Class 5)");
    await user.type(dialog.getByLabelText(/^Fee name/), "Chess");
    await user.type(dialog.getByLabelText(/^Amount for the whole year/), "1200");
    await user.click(dialog.getByRole("button", { name: "Add fee" }));
    await vi.waitFor(() => expect(sent("POST", "/fees/structure/c5/items")).toHaveLength(1));
    expect(sent("POST", "/fees/structure/c5/items")[0].body).toMatchObject({ name: "Chess", group: "yearly", sectionId: "s-act" });
  });

  it("Edit sections: rename, add, move and remove, saved with one button", async () => {
    const { user } = open("/fees/structure?class=c5", { "PUT /fees/sections": (body) => body as object });
    await summary();
    await user.click(screen.getByRole("button", { name: "Edit sections" }));
    const dialog = await dialogNamed("Edit sections");
    expect(dialog.getByLabelText("Name of section 1")).toHaveValue("Yearly fee");
    await user.clear(dialog.getByLabelText("Name of section 1"));
    await user.type(dialog.getByLabelText("Name of section 1"), "School fee");
    await user.click(dialog.getByRole("button", { name: "Remove Separate fees" }));
    await user.click(dialog.getByRole("button", { name: "Add section" }));
    await user.clear(dialog.getByLabelText("Name of section 4"));
    await user.type(dialog.getByLabelText("Name of section 4"), "Activities");
    await user.click(dialog.getByRole("button", { name: "Move Activities up" }));
    await user.click(dialog.getByRole("button", { name: "Save sections" }));
    await vi.waitFor(() => expect(sent("PUT", "/fees/sections")).toHaveLength(1));
    expect(sent("PUT", "/fees/sections")[0].body).toEqual({
      sections: [
        { id: "yearly", name: "School fee", kind: "yearly" },
        { id: "plan", name: "How the yearly fee is paid", kind: "plan" },
        { name: "Activities", kind: "yearly" },
        { id: "admission", name: "At admission", kind: "admission" },
      ],
    });
  });

  it("Edit sections: an empty or repeated name is said and nothing is sent; the server's refusal is shown", async () => {
    const { user } = open("/fees/structure?class=c5", { "PUT /fees/sections": refuse(409, "Remove the fees in Yearly fee first (Class 5).", [{ path: "sections", message: "Remove the fees in Yearly fee first (Class 5)." }]) });
    await summary();
    await user.click(screen.getByRole("button", { name: "Edit sections" }));
    const dialog = await dialogNamed("Edit sections");
    await user.clear(dialog.getByLabelText("Name of section 2"));
    await user.type(dialog.getByLabelText("Name of section 2"), "yearly FEE");
    await user.clear(dialog.getByLabelText("Name of section 3"));
    await user.click(dialog.getByRole("button", { name: "Save sections" }));
    expect(await dialog.findByText("Two sections have this name")).toBeInTheDocument();
    expect(dialog.getByText("Enter the name of the section")).toBeInTheDocument();
    expect(changes()).toHaveLength(0);
    await user.clear(dialog.getByLabelText("Name of section 2"));
    await user.type(dialog.getByLabelText("Name of section 2"), "Instalments");
    await user.type(dialog.getByLabelText("Name of section 3"), "Exams");
    await user.click(dialog.getByRole("button", { name: "Remove Yearly fee" }));
    await user.click(dialog.getByRole("button", { name: "Save sections" }));
    expect(await dialog.findByText("Remove the fees in Yearly fee first (Class 5).")).toBeInTheDocument();
  });
});

describe("the late fine (2026-12-07, owner: optional, by the day, the month or the year)", () => {
  it("is off until switched on; on, it asks how it is counted and says it in one line", async () => {
    const { user } = open("/fees/structure?class=c5", { "PUT /fees/late-fine": () => ({ lateFine: { per: "month", amount: 100, graceDays: 10, max: null } }) });
    await user.click(await screen.findByRole("button", { name: "Late fine" }));
    const dialog = await dialogNamed("Late fine");
    expect(dialog.queryByRole("radiogroup", { name: "Counted" })).not.toBeInTheDocument();
    await user.click(dialog.getByRole("switch", { name: "Charge a late fine" }));
    await user.click(dialog.getByRole("radio", { name: "Each month" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByText("Enter the amount")).toBeInTheDocument();
    expect(changes()).toHaveLength(0);
    await user.type(dialog.getByLabelText(/^Fine for each month/), "100");
    await user.clear(dialog.getByLabelText(/^Days of grace/));
    await user.type(dialog.getByLabelText(/^Days of grace/), "10");
    expect(dialog.getByText("₹100 for each month late, from 11 days after the due date.")).toBeInTheDocument();
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent("PUT", "/fees/late-fine")[0]?.body).toEqual({ lateFine: { per: "month", amount: 100, graceDays: 10, max: null } }));
  });

  it("shows it is on, and switched off sends nothing but off", async () => {
    const on = { ...STRUCTURE, lateFine: { per: "day" as const, amount: 10, graceDays: 5, max: 500 } };
    const { user } = open("/fees/structure?class=c5", { "GET /fees/structure": () => on, "PUT /fees/late-fine": () => ({ lateFine: null }) });
    await user.click(await screen.findByRole("button", { name: "Late fine: on" }));
    const dialog = await dialogNamed("Late fine");
    expect(dialog.getByText("₹10 for each day late, from 6 days after the due date, up to ₹500 on one fee.")).toBeInTheDocument();
    await user.click(dialog.getByRole("switch", { name: "Charge a late fine" }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(sent("PUT", "/fees/late-fine")[0]?.body).toEqual({ lateFine: null }));
  });
});
