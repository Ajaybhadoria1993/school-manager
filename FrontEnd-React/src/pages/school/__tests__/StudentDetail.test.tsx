import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import type { StudentDetail } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { ACCOUNT } from "../../../test/feeAccounts";
import { signInAs, signOut } from "../../../test/session";
import StudentDetailPage from "../StudentDetail";

const ASHA: StudentDetail = {
  id: "s1",
  missing: [],
  firstName: "Asha",
  lastName: "Verma",
  name: "Asha Verma",
  gender: "Female",
  admissionNumber: "ADM-2026-0001",
  dateOfBirth: "2016-05-14",
  admissionDate: "2026-06-01",
  status: "active",
  place: { enrolmentId: "e1", classId: "c1", className: "Class 1", sectionId: null, sectionName: null, sectionCount: 0, rollNumber: null },
  address: { line1: "12 MG Road", line2: null, city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  bloodGroup: null,
  category: null,
  previousSchool: null,
  custom: {},
  guardians: [],
  enrolments: [],
  siblings: [],
  inactive: null,
  moves: [],
  aadhaarNumber: null,
  samagraId: null,
  apaarId: null,
  pen: null,
  srNumber: null,
  formNumber: null,
  religion: null,
  nationality: null,
  emergencyMobile: null,
  disability: null,
  medicalNotes: null,
  feeConcession: null,
  transportRoute: null,
  transportStop: null,
  rteSeat: false,
  bpl: false,
  createdAt: "2026-06-01T00:00:00.000Z",
};

function openPage(extra: Record<string, Handler> = {}, ...who: Parameters<typeof signInAs>) {
  signInAs(...(who.length ? who : (["school_admin"] as Parameters<typeof signInAs>)));
  const calls = fakeApi({ "GET /students/s1": () => ASHA, ...extra });
  const router = createMemoryRouter(
    [
      { path: "/school/students/:id", element: <StudentDetailPage /> },
      { path: "/school/students", element: <p>The students</p> },
    ],
    { initialEntries: ["/school/students/s1"] }
  );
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
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("a student's page: making them inactive", () => {
  it("asks first (with an optional reason); Cancel keeps the student active", async () => {
    const { calls, user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Make inactive" }));
    const dialog = await screen.findByRole("dialog", { name: "Make Asha Verma inactive?" });
    expect(dialog).toHaveTextContent("Nothing is deleted");
    expect(within(dialog).getByRole("textbox", { name: /Why/ })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(screen.getByRole("heading", { name: "Asha Verma" })).toBeInTheDocument();
  });

  it("sends one request with this student's id and the reason, and the page stays", async () => {
    const { calls, router, user } = openPage({ "POST /students/deactivate": () => ({ deactivated: 1, skipped: 0 }) });
    await user.click(await screen.findByRole("button", { name: "Make inactive" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: /Why/ }), "Left the school");
    await user.click(within(dialog).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ ids: ["s1"], reason: "Left the school" });
    expect(router.state.location.pathname).toBe("/school/students/s1");
  });
});

describe("a parent's card on a student's page", () => {
  it("says nothing about a login: a parent will sign in to the parent app by their mobile number", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9000000001", mobileVerified: false, alternateMobile: null, email: null, occupation: null };
    openPage({ "GET /students/s1": () => ({ ...ASHA, guardians: [RAVI] }) });
    const card = await screen.findByRole("listitem", { name: "Ravi Verma" });
    expect(card).toHaveTextContent("Father");
    expect(card).not.toHaveTextContent(/login|username|password/i);
    expect(within(card).queryByRole("button", { name: /login|username|password/i })).not.toBeInTheDocument();
  });
});

describe("what a student still lacks (an upload brings students with only a name and a class)", () => {
  const BARE: StudentDetail = { ...ASHA, gender: null, dateOfBirth: null, missing: ["Gender", "Date of birth", "Parent's name", "Parent's mobile number"] };

  it("lists it in a card, and shows a student with no gender or birthday without breaking", async () => {
    openPage({ "GET /students/s1": () => BARE });
    const card = await screen.findByLabelText("Details to fill in");
    expect(card).toHaveTextContent("4 details to fill in");
    for (const label of BARE.missing) expect(within(card).getByText(label)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: "Fill in" })).toBeInTheDocument();
  });

  it("has no card for a complete student", async () => {
    openPage();
    await screen.findByRole("heading", { name: "Asha Verma" });
    expect(screen.queryByLabelText("Details to fill in")).not.toBeInTheDocument();
  });

  it("adds a parent in one request, with the relation, the name and the mobile number", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9876543210", mobileVerified: false, alternateMobile: null, email: null, occupation: null };
    const { calls, user } = openPage({
      "GET /students/s1": () => BARE,
      "POST /students/s1/guardians": () => ({ ...BARE, guardians: [RAVI], missing: ["Gender", "Date of birth"] }),
    });
    const card = await screen.findByLabelText("Details to fill in");
    await user.click(within(card).getByRole("button", { name: "Add parent" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a parent of Asha Verma" });
    await user.type(within(dialog).getByRole("textbox", { name: /Name/ }), "Ravi Verma");
    await user.type(within(dialog).getByRole("textbox", { name: /Mobile number/ }), "98765 43210");
    await user.click(within(dialog).getByRole("button", { name: "Add parent" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Ravi Verma", relation: "Father", mobile: "9876543210" });
    // The page now has what the server answered: the parent is not asked for any more.
    await waitFor(() => expect(screen.getByLabelText("Details to fill in")).toHaveTextContent("2 details to fill in"));
    expect(screen.queryByRole("button", { name: "Add parent" })).not.toBeInTheDocument();
  });

  it("does not take a mobile number that cannot be one: nothing is sent", async () => {
    const { calls, user } = openPage({ "GET /students/s1": () => BARE });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Add parent" }));
    const dialog = await screen.findByRole("dialog", { name: "Add a parent of Asha Verma" });
    await user.type(within(dialog).getByRole("textbox", { name: /Name/ }), "Ravi Verma");
    await user.type(within(dialog).getByRole("textbox", { name: /Mobile number/ }), "12345");
    await user.click(within(dialog).getByRole("button", { name: "Add parent" }));
    expect(await within(dialog).findByText(/10-digit mobile number/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

describe("the page of an inactive student", () => {
  const INACTIVE: StudentDetail = { ...ASHA, status: "inactive", inactive: { at: "2026-10-25T10:30:00.000Z", by: { name: "Meena Singh", role: "school_admin" }, reason: "Left the school", transfer: null } };

  it("shows their details with a banner saying who made them inactive, when and why; no Edit, no sibling, no Make inactive", async () => {
    openPage({ "GET /students/s1": () => INACTIVE });
    expect(await screen.findByText(/since 25 Oct 2026, 4:00 pm/)).toBeInTheDocument();
    expect(screen.getByText(/made inactive by Meena Singh: Left the school/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make active" })).toBeInTheDocument();
    for (const name of ["Edit", "Admit a sibling", "Make inactive"]) expect(screen.queryByRole("button", { name }), name).not.toBeInTheDocument();
  });

  it("Make active is one request, and the page is read again to show them active", async () => {
    let now: StudentDetail = INACTIVE;
    const { calls, user } = openPage({
      "GET /students/s1": () => now,
      "POST /students/reactivate": () => {
        now = ASHA;
        return { reactivated: 1, skipped: 0, rollNumbersLost: 0 };
      },
    });
    await user.click(await screen.findByRole("button", { name: "Make active" }));
    expect(await screen.findByRole("button", { name: "Make inactive" })).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(1);
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ ids: ["s1"] });
    expect(screen.queryByText(/made inactive by/)).not.toBeInTheDocument();
  });
});

describe("a student's page while a year that is over is open (read only)", () => {
  afterEach(() => {
    store.dispatch(yearViewChanged(null));
  });

  it("is only looked at: no Edit, Transfer, Make inactive or Add a sibling", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage();
    expect(await screen.findByRole("heading", { name: ASHA.name, level: 1 })).toBeInTheDocument();
    for (const name of ["Edit", "Transfer", "Make inactive", "Add a sibling"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});

// 2026-12-07, owner: "student ki details ke neeche fees: kitna bhar gaye, kitni bachi, next kab; button seedha fees par; reception, accountant,
// admin, principal, director, vice principal ko dikhe, teacher ko nahi".
describe("a student's fees on their page", () => {
  const withFees = (who: { role: Parameters<typeof signInAs>[0]; permissions?: string[] }) => {
    return openPage({ "GET /fees/students/s1": () => ACCOUNT }, who.role, who.permissions);
  };

  it("shows this year's fee, what is paid, what is left (and due now), the next fee with its day, and Open fees", async () => {
    const { calls } = withFees({ role: "school_admin" });
    const card = await screen.findByRole("region", { name: "Fees" });
    await waitFor(() => expect(within(card).getByText("Fees 2026-2027")).toBeInTheDocument());
    const figure = (label: string) => within(card).getByText(label, { selector: "dt" }).parentElement;
    expect(figure("Total fee")).toHaveTextContent("₹20,000");
    expect(figure("Paid")).toHaveTextContent("₹5,000");
    expect(figure("Still to pay")).toHaveTextContent("₹15,000₹10,000 to pay now, ₹10,000 late");
    expect(figure("Next fee")).toHaveTextContent("₹5,000Due on 10 Jan 2027");
    expect(within(card).getByRole("link", { name: "Open fees" })).toHaveAttribute("href", "/fees/students/s1");
    expect(calls.filter((c) => c.path === "/fees/students/s1")).toHaveLength(1);
  });

  it("says All paid when nothing is left", async () => {
    openPage({
      "GET /fees/students/s1": () => ({
        ...ACCOUNT,
        lines: ACCOUNT.lines.map((l) => ({ ...l, paid: l.net, due: 0, status: "paid" as const })),
        totals: { ...ACCOUNT.totals, paid: 20000, due: 0, dueNow: 0, late: 0 },
      }),
    });
    const card = await screen.findByRole("region", { name: "Fees" });
    expect(await within(card).findByText("All paid")).toBeInTheDocument();
  });

  it("the vice principal, who may only look, sees it; a teacher neither sees it nor asks for the fees", async () => {
    withFees({ role: "staff", permissions: ["calendar.view", "fees.view"] });
    expect(await screen.findByRole("region", { name: "Fees" })).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    const { calls } = withFees({ role: "teacher", permissions: ["students.view", "calendar.view"] });
    expect(await screen.findByRole("heading", { name: "Asha Verma" })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Fees" })).not.toBeInTheDocument();
    expect(calls.some((c) => c.path.startsWith("/fees/"))).toBe(false);
  });
});
