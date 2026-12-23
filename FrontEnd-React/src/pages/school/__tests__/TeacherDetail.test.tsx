import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { UserRole } from "../../../types";
import { DEV, ENGLISH, MATHS, MEENA } from "../../../test/timetableFixtures";
import type { PersonYearSummary, Teacher } from "../../../types";
import TeacherDetailPage from "../TeacherDetail";

const FULL: Teacher = {
  ...MEENA,
  gender: "Female",
  dateOfBirth: "1988-07-14",
  email: "meena@school.example",
  address: { line1: "12, MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  designation: "TGT (Trained graduate teacher)",
  qualification: "M.Sc., B.Ed.",
  experienceYears: 9,
  joiningDate: "2019-06-17",
  employmentType: "full_time",
  maxPeriodsPerDay: 6,
  offDays: [6],
  login: { username: "meena.singh", email: null, isActive: true, pending: false },
};

function openPage(teacher: Teacher, extra: Record<string, Handler> = {}, who?: { role: UserRole; permissions: string[] }, tab = "") {
  // The school admin unless a test signed somebody in first: the page asks who is looking (what the school allowed them).
  if (who) signInAs(who.role, who.permissions);
  else if (!store.getState().auth.user) signInAs("school_admin");
  const calls = fakeApi({
    [`GET /staff/teachers/${teacher.id}`]: () => teacher,
    [`GET /staff/teachers/${teacher.id}/classes`]: () => ({ classTeacherOf: [], subjects: [] }),
    "GET /staff/teachers": () => ({ items: [teacher, DEV] }),
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/school/teachers/:id", element: <TeacherDetailPage /> },
      { path: "/school/teachers/:id/edit", element: <p>Change a teacher</p> },
      { path: "/school/teachers", element: <p>The teachers</p> },
      { path: "/school/timetable/teacher/:teacherId", element: <p>The week</p> },
    ],
    { initialEntries: [`/school/teachers/${teacher.id}${tab}`] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

afterEach(() => {
  signOut();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  store.dispatch(signedOut());
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const server = (status: number, message: string, code?: string, details?: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("A teacher's page", () => {
  it("shows everything the school keeps about the teacher, in cards", async () => {
    openPage(FULL);
    expect(await screen.findByRole("heading", { name: "Meena Singh" })).toBeInTheDocument();
    const personal = screen.getByRole("region", { name: "Personal" });
    expect(personal).toHaveTextContent("Female");
    expect(personal).toHaveTextContent("14 Jul 1988");
    expect(personal).toHaveTextContent("98765 43210");
    expect(personal).toHaveTextContent("meena@school.example");
    expect(personal).toHaveTextContent("12, MG Road, Bhopal, Madhya Pradesh, 462001");
    const job = screen.getByRole("region", { name: "Job" });
    expect(job).toHaveTextContent("T-1");
    expect(job).toHaveTextContent("TGT (Trained graduate teacher)");
    expect(job).toHaveTextContent("M.Sc., B.Ed.");
    expect(job).toHaveTextContent("9 years");
    expect(job).toHaveTextContent("17 Jun 2019");
    expect(job).toHaveTextContent("Full time");
    const teaching = screen.getByRole("region", { name: "Teaching" });
    expect(await within(teaching).findByText("Mathematics")).toBeInTheDocument();
    expect(teaching).toHaveTextContent("2 classes · 12 periods a week");
    expect(teaching).toHaveTextContent("6");
    expect(within(teaching).getByText("Sat")).toBeInTheDocument();
  });

  it("shows a dash for what was not given", async () => {
    openPage(DEV);
    const personal = await screen.findByRole("region", { name: "Personal" });
    expect(within(personal).getAllByText("Not given").length).toBeGreaterThan(3);
  });

  it("asks for the teacher once and the subjects once; their classes only when the Classes & subjects tab is opened", async () => {
    const { calls } = openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    await screen.findByText("Mathematics");
    expect(calls.filter((c) => c.method === "GET").map((c) => c.path).sort()).toEqual(["/staff/teachers/meena", "/staff/teachers/meena/documents", "/staff/teachers/meena/photo", "/staff/teachers/meena/resume", "/staff/teachers/settings", "/subjects"]);
  });

  it("asks for the classes once when the Classes & subjects tab is opened", async () => {
    const { calls } = openPage(FULL, {}, undefined, "?tab=classes");
    await screen.findByRole("heading", { name: "Meena Singh" });
    await screen.findByRole("button", { name: "Assign class" });
    expect(calls.filter((c) => c.path === "/staff/teachers/meena/classes")).toHaveLength(1);
  });

  it("has the week in its Timetable tab and the change form on its Change link", async () => {
    openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    expect(screen.getByRole("tab", { name: /Timetable/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change" })).toHaveAttribute("href", "/school/teachers/meena/edit");
  });

  it("says when the teacher is not found", async () => {
    openPage(FULL, { "GET /staff/teachers/meena": server(404, "Teacher not found", "TEACHER_NOT_FOUND") });
    expect(await screen.findByText("Teacher not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All teachers" })).toHaveAttribute("href", "/school/teachers");
  });
});

describe("A teacher's login (2026-11-26: their email and an invitation; the school never sets a password)", () => {
  const invite = (email: string) => ({ email, inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true });

  it("shows an older login's username and that it works, but never a password; Send password link is its button", async () => {
    openPage(FULL);
    const card = await screen.findByRole("region", { name: "Login" });
    expect(card).toHaveTextContent("meena.singh");
    expect(card).toHaveTextContent("Active");
    expect(card).not.toHaveTextContent(/password:/i);
    expect(within(card).getByRole("button", { name: "Send password link" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New password|Change username|Make a login/ })).not.toBeInTheDocument();
  });

  it("shows the email of a login and that it is Pending until the invitation is opened; Resend invitation sends it again to that email", async () => {
    const pending = { ...FULL, login: { username: null, email: "meena@school.example", isActive: true, pending: true } };
    const { calls, user } = openPage(pending, { "POST /staff/teachers/meena/login": () => ({ ...pending, invite: invite("meena@school.example") }) });
    const card = await screen.findByRole("region", { name: "Login" });
    expect(card).toHaveTextContent("meena@school.example");
    expect(card).toHaveTextContent("Pending");
    await user.click(within(card).getByRole("button", { name: "Resend invitation" }));
    const d = await screen.findByRole("dialog", { name: "Resend invitation to Meena Singh" });
    expect(within(d).getByLabelText(/^Email/)).toHaveValue("meena@school.example");
    // Pending: a wrong address can still be corrected here.
    expect(within(d).getByLabelText(/^Email/)).toBeEnabled();
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/staff/teachers/meena/login", body: { email: "meena@school.example" } });
    expect(await within(d).findByRole("region", { name: "Login invitation" })).toHaveTextContent("Invitation sent to meena@school.example");
  });

  it("once the password is set the email cannot be changed (2026-11-30): its box is off, says why, and the link goes to that email", async () => {
    const active = { ...FULL, login: { username: null, email: "meena@school.example", isActive: true, pending: false } };
    const { calls, user } = openPage(active, { "POST /staff/teachers/meena/login": () => ({ ...active, invite: invite("meena@school.example") }) });
    const card = await screen.findByRole("region", { name: "Login" });
    await user.click(within(card).getByRole("button", { name: "Send password link" }));
    const d = await screen.findByRole("dialog", { name: "Send Meena Singh a password link" });
    expect(within(d).getByLabelText(/^Email/)).toBeDisabled();
    expect(within(d).getByLabelText(/^Email/)).toHaveValue("meena@school.example");
    expect(d).toHaveTextContent("Their password is set: the login email cannot be changed");
    await user.click(within(d).getByRole("button", { name: "Send link" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/teachers/meena/login", body: { email: "meena@school.example" } });
  });

  const ACTIVE = { ...FULL, login: { username: null, email: "meena@school.example", isActive: true, pending: false } };

  it("Reset login (2026-12-01): says what happens, asks for the new email, sends it in one request and shows where the invitation went", async () => {
    const { calls, user } = openPage(ACTIVE, { "POST /staff/teachers/meena/login/reset": () => ({ ...ACTIVE, invite: invite("meena.new@school.example") }) });
    const card = await screen.findByRole("region", { name: "Login" });
    await user.click(within(card).getByRole("button", { name: "Reset login" }));
    const d = await screen.findByRole("dialog", { name: "Reset Meena Singh's login" });
    expect(d).toHaveTextContent("Their old password stops working and they are signed out at once. Their records stay.");
    expect(within(d).getByLabelText(/^New email/)).toHaveValue("");
    expect(within(d).getByLabelText(/^New email/)).toBeEnabled();
    await user.click(within(d).getByRole("button", { name: "Reset login" }));
    expect(await within(d).findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(d).getByLabelText(/^New email/), "Meena.New@School.Example");
    await user.click(within(d).getByRole("button", { name: "Reset login" }));
    expect(await within(d).findByRole("region", { name: "Login invitation" })).toHaveTextContent("Invitation sent to meena.new@school.example");
    expect(writes(calls)).toEqual([expect.objectContaining({ method: "POST", path: "/staff/teachers/meena/login/reset", body: { email: "meena.new@school.example" } })]);
  });

  it("Reset login shows a refused email under its box", async () => {
    const message = "This email already has a login. Use another email, or leave it empty";
    const { user } = openPage(ACTIVE, { "POST /staff/teachers/meena/login/reset": server(409, message, "LOGIN_EMAIL_TAKEN", [{ path: "email", message }]) });
    await user.click(await screen.findByRole("button", { name: "Reset login" }));
    const d = await screen.findByRole("dialog", { name: "Reset Meena Singh's login" });
    await user.type(within(d).getByLabelText(/^New email/), "taken@school.example");
    await user.click(within(d).getByRole("button", { name: "Reset login" }));
    expect(await within(d).findByText(message)).toBeInTheDocument();
  });

  it.each([
    ["a Pending login", { ...FULL, login: { username: null, email: "meena@school.example", isActive: true, pending: true } }],
    ["a teacher with no login", { ...FULL, login: null }],
    ["a teacher who has left", { ...ACTIVE, isActive: false, load: { sections: 0, periodsAllotted: 0 }, login: { ...ACTIVE.login, isActive: false } }],
  ])("has no Reset login for %s", async (_what, teacher) => {
    openPage(teacher);
    await screen.findByRole("region", { name: "Login" });
    expect(screen.queryByRole("button", { name: "Reset login" })).not.toBeInTheDocument();
  });

  it.each([
    ["a person allowed to change teachers", "receptionist" as UserRole, ["teachers.view", "teachers.edit"]],
  ])("keeps Reset login for the school admin: not for %s", async (_who, role, permissions) => {
    if (permissions) signInAs(role, permissions);
    else signInAs(role);
    openPage(ACTIVE);
    const card = await screen.findByRole("region", { name: "Login" });
    expect(within(card).queryByRole("button", { name: "Reset login" })).not.toBeInTheDocument();
  });

  it.each([
    ["the principal, who has full access", "principal" as UserRole, undefined],
    ["whoever the school gave that box", "receptionist" as UserRole, ["teachers.view", "logins.reset"]],
  ])("gives Reset login to %s (2026-12-20)", async (_who, role, permissions) => {
    if (permissions) signInAs(role, permissions);
    else signInAs(role);
    openPage(ACTIVE);
    const card = await screen.findByRole("region", { name: "Login" });
    expect(within(card).getByRole("button", { name: "Reset login" })).toBeInTheDocument();
  });

  it("an older login with only a username can still be given its first email", async () => {
    const { user } = openPage({ ...FULL, email: null });
    const card = await screen.findByRole("region", { name: "Login" });
    await user.click(within(card).getByRole("button", { name: "Send password link" }));
    const d = await screen.findByRole("dialog", { name: "Send Meena Singh a password link" });
    expect(within(d).getByLabelText(/^Email/)).toBeEnabled();
  });

  it("says the login is closed for a teacher who has left, offers no login button, and brings the teacher back", async () => {
    const left = { ...FULL, isActive: false, load: { sections: 0, periodsAllotted: 0 }, login: { username: "meena.singh", email: null, isActive: false, pending: false } };
    const { calls, user } = openPage(left, { "PATCH /staff/teachers/meena": () => ({ ...left, isActive: true, login: { username: "meena.singh", email: null, isActive: true, pending: false } }) });
    const card = await screen.findByRole("region", { name: "Login" });
    expect(card).toHaveTextContent("Closed");
    expect(within(card).queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("Left")).toBeInTheDocument();
    // One click does nothing: the window asks, and its box must be ticked.
    await user.click(screen.getByRole("button", { name: "Bring back" }));
    const ask = await screen.findByRole("dialog", { name: "Bring Meena Singh back?" });
    expect(within(ask).getByRole("button", { name: "Bring back" })).toBeDisabled();
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("checkbox", { name: "Yes, bring Meena Singh back" }));
    await user.click(within(ask).getByRole("button", { name: "Bring back" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/teachers/meena", body: { isActive: true } });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("closing the question brings nobody back, and the box starts empty again", async () => {
    const left = { ...FULL, isActive: false, load: { sections: 0, periodsAllotted: 0 } };
    const { calls, user } = openPage(left);
    await user.click(await screen.findByRole("button", { name: "Bring back" }));
    await user.click(screen.getByRole("checkbox", { name: "Yes, bring Meena Singh back" }));
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Bring back" }));
    expect(screen.getByRole("checkbox", { name: "Yes, bring Meena Singh back" })).not.toBeChecked();
    expect(writes(calls)).toHaveLength(0);
  });

  it("keeps the photo and the resume of a teacher who left as they are: the buttons are off", async () => {
    const kept = { "GET /staff/teachers/meena/resume": () => ({ resume: null }), "GET /staff/teachers/meena/photo": () => ({ photo: null }), "GET /staff/teachers/meena/documents": () => ({ documents: [] }) };
    openPage({ ...FULL, isActive: false }, kept);
    expect(await screen.findByRole("button", { name: "Upload resume" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Add photo" })).toBeDisabled();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage(FULL, kept);
    expect(await screen.findByRole("button", { name: "Upload resume" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add photo" })).toBeEnabled();
  });

  it("gives a teacher with no login (a bulk upload) login access with the email they have, in one request", async () => {
    const bare = { ...MEENA, email: "meena@school.example" };
    const { calls, user } = openPage(bare, {
      "POST /staff/teachers/meena/login": () => ({ ...bare, login: { username: null, email: "meena@school.example", isActive: true, pending: true }, invite: invite("meena@school.example") }),
    });
    const card = await screen.findByRole("region", { name: "Login" });
    expect(card).toHaveTextContent("No login");
    await user.click(within(card).getByRole("button", { name: "Give login access" }));
    const d = await screen.findByRole("dialog", { name: "Give login access to Meena Singh" });
    expect(within(d).getByLabelText(/^Email/)).toHaveValue("meena@school.example");
    expect(within(d).queryByLabelText(/^Username/)).not.toBeInTheDocument();
    expect(within(d).queryByLabelText(/^Password/)).not.toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/staff/teachers/meena/login", body: { email: "meena@school.example" } });
    expect(await within(d).findByRole("region", { name: "Login invitation" })).toBeInTheDocument();
  });

  it("asks for the email when the teacher has none, and will not send without a right one", async () => {
    const { calls, user } = openPage({ ...DEV, id: "dev" }, {
      "POST /staff/teachers/dev/login": (body) => ({ ...DEV, login: { username: null, email: (body as { email: string }).email, isActive: true, pending: true }, invite: invite((body as { email: string }).email) }),
    });
    const card = await screen.findByRole("region", { name: "Login" });
    await user.click(within(card).getByRole("button", { name: "Give login access" }));
    const d = await screen.findByRole("dialog", { name: "Give login access to Dev Patel" });
    expect(within(d).getByLabelText(/^Email/)).toHaveValue("");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    expect(await within(d).findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    await user.type(within(d).getByLabelText(/^Email/), "dev@");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    expect(await within(d).findByText("Enter a valid email address")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(d).getByLabelText(/^Email/), "school.example");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toEqual({ email: "dev@school.example" });
  });

  it("shows the server's reason under the email, and keeps the dialog", async () => {
    const message = "This email already has a login. Use another email, or leave it empty";
    const { user } = openPage({ ...MEENA, email: "taken@school.example" }, { "POST /staff/teachers/meena/login": server(409, message, "LOGIN_EMAIL_TAKEN", [{ path: "email", message }]) });
    await user.click(await screen.findByRole("button", { name: "Give login access" }));
    const d = await screen.findByRole("dialog");
    await user.click(within(d).getByRole("button", { name: "Send invitation" }));
    expect(await within(d).findByText(message)).toBeInTheDocument();
    expect(within(d).queryByRole("region", { name: "Login invitation" })).not.toBeInTheDocument();
  });
});

describe("A teacher who is also on the Staff list (2026-12-20)", () => {
  it("gets no Give login access here: the server gives it from the Staff page alone", async () => {
    openPage({ ...DEV, login: null, onStaff: true });
    const card = await screen.findByRole("region", { name: "Login" });
    expect(card).toHaveTextContent("See the Staff page");
    expect(within(card).queryByRole("button", { name: "Give login access" })).not.toBeInTheDocument();
  });
});

describe("Has left for a teacher who is also on the Staff list (2026-12-20)", () => {
  const who = (extra: string[]) => ({ role: "receptionist" as UserRole, permissions: ["teachers.view", "teachers.edit", ...extra] });

  it("needs the box for making staff inactive", async () => {
    openPage({ ...DEV, onStaff: true }, {}, who(["staff.status"]));
    expect(await screen.findByRole("button", { name: "Has left" })).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({ ...DEV, onStaff: true }, {}, who([]));
    await screen.findByRole("heading", { name: DEV.name, level: 1 });
    expect(screen.queryByRole("button", { name: "Has left" })).not.toBeInTheDocument();
  });

  it("is the admin's alone for one who runs the school", async () => {
    openPage({ ...DEV, onStaff: true, runsSchool: true }, {}, { role: "principal", permissions: [] });
    await screen.findByRole("heading", { name: DEV.name, level: 1 });
    expect(screen.queryByRole("button", { name: "Has left" })).not.toBeInTheDocument();
  });
});

describe("Someone on the Staff list who was stopped from teaching (2026-12-20)", () => {
  it("is not shown as left, and is not brought back from here", async () => {
    openPage({ ...DEV, login: null, isActive: false, onStaff: true, stoppedTeaching: true });
    await screen.findByRole("heading", { name: DEV.name, level: 1 });
    expect(screen.getByText("Not teaching now")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Bring back" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Experience letter" })).not.toBeInTheDocument();
  });
});

describe("A teacher who leaves, from their page", () => {
  it("is marked as left after a question", async () => {
    const dev = { ...DEV, login: { username: "dev.patel", email: null, isActive: true, pending: false } };
    const { calls, user } = openPage(dev, { "PATCH /staff/teachers/dev": () => ({ ...dev, isActive: false }) });
    await user.click(await screen.findByRole("button", { name: "Has left" }));
    const d = await screen.findByRole("dialog", { name: "Dev Patel has left?" });
    await user.click(within(d).getByRole("button", { name: "Yes, they have left" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/teachers/dev", body: { isActive: false } });
  });

  it("with classes too has no Give classes button: classes are given on the class's timetable (2026-12-11)", async () => {
    openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    expect(screen.getByRole("button", { name: "Has left" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Give classes" })).not.toBeInTheDocument();
  });
});

describe("A teacher who teaches in more than one medium", () => {
  const SIDES = [
    { id: "t1", label: "English Medium" },
    { id: "t2", label: "Hindi Medium" },
  ];
  const signIn = (role: string, mediums: typeof SIDES = SIDES) =>
    store.dispatch(
      sessionStarted({
        user: { id: "u1", name: "Asha", email: "a@school.example", username: null, role, tenantId: "t1", emailVerifiedAt: null },
        tenant: { id: "t1", name: "Sunrise", approvalStatus: "approved", isActive: true, mediums },
      } as never)
    );
  const list = (teaches: boolean) => ({
    items: [
      { id: "t1", label: "English Medium", here: true, teaches: true },
      { id: "t2", label: "Hindi Medium", here: false, teaches },
    ],
  });
  const asked = (calls: Call[]) => calls.some((c) => c.path === `/staff/teachers/${FULL.id}/mediums`);

  it("the administrator sees where they teach, and can add the other medium", async () => {
    signIn("school_admin");
    let teaches = false;
    const { calls, user } = openPage(FULL, {
      [`GET /staff/teachers/${FULL.id}/mediums`]: () => list(teaches),
      [`POST /staff/teachers/${FULL.id}/mediums`]: () => {
        teaches = true;
        return list(true);
      },
    });
    const card = await screen.findByRole("region", { name: "Teaches in" });
    expect(within(card).getByText("This medium")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Add to Hindi Medium" }));
    expect(await within(card).findByText("Teaches here")).toBeInTheDocument();
    expect(writes(calls)).toMatchObject([{ method: "POST", body: { mediumId: "t2" } }]);
    expect(await screen.findByText("Meena Singh now teaches in Hindi Medium")).toBeInTheDocument();
  });

  it("says what the server refuses", async () => {
    signIn("school_admin");
    const { user } = openPage(FULL, {
      [`GET /staff/teachers/${FULL.id}/mediums`]: () => list(false),
      [`POST /staff/teachers/${FULL.id}/mediums`]: server(409, "Meena Singh has no login yet. Make a login first.", "TEACHER_HAS_NO_LOGIN"),
    });
    await user.click(await screen.findByRole("button", { name: "Add to Hindi Medium" }));
    expect(await screen.findByText("Meena Singh has no login yet. Make a login first.")).toBeInTheDocument();
  });

  it("offers nothing for a teacher who has left", async () => {
    signIn("school_admin");
    openPage({ ...FULL, isActive: false }, { [`GET /staff/teachers/${FULL.id}/mediums`]: () => list(false) });
    const card = await screen.findByRole("region", { name: "Teaches in" });
    expect(within(card).queryByRole("button", { name: "Add to Hindi Medium" })).not.toBeInTheDocument();
  });

  it("is not asked for in a school with one medium", async () => {
    signIn("school_admin", []);
    const { calls } = openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    expect(screen.queryByRole("region", { name: "Teaches in" })).not.toBeInTheDocument();
    expect(asked(calls)).toBe(false);
  });

  it("is not shown to a teacher looking at a colleague", async () => {
    signIn("teacher");
    const { calls } = openPage(FULL);
    await screen.findByRole("heading", { name: "Meena Singh" });
    expect(asked(calls)).toBe(false);
  });
});

describe("a teacher's page for a person the school allowed (Permissions)", () => {
  const reception = (permissions: string[]) => ({ role: "receptionist" as UserRole, permissions });

  it("a person who may only see teachers reads their details, classes and login, and has nothing to change", async () => {
    openPage(FULL, {}, reception(["teachers.view"]));
    expect(await screen.findByRole("heading", { name: FULL.name, level: 1 })).toBeInTheDocument();
    for (const name of ["Change", "Give classes", "Has left", "Assign class", "Send password link", "Give login access", "Resend invitation", "Week"]) {
      expect(screen.queryByRole("button", { name }) ?? screen.queryByRole("link", { name }), name).toBeNull();
    }
  });

  it("allowed to change them, they get Change, Has left, Assign class, and the login's buttons", async () => {
    openPage(FULL, {}, reception(["teachers.view", "teachers.edit"]));
    expect(await screen.findByRole("link", { name: "Change" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send password link" })).toBeInTheDocument();
    // The week is the timetable's: its own permission, so there is no Timetable tab. Assign class is in the Classes & subjects tab.
    expect(screen.queryByRole("tab", { name: /Timetable/ })).not.toBeInTheDocument();
    cleanup();
    // Assign class is done on the class's timetable, so it needs that permission too.
    openPage(FULL, {}, reception(["teachers.view", "teachers.edit", "timetable.edit"]), "?tab=classes");
    expect(await screen.findByRole("button", { name: "Assign class" })).toBeInTheDocument();
  });

  it("the week of the teacher is for the people who make timetables", async () => {
    openPage(FULL, {}, reception(["teachers.view", "timetable.edit"]));
    expect(await screen.findByRole("tab", { name: /Timetable/ })).toBeInTheDocument();
  });
});

describe("A teacher's attendance for the session (2026-12-23)", () => {
  const SUMMARY: PersonYearSummary = {
    person: { id: FULL.id, name: "Meena Singh" },
    year: "2026-2027",
    from: "2026-04-01",
    to: "2027-03-31",
    today: "2026-12-23",
    workingDays: { total: 298, sofar: 219 },
    present: 200,
    absent: 9,
    leave: 6,
    notCounted: 4,
    beforeJoining: 0,
    noLogin: 4,
    off: 0,
    percent: 96,
    paidLeave: null,
    months: [
      { month: "2026-11", total: 24, gone: 24, present: 21, absent: 1, leave: 2, notCounted: 0, percent: 95 },
      { month: "2026-12", total: 20, gone: 17, present: 13, absent: 0, leave: 0, notCounted: 4, percent: 100 },
    ],
  };

  it("an Attendance button opens the session: working days, days gone, present, absent, leave, the percentage and each month", async () => {
    const { calls, user } = openPage(FULL, { [`GET /attendance/teachers/${FULL.id}/summary`]: () => SUMMARY });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    expect(calls.filter((c) => c.path === `/attendance/teachers/${FULL.id}/summary`)).toHaveLength(1);
    const dialog = await screen.findByRole("dialog", { name: "Attendance" });
    const figures = await within(dialog).findByRole("group", { name: "Attendance of the session" });
    expect(within(figures).getByText("Working days").nextElementSibling).toHaveTextContent("298");
    expect(within(figures).getByText("Days gone").nextElementSibling).toHaveTextContent("219");
    expect(within(figures).getByText("Present").nextElementSibling).toHaveTextContent("200");
    expect(within(figures).getByText("Absent").nextElementSibling).toHaveTextContent("9");
    expect(within(figures).getByText("Leave").nextElementSibling).toHaveTextContent("6");
    expect(within(figures).getByText("Attendance").nextElementSibling).toHaveTextContent("96%");
    expect(within(dialog).getByText("Not counted: 4 days with no login to mark with.")).toBeInTheDocument();
    const rows = within(within(dialog).getByRole("table", { name: "Month by month" })).getAllByRole("row");
    expect(rows[2]).toHaveTextContent("December 2026");
    await user.click(within(dialog).getByRole("tab", { name: "Monthly" }));
    const month = within(dialog).getByRole("group", { name: "Attendance of the month" });
    expect(within(month).getByText("Working days").nextElementSibling).toHaveTextContent("20");
    expect(within(month).getByText("Days gone").nextElementSibling).toHaveTextContent("17");
    expect(within(dialog).getByText("4 days are not counted for Meena Singh.")).toBeInTheDocument();
  });

  it("with a paid leave rule, says the paid days allowed, taken, not paid and left, and the month's paid and not paid", async () => {
    const withRule: PersonYearSummary = { ...SUMMARY, paidLeave: { allowed: 8, used: 6, unpaid: 0, left: 2, perMonth: 1, usedFromHalfDays: 1, halfDays: 2, halfDayCut: 0.5, halfDayUsesLeave: true }, months: SUMMARY.months.map((m, i) => ({ ...m, paidLeave: m.leave + (i === 1 ? 0.5 : 0), paidFromHalfDays: i === 1 ? 0.5 : 0, paidLeftInMonth: i === 1 ? 0.5 : 1, unpaidLeave: 0 })) };
    const { user } = openPage(FULL, { [`GET /attendance/teachers/${FULL.id}/summary`]: () => withRule });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    const dialog = await screen.findByRole("dialog", { name: "Attendance" });
    const paid = await within(dialog).findByRole("group", { name: "Paid leave" });
    expect(within(paid).getByText("Paid leave allowed in the session").nextElementSibling).toHaveTextContent("8");
    // The 6 days taken are said in two: those the leave days took (5) and those the half days took (1).
    expect(within(paid).getByText("Paid by leave days").nextElementSibling).toHaveTextContent("5");
    expect(within(paid).getByText("Paid by half days").nextElementSibling).toHaveTextContent("1");
    expect(within(paid).getByText("Leave not paid").nextElementSibling).toHaveTextContent("0");
    expect(within(paid).getByText("Paid leave left").nextElementSibling).toHaveTextContent("2");
    expect(within(within(dialog).getByRole("table", { name: "Month by month" })).getByRole("columnheader", { name: "Not paid" })).toBeInTheDocument();
    // The school's limit a month and its half day rule are said under the table.
    expect(within(dialog).getByText(/Paid leave is at most 1 day a month\./)).toBeInTheDocument();
    expect(within(dialog).getByText(/2 half days take half a day of paid leave each\./)).toBeInTheDocument();
    expect(within(dialog).getByText(/costs half a day.s pay\./)).toBeInTheDocument();
    await user.click(within(dialog).getByRole("tab", { name: "Monthly" }));
    // A month says what it took and what it could still pay.
    const month = within(dialog).getByRole("group", { name: "Paid leave" });
    expect(within(month).getByText("Paid by leave days").nextElementSibling).toHaveTextContent("0");
    expect(within(month).getByText("Paid by half days").nextElementSibling).toHaveTextContent("0.5");
    expect(within(month).getByText("Paid leave left this month").nextElementSibling).toHaveTextContent("0.5");
    expect(within(month).getByText("Paid leave left in the session").nextElementSibling).toHaveTextContent("2");
  });

  it("says nothing of paid leave while the school has no rule", async () => {
    const { user } = openPage(FULL, { [`GET /attendance/teachers/${FULL.id}/summary`]: () => SUMMARY });
    await user.click(await screen.findByRole("button", { name: "Attendance" }));
    await screen.findByRole("dialog", { name: "Attendance" });
    expect(screen.queryByRole("group", { name: "Paid leave" })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Not paid" })).not.toBeInTheDocument();
  });

  it("only who may see a teachers' attendance gets the button", async () => {
    openPage(FULL, {}, { role: "receptionist", permissions: ["teachers.view"] });
    expect(await screen.findByRole("heading", { name: "Meena Singh", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Attendance" })).not.toBeInTheDocument();
  });
});
