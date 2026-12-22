import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import type { StaffMember } from "../../../types";
import StaffAddPage from "../StaffAdd";
import StaffEditPage from "../StaffEdit";

/** A Director's view: they may add a Principal and a Vice principal, and give everything (2026-12-14). */
const OPTIONS = {
  roles: [
    { key: "principal", label: "Principal" },
    { key: "vice_principal", label: "Vice principal" },
  ],
  groups: [
    { key: "students", label: "Students", items: [{ key: "students.view", label: "See students and their details" }, { key: "students.add", label: "Add students" }] },
    { key: "fees", label: "Fees", items: [{ key: "fees.view", label: "See the fees" }] },
  ],
  full: true,
  vicePrincipal: ["fees.view"],
};

const PRIYA: StaffMember = {
  id: "priya",
  name: "Priya Nair",
  role: "principal",
  roleLabel: "Principal",
  roleOther: null,
  alsoTeacher: false,
  isTeacher: false,
  subjectIds: [],
  email: "priya@school.example",
  mobile: "9876543210",
  gender: null,
  dateOfBirth: null,
  address: { line1: null, city: null, state: null, pincode: null },
  designation: null,
  employeeCode: null,
  joiningDate: null,
  status: "active",
  access: { full: false, permissions: ["fees.view"] },
  login: null,
};

function openPage(path: "/staff/new" | "/staff/priya/edit", extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    "GET /staff/members/leader-options": () => OPTIONS,
    "GET /staff/members/priya": () => PRIYA,
    "POST /staff/members": (body) => ({ ...PRIYA, ...(body as object), id: "new-staff" }),
    "PATCH /staff/members/priya": (body) => ({ ...PRIYA, ...(body as object) }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/new", element: <StaffAddPage /> },
      { path: "/staff/:id/edit", element: <StaffEditPage /> },
      { path: "/staff", element: <p>All staff</p> },
      { path: "/staff/:id", element: <p>One staff member</p> },
    ],
    { initialEntries: [path] }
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

const write = (calls: Call[]) => calls.find((c) => c.method !== "GET")?.body;
const box = (name: string) => screen.getByRole("checkbox", { name });

async function addPrincipal(user: ReturnType<typeof userEvent.setup>) {
  // The roles of the people above come from the server.
  await waitFor(() => expect(screen.getByRole("button", { name: /Role/ })).toBeInTheDocument());
  await user.click(screen.getByRole("button", { name: /Role/ }));
  await user.click(await screen.findByRole("option", { name: "Principal" }));
  await user.type(screen.getByLabelText(/^Name/), "Priya Nair");
  await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
  await user.click(screen.getByRole("checkbox", { name: "Give login access" }));
}

describe("Add staff: the access of the people who run the school", () => {
  it("offers only the roles below the person adding", async () => {
    const { user } = openPage("/staff/new");
    await user.click(screen.getByRole("button", { name: /Role/ }));
    expect(await screen.findByRole("option", { name: "Vice principal" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Principal" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Director" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Chairman" })).not.toBeInTheDocument();
  });

  it("asks for a Principal what they may do, everything ticked, and sends full access", async () => {
    const { calls, user } = openPage("/staff/new");
    await addPrincipal(user);
    expect(box("All access")).toBeChecked();
    expect(box("Add students")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Priya Nair is added");
    expect(write(calls)).toMatchObject({ role: "principal", access: { full: true } });
  });

  it("an unticked box is not given (and what needed it goes with it)", async () => {
    const { calls, user } = openPage("/staff/new");
    await addPrincipal(user);
    await user.click(box("See students and their details"));
    expect(box("Add students")).not.toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Priya Nair is added");
    expect(write(calls)).toMatchObject({ access: { full: false, permissions: ["fees.view"] } });
  });

  it("asks nothing for a role that is not one of them", async () => {
    const { calls, user } = openPage("/staff/new");
    await user.click(screen.getByRole("button", { name: /Role/ }));
    await user.click(await screen.findByRole("option", { name: "Receptionist" }));
    expect(screen.queryByRole("checkbox", { name: "All access" })).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Name/), "Asha Rao");
    await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
    await user.click(screen.getByRole("checkbox", { name: "Give login access" }));
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Asha Rao is added");
    expect(write(calls)).not.toHaveProperty("access");
  });
});

describe("Change staff: their access", () => {
  it("shows what they were given, and saves a change of it", async () => {
    const { calls, user } = openPage("/staff/priya/edit");
    expect(await screen.findByRole("checkbox", { name: "See the fees" })).toBeChecked();
    expect(box("Add students")).not.toBeChecked();
    await user.click(box("All access"));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(write(calls)).toMatchObject({ access: { full: true } });
  });

  it("saving another detail leaves the access as it is", async () => {
    const { calls, user } = openPage("/staff/priya/edit");
    await screen.findByRole("checkbox", { name: "See the fees" });
    await user.type(screen.getByLabelText(/^Name/), " K");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect(write(calls)).not.toHaveProperty("access");
  });
});

describe("the Subscription tick (2026-12-14)", () => {
  const WITH = { "GET /staff/members/leader-options": () => ({ ...OPTIONS, subscription: true }) };
  const SUBSCRIPTION = "Subscription: see the plan and pay";

  it("is asked by itself, off to begin with", async () => {
    const { calls, user } = openPage("/staff/new", WITH);
    await addPrincipal(user);
    expect(box(SUBSCRIPTION)).not.toBeChecked();
    expect(box("All access")).toBeChecked();
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Priya Nair is added");
    expect((write(calls) as { access: object }).access).toEqual({ full: true });
  });

  it("ticked, goes with the access", async () => {
    const { calls, user } = openPage("/staff/new", WITH);
    await addPrincipal(user);
    await user.click(box(SUBSCRIPTION));
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Priya Nair is added");
    expect((write(calls) as { access: object }).access).toEqual({ full: true, subscription: true });
  });

  it("shows what they have, and unticking takes it away", async () => {
    const { calls, user } = openPage("/staff/priya/edit", { ...WITH, "GET /staff/members/priya": () => ({ ...PRIYA, access: { full: true, subscription: true } }) });
    await waitFor(() => expect(box(SUBSCRIPTION)).toBeChecked());
    await user.click(box(SUBSCRIPTION));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("One staff member");
    expect((write(calls) as { access: object }).access).toEqual({ full: true, subscription: false });
  });

  it("is not asked by someone who does not have it", async () => {
    const { user } = openPage("/staff/new");
    await addPrincipal(user);
    expect(screen.queryByRole("checkbox", { name: SUBSCRIPTION })).not.toBeInTheDocument();
  });
});
