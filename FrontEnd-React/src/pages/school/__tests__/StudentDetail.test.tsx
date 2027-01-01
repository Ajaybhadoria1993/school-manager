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
import { CAPACITY, SETTINGS, STRUCTURE } from "../../../test/fixtures";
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
  house: null,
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
  hosteler: false,
  tuitionOnly: false,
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
  it("has no username or password: the primary parent's card says the parent app signs in by a WhatsApp code to their number", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9000000001", mobileVerified: false, alternateMobile: null, email: null, occupation: null };
    openPage({ "GET /students/s1": () => ({ ...ASHA, guardians: [RAVI] }) });
    const card = await screen.findByRole("listitem", { name: "Ravi Verma" });
    expect(card).toHaveTextContent("Father");
    expect(card).toHaveTextContent("Parent app login: the WhatsApp code comes to this number.");
    expect(card).not.toHaveTextContent(/username|password/i);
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

  it("has Fill in and one button per lacking detail on its card (a parent is added in the Parents window, never from a button of its own)", async () => {
    openPage({ "GET /students/s1": () => BARE });
    const card = await screen.findByLabelText("Details to fill in");
    expect(within(card).getAllByRole("button").map((b) => b.textContent)).toEqual([...BARE.missing, "Fill in"]);
  });

  it("says which parent is lacking when the school needs both", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9876543210", mobileVerified: false, alternateMobile: null, email: null, occupation: "Police" };
    openPage({ "GET /students/s1": () => ({ ...ASHA, guardians: [RAVI], missing: ["Father and mother"] }) });
    const card = await screen.findByLabelText("Details to fill in");
    expect(card).toHaveTextContent("Mother's details");
    expect(card).not.toHaveTextContent("Father and mother");
  });

  it("Fill in opens the Parents window with the mother's boxes under the father's, and Save adds her in one request", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9876543210", mobileVerified: false, alternateMobile: null, email: null, occupation: "Police" };
    const SITA = { ...RAVI, id: "g2", name: "Sita Verma", relation: "Mother" as const, isPrimary: false, mobile: "9876543211", occupation: "Teacher" };
    const ONE: StudentDetail = { ...ASHA, guardians: [RAVI], missing: ["Father and mother"] };
    const { calls, user } = openPage({
      "GET /students/s1": () => ONE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
      "POST /students/s1/guardians": () => ({ ...ONE, guardians: [RAVI, SITA], missing: [] }),
    });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Fill in" }));
    const names = await screen.findAllByRole("textbox", { name: /Full name/ });
    expect(names).toHaveLength(2);
    expect(names[0]).toHaveValue("Ravi Verma");
    expect(names[1]).toHaveValue("");
    // The relation of a place cannot be typed over.
    expect(screen.getAllByText("Mother").length).toBeGreaterThan(0);
    await user.type(names[1], "Sita Verma");
    const mobiles = screen.getAllByRole("textbox", { name: /Mobile number/ });
    await user.type(mobiles[1], "9876543211");
    const occupations = screen.getAllByRole("textbox", { name: /Occupation/ });
    await user.type(occupations[1], "Teacher");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")?.body).toEqual({ name: "Sita Verma", relation: "Mother", mobile: "9876543211", occupation: "Teacher" });
    expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

  it("a parent added with another student's number: asked how the children are related; with the relation they are added", async () => {
    let tries = 0;
    const message = "This number is already Meena Devi's, parent of Aman Verma. Try another number";
    const { calls, user } = openPage({
      "GET /students/s1": () => BARE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => ({ ...SETTINGS, fields: { ...SETTINGS.fields, secondParent: "optional" as const } }),
      "POST /students/s1/guardians": () => (++tries === 1 ? new Response(JSON.stringify({ success: false, message: `${message}.`, code: "GUARDIAN_EXISTS", details: [{ path: "mobile", message, parent: "Meena Devi", children: ["Aman Verma"] }] }), { status: 409, headers: { "Content-Type": "application/json" } }) : BARE),
    });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Parent's name" }));
    await user.type(await screen.findByRole("textbox", { name: /Full name/ }), "Meena Devi");
    await user.type(screen.getByRole("textbox", { name: /Mobile number/ }), "9876543299");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    const ask = await screen.findByRole("dialog", { name: "Are the children related?" });
    expect(ask).toHaveTextContent("This number is Meena Devi's, parent of Aman Verma.");
    expect(within(ask).getByRole("button", { name: "Yes, save" })).toBeDisabled();
    await user.click(document.getElementById("family-relation")!);
    await user.click(await screen.findByRole("option", { name: "Cousin sister" }));
    await user.click(within(ask).getByRole("button", { name: "Yes, save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(2));
    expect(calls.filter((c) => c.method === "POST")[1].body).toMatchObject({ mobile: "9876543299", familyRelation: "Cousin sister" });
  });

  it("the Parents Edit can make another parent the primary contact, in one request", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9876543210", mobileVerified: false, alternateMobile: null, email: null, occupation: "Police" };
    const SITA = { ...RAVI, id: "g2", name: "Sita Verma", relation: "Mother" as const, isPrimary: false, mobile: "9876543211" };
    const BOTH: StudentDetail = { ...ASHA, guardians: [RAVI, SITA] };
    const { calls, user } = openPage({
      "GET /students/s1": () => BOTH,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
      "PATCH /students/s1/primary-guardian": () => ({ ...BOTH, guardians: [{ ...SITA, isPrimary: true }, { ...RAVI, isPrimary: false }] }),
    });
    await user.click(await screen.findByRole("button", { name: "Edit parents and guardians" }));
    await user.click(await screen.findByRole("button", { name: "Make primary" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ path: "/students/s1/primary-guardian", body: { guardianId: "g2" } });
  });

  it("Save works with one detail filled: the gender and birthday never given do not have to be, and the lacking parents (another part) stop nothing", async () => {
    const { calls, user } = openPage({
      "GET /students/s1": () => BARE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
      "PATCH /students/s1": () => ({ ...BARE, firstName: "Asha K" }),
    });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Fill in" }));
    const first = await screen.findByRole("textbox", { name: /First name/ });
    await user.clear(first);
    await user.type(first, "Asha K");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ firstName: "Asha K" });
    expect(screen.queryByText(/Select the gender|Enter the date of birth/i)).not.toBeInTheDocument();
  });

  it("the House is a box of the Academic Details Edit: it holds the saved house, and a changed one is saved on its own", async () => {
    const WITH_HOUSE: StudentDetail = { ...ASHA, house: "Blue House" };
    const { calls, user } = openPage({
      "GET /students/s1": () => WITH_HOUSE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
      "PATCH /students/s1": () => ({ ...WITH_HOUSE, house: "Red House" }),
    });
    await user.click(await screen.findByRole("button", { name: "Edit academic details" }));
    const house = await screen.findByRole("textbox", { name: /^House(?! and)/ });
    expect(house).toHaveValue("Blue House");
    await user.clear(house);
    await user.type(house, "Red House");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")?.body).toEqual({ house: "Red House" });
  });

  it("the Roll number box is optional for a student who never had one, and needed for one who has it (it can be changed, not emptied); a Not given row has no Add of its own", async () => {
    const extra = { "GET /academics/structure": () => STRUCTURE, "GET /students/capacity": () => CAPACITY, "GET /students/settings": () => SETTINGS };
    const { user } = openPage({ ...extra, "GET /students/s1": () => ASHA });
    const row = (await screen.findByText("Roll number", { selector: "dt" })).nextElementSibling as HTMLElement;
    expect(row).toHaveTextContent("Not given");
    expect(within(row).queryByRole("button")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit academic details" }));
    const empty = await screen.findByLabelText(/^Roll number/);
    expect(document.getElementById(`${empty.id}-label`)?.textContent).toContain("(optional)");
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    const withRoll: StudentDetail = { ...ASHA, place: { ...ASHA.place!, rollNumber: 7 } };
    const second = openPage({ ...extra, "GET /students/s1": () => withRoll });
    await second.user.click(await screen.findByRole("button", { name: "Edit academic details" }));
    const box = await screen.findByLabelText(/^Roll number/);
    expect(box).toHaveValue("7");
    expect(document.getElementById(`${box.id}-label`)?.textContent).not.toContain("(optional)");
  });

  it("a student with no parent gets a place whose relation can be chosen (a mother or a grandparent need not be saved as the father)", async () => {
    const { calls, user } = openPage({
      "GET /students/s1": () => BARE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      // A school that does not need both parents: one place, with every relation to choose from.
      "GET /students/settings": () => ({ ...SETTINGS, fields: { ...SETTINGS.fields, secondParent: "optional" as const } }),
      "POST /students/s1/guardians": () => BARE,
    });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Parent's name" }));
    const name = await screen.findByRole("textbox", { name: /Full name/ });
    await user.click(document.getElementById("student-guardians-0-relation")!);
    await user.click(await screen.findByRole("option", { name: "Guardian" }));
    await user.type(name, "Meena Devi");
    await user.type(screen.getByRole("textbox", { name: /Mobile number/ }), "9876543299");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ name: "Meena Devi", relation: "Guardian", mobile: "9876543299" });
  });

  it("Fill in opens the part of the first lacking detail and rings its boxes still empty, and a ring goes when its box is filled", async () => {
    const extra = {
      "GET /students/s1": () => BARE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
    };
    const { user } = openPage(extra);
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Fill in" }));
    const date = await screen.findByLabelText(/Date of birth/);
    const ringed = () => Array.from(document.querySelectorAll("[data-fill-in]")).map((el) => el.querySelector("label")?.textContent ?? "");
    expect(ringed().some((t) => t.startsWith("Gender"))).toBe(true);
    expect(ringed().some((t) => t.startsWith("Date of birth"))).toBe(true);
    expect(ringed().some((t) => t.startsWith("First name"))).toBe(false);
    await user.type(date, "2016-05-14");
    expect(ringed().some((t) => t.startsWith("Date of birth"))).toBe(false);
    expect(ringed().some((t) => t.startsWith("Gender"))).toBe(true);
  });

  it("a part's Edit button opens its window with no ring", async () => {
    const { user } = openPage({
      "GET /students/s1": () => BARE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
    });
    await user.click(await screen.findByRole("button", { name: "Edit personal information" }));
    await screen.findByLabelText(/Date of birth/);
    expect(document.querySelectorAll("[data-fill-in]")).toHaveLength(0);
  });

  it("does not stop other changes for the mother's boxes left blank", async () => {
    const RAVI = { id: "g1", name: "Ravi Verma", relation: "Father" as const, isPrimary: true, mobile: "9876543210", mobileVerified: false, alternateMobile: null, email: null, occupation: "Police" };
    const ONE: StudentDetail = { ...ASHA, guardians: [RAVI], missing: ["Father and mother"] };
    const { calls, user } = openPage({
      "GET /students/s1": () => ONE,
      "GET /academics/structure": () => STRUCTURE,
      "GET /students/capacity": () => CAPACITY,
      "GET /students/settings": () => SETTINGS,
      "PATCH /students/guardians/g1": () => ({ ...RAVI, children: [] }),
    });
    await user.click(within(await screen.findByLabelText("Details to fill in")).getByRole("button", { name: "Fill in" }));
    const occupations = await screen.findAllByRole("textbox", { name: /Occupation/ });
    await user.clear(occupations[0]);
    await user.type(occupations[0], "Farmer");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    expect(screen.queryByText(/Enter the name|Enter the guardian/)).not.toBeInTheDocument();
    // The parent's change is sent with this student, so the server keeps it for this child when the parent has other children.
    expect(calls.find((c) => c.method === "PATCH")?.body).toMatchObject({ studentId: "s1", occupation: "Farmer" });
  });
});

describe("the page of an inactive student", () => {
  const INACTIVE: StudentDetail = { ...ASHA, status: "inactive", inactive: { at: "2026-10-25T10:30:00.000Z", by: { name: "Meena Singh", role: "school_admin" }, reason: "Left the school", transfer: null } };

  it("shows their details with a banner saying who made them inactive, when and why; no Edit (of any part), no sibling, no Make inactive", async () => {
    openPage({ "GET /students/s1": () => INACTIVE });
    expect(await screen.findByText(/since 25 Oct 2026, 4:00 pm/)).toBeInTheDocument();
    expect(screen.getByText(/made inactive by Meena Singh: Left the school/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make active" })).toBeInTheDocument();
    for (const name of [/^Edit/, "Admit a sibling", "Make inactive", "Add"]) expect(screen.queryByRole("button", { name }), String(name)).not.toBeInTheDocument();
  });

  it("Make active asks first: Cancel sends nothing", async () => {
    const { calls, user } = openPage({ "GET /students/s1": () => INACTIVE });
    await user.click(await screen.findByRole("button", { name: "Make active" }));
    const sure = await screen.findByRole("dialog", { name: `Make ${ASHA.name} active?` });
    await user.click(within(sure).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("Make active, then yes in the window, is one request, and the page is read again to show them active", async () => {
    let now: StudentDetail = INACTIVE;
    const { calls, user } = openPage({
      "GET /students/s1": () => now,
      "POST /students/reactivate": () => {
        now = ASHA;
        return { reactivated: 1, skipped: 0, rollNumbersLost: 0 };
      },
    });
    await user.click(await screen.findByRole("button", { name: "Make active" }));
    const sure = await screen.findByRole("dialog", { name: `Make ${ASHA.name} active?` });
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
    await user.click(within(sure).getByRole("button", { name: "Make active" }));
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
    expect(await screen.findByRole("heading", { name: ASHA.name, level: 2 })).toBeInTheDocument();
    for (const name of [/^Edit/, "Transfer", "Make inactive", "Add a sibling", "Add"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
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

// 2026-12-17, owner: new look of the student's page (photo, name, class, an Active card, tiles with the House, Academic Details, no Recent activity),
// and "profile img khali ho to avatar: ladke ka male wala, ladkiyo ka female wala".
describe("the top of a student's page", () => {
  const YEAR = { id: "y26", name: "2026-2027", status: "active" };
  const WITH_CLASS: StudentDetail = {
    ...ASHA,
    house: "Blue House",
    place: { ...ASHA.place!, rollNumber: 7 },
    enrolments: [{ id: "e1", academicYear: YEAR, classId: "c1", className: "Class 1", sectionId: null, sectionName: null, sectionCount: 0, rollNumber: 7, status: "active", enrolledAt: "2026-06-01T00:00:00.000Z", current: true }],
  };
  const noPhoto = { "GET /documents/students/s1/photo": () => ({ photo: null }) };

  it("shows the name, the class, the main facts, an Active Student card since the day they joined the class, and the tiles with the House", async () => {
    openPage({ "GET /students/s1": () => WITH_CLASS, ...noPhoto });
    const top = await screen.findByRole("region", { name: "Student summary" });
    expect(within(top).getByRole("heading", { name: "Asha Verma", level: 2 })).toBeInTheDocument();
    expect(within(top).getByText("Class 1")).toBeInTheDocument();
    expect(within(top).getByText("Admission No : ADM-2026-0001")).toBeInTheDocument();
    expect(within(top).getByText(/^Date of Birth : 14 May 2016 \(Age: \d+ years?\)$/)).toBeInTheDocument();
    expect(within(top).getByText("Gender : Female")).toBeInTheDocument();
    expect(within(top).getByText("Academic Year : 2026-2027")).toBeInTheDocument();
    const state = screen.getByRole("region", { name: "Student status" });
    expect(within(state).getByText("Active Student")).toBeInTheDocument();
    expect(within(state).getByText("In This Class Since")).toBeInTheDocument();
    expect(within(state).getByText("1 Jun 2026")).toBeInTheDocument();
    const tiles = screen.getByRole("group", { name: "Student at a glance" });
    expect(within(tiles).getByText("House").nextElementSibling).toHaveTextContent("Blue House");
    expect(within(tiles).getByText("Roll No.").nextElementSibling).toHaveTextContent("7");
    expect(within(tiles).getByText("Admission date").nextElementSibling).toHaveTextContent("1 Jun 2026");
    expect(within(tiles).getByText("Brothers and sisters").nextElementSibling).toHaveTextContent("0");
  });

  it("has the Academic Details (class, year, house, roll number) and no Recent activity", async () => {
    openPage({ "GET /students/s1": () => WITH_CLASS, ...noPhoto });
    const card = (await screen.findByRole("heading", { name: "Academic Details" })).closest("div")!.parentElement!;
    expect(within(card).getByText("Class", { selector: "dt" }).nextElementSibling).toHaveTextContent("Class 1");
    expect(within(card).getByText("House", { selector: "dt" }).nextElementSibling).toHaveTextContent("Blue House");
    expect(within(card).getByText("Roll number", { selector: "dt" }).nextElementSibling).toHaveTextContent("7");
    expect(screen.queryByText(/recent activity/i)).not.toBeInTheDocument();
  });

  it("a student with no photo has a girl drawn for Female, a boy for Male, a plain person for Other; a photo replaces the drawing", async () => {
    openPage({ "GET /students/s1": () => ASHA, ...noPhoto });
    const top = await screen.findByRole("region", { name: "Student summary" });
    await waitFor(() => expect(top.querySelector("svg[data-avatar]")).toHaveAttribute("data-avatar", "girl"));
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({ "GET /students/s1": () => ({ ...ASHA, gender: "Male" as const }), ...noPhoto });
    await waitFor(() => expect(screen.getByRole("region", { name: "Student summary" }).querySelector("svg[data-avatar]")).toHaveAttribute("data-avatar", "boy"));
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({ "GET /students/s1": () => ({ ...ASHA, gender: null }), ...noPhoto });
    await waitFor(() => expect(screen.getByRole("region", { name: "Student summary" }).querySelector("svg[data-avatar]")).toHaveAttribute("data-avatar", "neutral"));
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({ "GET /students/s1": () => ASHA, "GET /documents/students/s1/photo": () => ({ photo: "data:image/png;base64,AAAA" }) });
    expect(await screen.findByAltText("Photo of Asha Verma")).toHaveAttribute("src", "data:image/png;base64,AAAA");
    expect(screen.getByRole("region", { name: "Student summary" }).querySelector("svg[data-avatar]")).toBeNull();
  });

  it("the pencil on the photo is the one place to add or change it, for one who may edit students", async () => {
    openPage({ "GET /students/s1": () => ASHA, ...noPhoto });
    expect(await screen.findAllByRole("button", { name: "Add photo" })).toHaveLength(1);
    expect(screen.getByLabelText("Choose a photo")).toBeInTheDocument();
  });

  it("a student who left shows Inactive Student, with the day, and no way to change the photo", async () => {
    openPage({ "GET /students/s1": () => ({ ...ASHA, status: "inactive" as const, inactive: { at: "2026-10-25T10:30:00.000Z", by: { name: "Meena Singh", role: "school_admin" }, reason: null, transfer: null } }), ...noPhoto });
    const state = await screen.findByRole("region", { name: "Student status" });
    expect(within(state).getByText("Inactive Student")).toBeInTheDocument();
    expect(within(state).getByText("Inactive Since")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add photo" })).not.toBeInTheDocument();
  });
});

// 2026-12-23, owner: "Attendance button upar, Add a sibling ke left; ID card, Report card, Admit card, Certificate us naam wale card ke andar neeche".
describe("a student's page: where the attendance and the documents are", () => {
  it("Attendance is the first button at the top, before Add a sibling; the documents are at the bottom of the card with the photo and name", async () => {
    openPage();
    const summary = await screen.findByRole("region", { name: "Student summary" });
    const top = (await screen.findAllByRole("button")).map((b) => b.textContent?.trim());
    expect(top.indexOf("Attendance")).toBeGreaterThan(-1);
    expect(top.indexOf("Attendance")).toBe(top.indexOf("Add a sibling") - 1);
    // Not in the card: the card has the four documents, in this order (the photo has its own round button).
    const inCard = within(summary).getAllByRole("button").map((b) => b.textContent?.trim()).filter(Boolean);
    expect(inCard).toEqual(["ID card", "Report card", "Admit card", "Certificate"]);
    // And no row of documents of its own any more.
    expect(screen.queryByRole("group", { name: "Photo and documents" })).not.toBeInTheDocument();
  });

  it("the Attendance button stays in a year that is over (it only reads); a person who may not see attendance has none", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage();
    expect(await screen.findByRole("button", { name: "Attendance" })).toBeInTheDocument();
    store.dispatch(yearViewChanged(null));
    cleanup();
    openPage({}, "receptionist", ["students.view", "documents.view"]);
    expect(await screen.findByRole("heading", { name: ASHA.name, level: 2 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
  });
});
