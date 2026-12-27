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
import type { StaffMember, UserRole } from "../../../types";
import StaffAddPage from "../StaffAdd";
import StaffDirectoryPage from "../StaffDirectory";
import StaffEditPage from "../StaffEdit";

/** The main admin (2026-12-20): asks before adding a post above their own; alone switches staff off and on; numbers shared posts. */
const OPTIONS = {
  adminPost: "Principal",
  roles: [
    { key: "director", label: "Director", above: true },
    { key: "principal", label: "Principal", above: false },
  ],
  groups: [{ key: "fees", label: "Fees", items: [{ key: "fees.view", label: "See the fees" }] }],
  full: true,
  vicePrincipal: ["fees.view"],
};

const PRIYA: StaffMember = {
  id: "priya",
  name: "Priya Nair",
  role: "director",
  roleLabel: "Director",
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
  access: { full: true },
  login: null,
  postNumber: { n: 2, of: 3 },
};

function open(path: string, who: UserRole = "school_admin", extra: Record<string, Handler> = {}) {
  signInAs(who);
  const calls = fakeApi({
    "GET /staff/members/leader-options": () => OPTIONS,
    "GET /staff/members/priya": () => PRIYA,
    "GET /staff/members": () => ({ items: [PRIYA], counts: { active: 1, invited: 0, inactive: 0 } }),
    "POST /staff/members": (body) => ({ ...PRIYA, ...(body as object), id: "new-staff" }),
    "GET /role-change": () => ({ current: "Principal", request: null }),
    "POST /role-change": (body) => ({ id: "r1", from: "Principal", to: (body as { role: string }).role, status: "pending" }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff/new", element: <StaffAddPage /> },
      { path: "/staff/:id/edit", element: <StaffEditPage /> },
      { path: "/staff", element: <StaffDirectoryPage /> },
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
  signOut();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const posts = (calls: Call[]) => calls.filter((c) => c.method === "POST").map((c) => c.path);

async function fill(user: ReturnType<typeof userEvent.setup>, role: string) {
  await user.click(screen.getByRole("button", { name: /Role/ }));
  await user.click(await screen.findByRole("option", { name: role }));
  await user.type(screen.getByLabelText(/^Name/), "Amit Shah");
  await user.type(screen.getByLabelText(/^Mobile number/), "9876543210");
  await user.click(screen.getByRole("checkbox", { name: "Give login access" }));
}

describe("adding a post above the admin's own", () => {
  it("asks first; Only add sends the staff member alone", async () => {
    const { calls, user } = open("/staff/new");
    await fill(user, "Director");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    const ask = await screen.findByRole("dialog", { name: "Director is above your role" });
    expect(within(ask).getByText(/You are the Principal/)).toBeInTheDocument();
    expect(posts(calls)).toEqual([]);

    await user.click(within(ask).getByRole("button", { name: "Only add" }));
    await screen.findByText("Amit Shah is added");
    expect(posts(calls)).toEqual(["/staff/members"]);
  });

  it("can add them and also ask for the same role, with a reason", async () => {
    const { calls, user } = open("/staff/new");
    await fill(user, "Director");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    const ask = await screen.findByRole("dialog", { name: "Director is above your role" });
    await user.click(within(ask).getByRole("button", { name: "Add and change my role" }));
    const send = within(ask).getByRole("button", { name: "Add and send request" });
    // Never dimmed: pressed without a reason it says what is missing, and sends nothing.
    await user.click(send);
    expect(await within(ask).findByText("Write the reason (at least 3 letters)")).toBeInTheDocument();
    expect(posts(calls)).toEqual([]);
    await user.type(within(ask).getByLabelText("Reason"), "I am a director too");
    await user.click(send);
    await screen.findByText("Amit Shah is added");
    await waitFor(() => expect(posts(calls)).toEqual(["/staff/members", "/role-change"]));
    expect(calls.find((c) => c.path === "/role-change" && c.method === "POST")?.body).toEqual({ role: "Director", reason: "I am a director too" });
  });

  it("says \"an Owner\", not \"a Owner\"", async () => {
    const { user } = open("/staff/new", "school_admin", { "GET /staff/members/leader-options": () => ({ ...OPTIONS, roles: [{ key: "owner", label: "Owner", above: true }] }) });
    await fill(user, "Owner");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    const ask = await screen.findByRole("dialog", { name: "Owner is above your role" });
    expect(within(ask).getByText(/You are adding an Owner\./)).toBeInTheDocument();
  });

  it("does not ask for a post that is not above", async () => {
    const { calls, user } = open("/staff/new");
    await fill(user, "Principal");
    await user.click(screen.getByRole("button", { name: "Add staff" }));
    await screen.findByText("Amit Shah is added");
    expect(posts(calls)).toEqual(["/staff/members"]);
  });
});

describe("Make inactive / Make active is the admin's alone", () => {
  it("is there for the admin", async () => {
    open("/staff/priya/edit");
    expect(await screen.findByRole("button", { name: "Make Priya Nair inactive" })).toBeInTheDocument();
  });

  it("is not there for anyone else", async () => {
    open("/staff/priya/edit", "principal");
    await screen.findByRole("button", { name: /Save changes/ });
    expect(screen.queryByRole("button", { name: /Make Priya Nair/ })).not.toBeInTheDocument();
  });
});

describe("more than one of a post", () => {
  it("is numbered on the list", async () => {
    open("/staff");
    expect(await screen.findByText("Director 2 of 3")).toBeInTheDocument();
  });
});
