import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { ENGLISH, MATHS } from "../../../test/timetableFixtures";
import type { StaffMember } from "../../../types";
import StaffAddPage from "../StaffAdd";

const MADE: StaffMember = {
  id: "new-staff",
  name: "Asha Rao",
  role: "receptionist",
  roleLabel: "Receptionist",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: null,
  mobile: null,
  gender: null,
  dateOfBirth: null,
  address: { line1: null, city: null, state: null, pincode: null },
  designation: null,
  employeeCode: null,
  joiningDate: null,
  status: "active",
  login: null,
};

function openPage(extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    // With login access the person's email is their login, Pending, and the answer says where the invitation went.
    "POST /staff/members": (body) => {
      const sent = body as { giveLogin?: boolean; email?: string };
      return {
        ...MADE,
        ...sent,
        login: sent.giveLogin ? { username: null, email: sent.email, isActive: true, pending: true } : null,
        ...(sent.giveLogin ? { invite: { email: sent.email, inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true } } : {}),
      };
    },
    // An Owner may add every one of the people who run the school (2026-12-14).
    "GET /staff/members/leader-options": () => ({
      roles: [
        { key: "chairman", label: "Chairman" },
        { key: "director", label: "Director" },
        { key: "principal", label: "Principal" },
        { key: "vice_principal", label: "Vice principal" },
      ],
      groups: [{ key: "students", label: "Students", items: [{ key: "students.view", label: "See students and their details" }] }],
      full: true,
      vicePrincipal: [],
    }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/new", element: <StaffAddPage /> },
      { path: "/staff", element: <p>All staff</p> },
    ],
    { initialEntries: ["/staff/new"] }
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
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const send = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Add staff" }));
const server = (status: number, message: string, code: string, details: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

async function chooseRole(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole("button", { name: /Role/ }));
  await user.click(await screen.findByRole("option", { name: label }));
}

/** Unticks Give login access (it is ticked as the page opens), for a person added without a login. */
const withoutLogin = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("checkbox", { name: "Give login access" }));

/** The role, the name and the mobile number: all a person without a login needs (the mobile became needed on 2026-12-06). */
async function fillRequired(user: ReturnType<typeof userEvent.setup>) {
  await chooseRole(user, "Receptionist");
  await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
  await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
}

describe("Add staff: a photo (optional)", () => {
  const photo = () => new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], "me.png", { type: "image/png" });

  it("a chosen photo is saved for the new staff member, after they are added", async () => {
    const { calls, user } = openPage({ "PUT /staff/members/new-staff/photo": () => ({ photo: "data:image/png;base64,aGk=" }) });
    await user.upload(screen.getByLabelText("Choose a photo"), photo());
    expect(await screen.findByRole("img", { name: /^Photo of/ })).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
    await chooseRole(user, "Receptionist");
    await withoutLogin(user);
    await send(user);
    await screen.findByText("Asha Rao is added");
    await waitFor(() => expect(writes(calls).map((c) => c.path)).toEqual(["/staff/members", "/staff/members/new-staff/photo"]));
  });

  it("with none chosen, nothing about a photo is asked", async () => {
    const { calls, user } = openPage();
    await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
    await chooseRole(user, "Receptionist");
    await withoutLogin(user);
    await send(user);
    await screen.findByText("Asha Rao is added");
    expect(calls.some((c) => c.path.endsWith("/photo"))).toBe(false);
  });
});

describe("Add staff", () => {
  it("opens as one page of boxes with Give login access (ticked, 2026-11-29), no username or password, and the Add staff button; asks the server only for the roles", async () => {
    const { calls } = openPage();
    expect(await screen.findByRole("heading", { name: "Add staff" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Mobile number/)).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Give login access" })).toBeChecked();
    expect(screen.queryByLabelText(/^Username/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add staff" })).toBeInTheDocument();
    // The Role list: the roles the school named (2026-11-26) and who may be given (2026-12-14), nothing else.
    await waitFor(() => expect(calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual(["GET /permissions/roles", "GET /staff/bus-choices", "GET /staff/members/leader-options", "GET /staff/members/settings"]));
  });

  it("ticked, the email is needed: nothing is sent without it", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await send(user);
    expect(await screen.findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Email/)).toHaveFocus());
    expect(writes(calls)).toHaveLength(0);
  });

  it("ticked with an email: sends login access, and afterwards says where the invitation went and that it is Pending", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await user.type(screen.getByLabelText(/^Email/), "Asha@School.Example");
    await send(user);
    expect(await screen.findByRole("heading", { name: "Asha Rao is added" })).toBeInTheDocument();
    expect(writes(calls)[0].body).toMatchObject({ email: "asha@school.example", giveLogin: true });
    expect(writes(calls)[0].body).not.toHaveProperty("login");
    const card = screen.getByRole("region", { name: "Login invitation" });
    expect(within(card).getByText(/Invitation sent to/)).toHaveTextContent("Invitation sent to asha@school.example");
    expect(within(card).getByText(/Pending until they open the link/)).toBeInTheDocument();
  });

  it("says what each role can do once it is chosen", async () => {
    const { user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await chooseRole(user, "Management");
    expect(await screen.findByText(/who looks at how the school is doing/)).toBeInTheDocument();
  });

  it("will not add with the role or the name missing, marks each in words, and sends nothing", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await send(user);
    // "Choose the role" is also the Select's placeholder: the message is the one in the alert under the box.
    expect(await screen.findByText("Enter the name")).toBeInTheDocument();
    expect(document.getElementById("staff-role-error")).toHaveTextContent("Choose the role");
    expect(document.getElementById("staff-name-error")).toHaveTextContent("Enter the name");
    expect(document.getElementById("staff-email-error")).toHaveTextContent("Enter the email: the login invitation is sent to it");
    // Without login access the email is only a contact: it is not asked.
    await withoutLogin(user);
    expect(document.getElementById("staff-email-error")).toBeNull();
    expect(writes(calls)).toHaveLength(0);
  });

  it("holds an email that is not one and a mobile that is not 10 digits, until they are right", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await withoutLogin(user);
    await user.type(screen.getByLabelText(/^Email/), "not-an-email");
    await user.clear(screen.getByLabelText(/^Mobile number/));
    await user.type(screen.getByLabelText(/^Mobile number/), "12345");
    await send(user);
    expect(await screen.findByText("Enter a valid email address")).toBeInTheDocument();
    expect(screen.getByText("Enter a 10-digit mobile number starting with 6, 7, 8 or 9")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("adds the person in one request without a login when it is unticked (no email needed, empty boxes as null)", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await withoutLogin(user);
    await send(user);
    expect(await screen.findByRole("heading", { name: "Asha Rao is added" })).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(1);
    expect(writes(calls)[0]).toMatchObject({
      method: "POST",
      path: "/staff/members",
      body: {
        name: "Asha Rao",
        role: "receptionist",
        email: null,
        mobile: "9876543210",
        designation: null,
        address: { line1: null, city: null, state: null, pincode: null },
      },
    });
    expect(writes(calls)[0].body).not.toHaveProperty("giveLogin");
    expect(writes(calls)[0].body).not.toHaveProperty("login");
    expect(screen.queryByRole("region", { name: "Login invitation" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to staff" })).toHaveAttribute("href", "/staff");
  });

  it("sends the email in lower case when one is given", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await user.type(screen.getByLabelText(/^Email/), "Asha@School.Example");
    await send(user);
    await screen.findByRole("heading", { name: "Asha Rao is added" });
    expect(writes(calls)[0].body).toMatchObject({ email: "asha@school.example" });
  });

  it("starts a clean form from Add another", async () => {
    const { user } = openPage();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await user.type(screen.getByLabelText(/^Email/), "asha@school.example");
    await withoutLogin(user);
    await send(user);
    await user.click(await screen.findByRole("button", { name: "Add another" }));
    expect(await screen.findByLabelText(/^Name/)).toHaveValue("");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("");
    expect(screen.getByRole("checkbox", { name: "Give login access" })).toBeChecked();
  });

  it("puts the server's refusal of an email that already has a login under the email box", async () => {
    const { user } = openPage({
      "POST /staff/members": server(409, "This email already has a login. Use another email, or leave it empty", "LOGIN_EMAIL_TAKEN", [{ path: "email", message: "This email already has a login. Use another email, or leave it empty" }]),
    });
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await user.type(screen.getByLabelText(/^Email/), "asha@school.example");
    await send(user);
    expect(await screen.findByText("This email already has a login. Use another email, or leave it empty")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText(/^Email/)).toHaveFocus());
    // Typing in the box clears the refusal.
    await user.type(screen.getByLabelText(/^Email/), "x");
    expect(screen.queryByText("This email already has a login. Use another email, or leave it empty")).not.toBeInTheDocument();
  });

  it("shows the server's words when the refusal names no box", async () => {
    const { user } = openPage({ "POST /staff/members": server(409, "A school can have up to 200 staff members.", "LIMIT_REACHED", []) });
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await withoutLogin(user);
    await send(user);
    expect(await screen.findByText("A school can have up to 200 staff members.")).toBeInTheDocument();
  });
});

describe("Add staff: the order of the boxes, the roles, Other, and a person who also teaches (2026-11-08)", () => {
  const openWithSubjects = (extra: Record<string, Handler> = {}) => openPage({ "GET /subjects": () => ({ items: [MATHS, ENGLISH] }), ...extra });

  it("asks the person first (name, date of birth, gender, mobile, email, login access), then the address, then the role, the designation and the employee code", async () => {
    openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    const ids = ["name", "dateOfBirth", "gender", "mobile", "email", "giveLogin", "addressLine1", "role", "designation", "employeeCode", "joiningDate"].map((key) => (key === "giveLogin" ? "staff-giveLogin" : `staff-${key}-label`));
    const labels = ids.map((id) => document.getElementById(id));
    labels.forEach((label, i) => expect(label, ids[i]).not.toBeNull());
    for (let i = 1; i < labels.length; i++) {
      expect(labels[i - 1]!.compareDocumentPosition(labels[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${ids[i - 1]} before ${ids[i]}`).toBeTruthy();
    }
  });

  it("the Role dropdown lists every kind of staff a school has besides teachers, with Other last", async () => {
    const { user } = openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    await user.click(screen.getByRole("button", { name: /Role/ }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent?.trim());
    expect(options).toEqual([
      "Chairman",
      "Director",
      "Principal",
      "Vice principal",
      "Accountant",
      "Receptionist",
      "Management",
      "Coordinator",
      "Clerk / office staff",
      "Librarian",
      "Lab assistant",
      "Counsellor",
      "Nurse",
      "IT / computer support",
      "Transport manager",
      "Driver",
      "Security guard",
      "Peon / attendant",
      "Housekeeping",
      "Hostel warden",
      "Other",
    ]);
    expect(options).not.toContain("Teacher");
  });

  it("the roles the school made (Permissions > New role, 2026-11-26) are in the Role list before Other; one is sent as Other with its name", async () => {
    const { calls, user } = openWithSubjects({
      "GET /permissions/roles": () => ({ items: [{ key: "other:gardener", label: "Gardener" }, { key: "other:sports coach", label: "Sports Coach" }] }),
    });
    await screen.findByRole("heading", { name: "Add staff" });
    await user.click(screen.getByRole("button", { name: /Role/ }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent?.trim());
    expect(options.slice(-3)).toEqual(["Gardener", "Sports Coach", "Other"]);
    await user.click(screen.getByRole("option", { name: "Sports Coach" }));
    // Its name is known: no Role name box.
    expect(screen.queryByLabelText(/^Role name/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
    await withoutLogin(user);
    await send(user);
    expect(await screen.findByRole("heading", { name: "Asha Rao is added" })).toBeInTheDocument();
    expect(writes(calls)[0].body).toMatchObject({ role: "other", roleOther: "Sports Coach" });
  });

  it("Other asks for a role name of the school's own (in a box that only appears for it), and sends it", async () => {
    const { calls, user } = openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    expect(screen.queryByLabelText(/^Role name/)).not.toBeInTheDocument();
    await chooseRole(user, "Other");
    const box = await screen.findByLabelText(/^Role name/);
    await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
    await withoutLogin(user);
    await send(user);
    expect(document.getElementById("staff-roleOther-error")).toHaveTextContent("Enter the role's name");
    expect(writes(calls)).toHaveLength(0);
    await user.type(box, "Lab technician");
    await send(user);
    expect(await screen.findByRole("heading", { name: "Asha Rao is added" })).toBeInTheDocument();
    expect(writes(calls)[0].body).toMatchObject({ role: "other", roleOther: "Lab technician", alsoTeacher: false, subjectIds: [] });
  });

  it("Also a teacher is off to start with; switched on it asks the subjects they teach, and sends both", async () => {
    const { calls, user } = openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    const also = screen.getByRole("switch", { name: "Also a teacher" });
    expect(also).toHaveAttribute("aria-checked", "false");
    expect(screen.queryByRole("group", { name: "Subjects they can teach" })).not.toBeInTheDocument();
    await fillRequired(user);
    await withoutLogin(user);
    await user.click(also);
    expect(also).toHaveAttribute("aria-checked", "true");
    const subjects = await screen.findByRole("group", { name: "Subjects they can teach" });
    await user.click(await within(subjects).findByRole("button", { name: "Mathematics" }));
    await send(user);
    expect(await screen.findByRole("heading", { name: "Asha Rao is added" })).toBeInTheDocument();
    expect(writes(calls)[0].body).toMatchObject({ role: "receptionist", alsoTeacher: true, subjectIds: ["maths"] });
  });

  it("switching it off again forgets the subjects", async () => {
    const { calls, user } = openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    await fillRequired(user);
    await withoutLogin(user);
    await user.click(screen.getByRole("switch", { name: "Also a teacher" }));
    await user.click(await screen.findByRole("button", { name: "Mathematics" }));
    await user.click(screen.getByRole("switch", { name: "Also a teacher" }));
    await send(user);
    await screen.findByRole("heading", { name: "Asha Rao is added" });
    expect(writes(calls)[0].body).toMatchObject({ alsoTeacher: false, subjectIds: [] });
  });

  it("a Principal who also teaches is told they keep the Principal login; another role is told nothing of the sort", async () => {
    const { user } = openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    await user.click(screen.getByRole("switch", { name: "Also a teacher" }));
    await chooseRole(user, "Principal");
    expect(await screen.findByText(/keeps the Principal login/)).toBeInTheDocument();
    await chooseRole(user, "Management");
    expect(screen.queryByText(/keeps the .* login/)).not.toBeInTheDocument();
    // An Accountant who teaches signs in as a teacher, with the accountant's permissions on top (the server's rule since 2026-11-26).
    await chooseRole(user, "Accountant");
    expect(screen.queryByText(/keeps the .* login/)).not.toBeInTheDocument();
  });

  it("keeps the joining date, after the employee code", async () => {
    openWithSubjects();
    await screen.findByRole("heading", { name: "Add staff" });
    const code = document.getElementById("staff-employeeCode-label")!;
    const joining = document.getElementById("staff-joiningDate-label")!;
    expect(code.compareDocumentPosition(joining) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});
