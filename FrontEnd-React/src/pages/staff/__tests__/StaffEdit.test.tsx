import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { ENGLISH, MATHS } from "../../../test/timetableFixtures";
import type { StaffMember } from "../../../types";
import { ageText } from "../../../utils/students";
import StaffEditPage from "../StaffEdit";

const ASHA: StaffMember = {
  id: "asha",
  name: "Asha Rao",
  role: "receptionist",
  roleLabel: "Receptionist",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: "asha@school.example",
  mobile: "9876543210",
  gender: "Female",
  dateOfBirth: null,
  address: { line1: "5 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
  designation: "Front desk",
  employeeCode: "S-1",
  joiningDate: null,
  status: "active",
  login: { username: "asha.rao_41", email: null, isActive: true, pending: false },
};

function openPage(extra: Record<string, Handler> = {}, who: "school_admin" | "principal" | "receptionist" = "school_admin", permissions?: string[]) {
  signInAs(who, permissions);
  const calls = fakeApi({
    "GET /staff/members/asha": () => ASHA,
    "PATCH /staff/members/asha": (body) => ({ ...ASHA, ...(body as object) }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/:id/edit", element: <StaffEditPage /> },
      { path: "/staff", element: <p>All staff</p> },
      { path: "/staff/:id", element: <p>One staff member</p> },
    ],
    { initialEntries: ["/staff/asha/edit"] }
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
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const server = (status: number, message: string, code: string, details: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("Change staff", () => {
  it("opens with the person's details (the email a box like the others, no login boxes), and Save changes off until something changes", async () => {
    const { calls } = openPage();
    expect(await screen.findByRole("heading", { name: "Change staff" })).toBeInTheDocument();
    expect(screen.getByLabelText(/^Name/)).toHaveValue("Asha Rao");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("asha@school.example");
    expect(screen.getByLabelText(/^Email/)).toBeEnabled();
    // The username and the password are changed from the Staff list, not here.
    expect(screen.queryByLabelText(/^Username/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/^Password/)).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Login" })).not.toBeInTheDocument();
    expect(screen.getByLabelText(/^Mobile number/)).toHaveValue("9876543210");
    expect(screen.getByLabelText(/^Designation/)).toHaveValue("Front desk");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    // The person, their photo, and the Role list's roles: the ones the school named (2026-11-26) and who may be given (2026-12-14).
    await waitFor(() => expect(calls.map((c) => `${c.method} ${c.path}`).sort()).toEqual(["GET /permissions/roles", "GET /staff/bus-choices", "GET /staff/members/asha", "GET /staff/members/asha/bus", "GET /staff/members/asha/photo", "GET /staff/members/leader-options", "GET /staff/members/settings"]));
  });

  it("saves in one request without any login, goes back to the person, and says it is saved", async () => {
    const { calls, router, user } = openPage();
    const name = await screen.findByLabelText(/^Name/);
    await user.clear(name);
    await user.type(name, "Asha R. Rao");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(router.state.location.pathname).toBe("/staff/asha");
    expect(writes(calls)).toHaveLength(1);
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/staff/members/asha", body: { name: "Asha R. Rao", role: "receptionist" } });
    expect(writes(calls)[0].body).not.toHaveProperty("login");
    expect(await screen.findByText("Asha R. Rao is saved")).toBeInTheDocument();
  });

  it("the email can be changed, or emptied (it is only a contact: an empty box is sent as null)", async () => {
    const { calls, user } = openPage();
    const email = await screen.findByLabelText(/^Email/);
    await user.clear(email);
    await user.type(email, "Asha.New@School.Example");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ email: "asha.new@school.example" });
  });

  it("the email of a login whose password is set cannot be changed (2026-11-30): the box is off, says why, and is sent as it is", async () => {
    const { calls, user } = openPage({ "GET /staff/members/asha": () => ({ ...ASHA, login: { username: null, email: "asha@school.example", isActive: true, pending: false } }) });
    expect(await screen.findByLabelText(/^Email/)).toBeDisabled();
    expect(screen.getByText("Their password is set: the login email cannot be changed")).toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Name/), " Devi");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ name: "Asha Rao Devi", email: "asha@school.example" });
  });

  it("the email of a Pending login can still be corrected", async () => {
    openPage({ "GET /staff/members/asha": () => ({ ...ASHA, login: { username: null, email: "asha@school.example", isActive: true, pending: true } }) });
    expect(await screen.findByLabelText(/^Email/)).toBeEnabled();
  });

  it("a person with no email shows an empty box, and saves without inventing one", async () => {
    const { calls, user } = openPage({ "GET /staff/members/asha": () => ({ ...ASHA, email: null }) });
    const name = await screen.findByLabelText(/^Name/);
    expect(screen.getByLabelText(/^Email/)).toHaveValue("");
    await user.type(name, " Devi");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ name: "Asha Rao Devi", email: null });
  });

  it("puts a refused email under its box", async () => {
    const { user } = openPage({
      "PATCH /staff/members/asha": server(409, "This email already has a login. Use another email, or leave it empty", "LOGIN_EMAIL_TAKEN", [{ path: "email", message: "This email already has a login. Use another email, or leave it empty" }]),
    });
    const email = await screen.findByLabelText(/^Email/);
    await user.clear(email);
    await user.type(email, "taken@school.example");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("This email already has a login. Use another email, or leave it empty")).toBeInTheDocument();
  });

  it("will not save with the name emptied, and says so under the box", async () => {
    const { calls, user } = openPage();
    const name = await screen.findByLabelText(/^Name/);
    await user.clear(name);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the name")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("puts a refused employee code under its box", async () => {
    const { user } = openPage({
      "PATCH /staff/members/asha": server(409, "Another staff member already has this employee code.", "STAFF_CODE_EXISTS", [{ path: "employeeCode", message: "Another staff member already has this employee code" }]),
    });
    const code = await screen.findByLabelText(/^Employee code/);
    await user.clear(code);
    await user.type(code, "S-2");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Another staff member already has this employee code")).toBeInTheDocument();
  });

  it("says so, with the way back, when the person cannot be found", async () => {
    openPage({ "GET /staff/members/asha": server(404, "Staff member not found", "NOT_FOUND", []) });
    expect(await screen.findByText("Staff member not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All staff" })).toHaveAttribute("href", "/staff");
  });
});

describe("Change staff: the role's name and teaching (2026-11-08)", () => {
  const LATA: StaffMember = { ...ASHA, role: "other", roleLabel: "Lab technician", roleOther: "Lab technician" };
  const subjects = { "GET /subjects": () => ({ items: [MATHS, ENGLISH] }) };

  it("opens an Other person with the role name they were given, and saves a changed one", async () => {
    const { calls, user } = openPage({ "GET /staff/members/asha": () => LATA });
    const box = await screen.findByLabelText(/^Role name/);
    expect(box).toHaveValue("Lab technician");
    await user.clear(box);
    await user.type(box, "Sports coach");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ role: "other", roleOther: "Sports coach" });
  });

  it("shows the age beside the date of birth", async () => {
    openPage({ "GET /staff/members/asha": () => ({ ...ASHA, dateOfBirth: "1990-02-01" }) });
    await screen.findByRole("heading", { name: "Change staff" });
    expect(screen.getByText(ageText("1990-02-01"))).toBeInTheDocument();
  });

  it("a person who does not teach yet can be switched on from here, with their subjects", async () => {
    const { calls, user } = openPage(subjects);
    const also = await screen.findByRole("switch", { name: "Also a teacher" });
    expect(also).toHaveAttribute("aria-checked", "false");
    await user.click(also);
    await user.click(await screen.findByRole("button", { name: "English" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ alsoTeacher: true, subjectIds: ["english"] });
  });

  const TEACHES = { ...ASHA, alsoTeacher: true, isTeacher: true, subjectIds: ["maths"] };

  it("without the box for it, a person who does not teach cannot be made a teacher", async () => {
    openPage(subjects, "receptionist", ["staff.view", "staff.edit"]);
    const also = await screen.findByRole("switch", { name: "Also a teacher" });
    expect(also).toHaveAttribute("aria-checked", "false");
    expect(also).toBeDisabled();
  });

  it("without the box for it, a person who teaches here has the switch on and locked, with their subjects", async () => {
    openPage({ ...subjects, "GET /staff/members/asha": () => TEACHES }, "receptionist", ["staff.view", "staff.edit"]);
    const also = await screen.findByRole("switch", { name: "Also a teacher" });
    expect(also).toHaveAttribute("aria-checked", "true");
    expect(also).toBeDisabled();
    expect(await screen.findByRole("button", { name: "Mathematics" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "English" })).toHaveAttribute("aria-pressed", "false");
  });

  it("whoever was given the box can switch teaching on", async () => {
    openPage(subjects, "receptionist", ["staff.view", "staff.edit", "staff.teaching"]);
    expect(await screen.findByRole("switch", { name: "Also a teacher" })).toBeEnabled();
  });

  it("the admin switches teaching off, after being asked what it does", async () => {
    const { calls, user } = openPage({ ...subjects, "GET /staff/members/asha": () => TEACHES });
    const also = await screen.findByRole("switch", { name: "Also a teacher" });
    expect(also).toBeEnabled();
    await user.click(also);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const ask = await screen.findByRole("dialog", { name: "Stop Asha Rao teaching?" });
    expect(ask).toHaveTextContent("left without a teacher");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Stop teaching" }));
    await screen.findByText("One staff member");
    expect(writes(calls)[0].body).toMatchObject({ alsoTeacher: false, subjectIds: [] });
  });

  it("a person who is to teach but is not a teacher yet (no login yet) can still be switched off", async () => {
    openPage({ ...subjects, "GET /staff/members/asha": () => ({ ...ASHA, status: "invited", login: null, alsoTeacher: true, isTeacher: false }) });
    const also = await screen.findByRole("switch", { name: "Also a teacher" });
    expect(also).toBeEnabled();
  });
});

describe("Change staff: who may make a person inactive (2026-12-20: a box the admin ticks)", () => {
  const button = () => screen.queryByRole("button", { name: "Make Asha Rao inactive" });

  it("is there for whoever was given the box, and for nobody else", async () => {
    openPage({}, "receptionist", ["staff.view", "staff.edit", "staff.status"]);
    expect(await screen.findByRole("button", { name: "Make Asha Rao inactive" })).toBeInTheDocument();
    cleanup();
    for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
    openPage({}, "receptionist", ["staff.view", "staff.edit"]);
    await screen.findByRole("heading", { name: "Change staff" });
    expect(button()).not.toBeInTheDocument();
  });

  it("stays the admin's alone for the people who run the school", async () => {
    openPage({ "GET /staff/members/asha": () => ({ ...ASHA, role: "director", roleLabel: "Director" }) }, "principal");
    await screen.findByRole("heading", { name: "Change staff" });
    expect(button()).not.toBeInTheDocument();
  });
});

describe("Change staff: Make inactive / Make active (2026-12-09: a person is never removed)", () => {
  it("has no Remove button, and makes the person inactive after asking (the login closes)", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("heading", { name: "Change staff" });
    expect(screen.queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make Asha Rao inactive" }));
    const ask = await screen.findByRole("dialog", { name: "Make Asha Rao inactive?" });
    expect(ask).toHaveTextContent("cannot sign in");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Make inactive" }));
    expect(await screen.findByRole("dialog", { name: "Asha Rao is inactive" })).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/staff/members/asha", body: { isActive: false } });
  });

  it("an inactive person shows Inactive and can be made active only after a ticked box", async () => {
    const KABIR: StaffMember = { ...ASHA, name: "Kabir Khan", status: "inactive", login: { username: "kabir.khan_52", email: null, isActive: false, pending: false } };
    const { calls, user } = openPage({ "GET /staff/members/asha": () => KABIR, "PATCH /staff/members/asha": () => ({ ...KABIR, status: "active" }) });
    await screen.findByRole("heading", { name: "Change staff" });
    expect(screen.getByText("Inactive")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /inactive$/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make Kabir Khan active" }));
    const sure = await screen.findByRole("dialog", { name: "Make Kabir Khan active?" });
    expect(within(sure).getByRole("button", { name: "Make active" })).toBeDisabled();
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(sure).getByRole("checkbox", { name: "Yes, make Kabir Khan active" }));
    await user.click(within(sure).getByRole("button", { name: "Make active" }));
    const again = await screen.findByRole("dialog", { name: "Kabir Khan is active again" });
    expect(again).toHaveTextContent("They can sign in again.");
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", body: { isActive: true } });
  });
});
