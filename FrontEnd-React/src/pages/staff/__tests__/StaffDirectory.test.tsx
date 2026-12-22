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
import type { StaffMember, StaffMemberStatus, UserRole } from "../../../types";
import StaffDirectoryPage from "../StaffDirectory";

const member = (over: Partial<StaffMember>): StaffMember => ({
  id: "x",
  name: "Someone",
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
  login: { username: "someone_10", email: null, isActive: true, pending: false },
  ...over,
});
// A login that works (2026-11-26: the person's email, the invitation opened).
const ASHA = member({ id: "asha", name: "Asha Rao", mobile: "9876543210", email: "asha@school.example", designation: "Front desk", login: { username: null, email: "asha@school.example", isActive: true, pending: false } });
// Given login access, the invitation not opened yet.
const PRIYA = member({ id: "priya", name: "Priya Nair", email: "priya@school.example", login: { username: null, email: "priya@school.example", isActive: true, pending: true } });
// Added before the school made logins itself: no login yet.
const RAVI = member({ id: "ravi", name: "Ravi Menon", email: "ravi@school.example", role: "management", roleLabel: "Management", status: "invited", login: null });
const SUNITA = member({ id: "sunita", name: "Sunita Bose", role: "accountant", roleLabel: "Accountant", status: "invited", login: null });
const KABIR = member({ id: "kabir", name: "Kabir Khan", role: "accountant", roleLabel: "Accountant", status: "inactive", login: { username: "kabir.khan_52", email: null, isActive: false, pending: false } });

function openPage(people: StaffMember[] = [ASHA, RAVI, SUNITA, KABIR], extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}, at = "/staff") {
  // The school admin unless said: the page asks who is looking (what the school allowed them).
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /staff/usernames/check": () => ({ available: true, suggestions: [] }),
    "GET /staff/members": (_body, query) => {
      const status = query.get("status") ?? "all";
      const role = query.get("role");
      const search = (query.get("search") ?? "").toLowerCase();
      const counts = { active: 0, invited: 0, inactive: 0 } as Record<StaffMemberStatus, number>;
      for (const p of people) counts[p.status] += 1;
      return {
        // The server sends the list sorted by name.
        items: people
          .filter((p) => (status === "all" || p.status === status) && (!role || p.role === role) && (!search || p.name.toLowerCase().includes(search) || (p.login?.username ?? "").includes(search)))
          .sort((a, b) => a.name.localeCompare(b.name)),
        counts,
        summary: { alsoTeach: people.filter((p) => p.status !== "inactive" && p.alsoTeacher).length, withoutLogin: people.filter((p) => p.status !== "inactive" && !p.login).length },
      };
    },
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff", element: <StaffDirectoryPage /> },
      { path: "/staff/new", element: <p>Add staff page</p> },
      { path: "/staff/:id/edit", element: <p>Change staff page</p> },
      { path: "/staff/:id", element: <p>One staff member</p> },
      { path: "/dashboard", element: <p>The dashboard</p> },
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
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  signOut();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const lists = (calls: Call[]) => calls.filter((c) => c.method === "GET" && c.path === "/staff/members");
const rowOf = (name: string) => screen.getByRole("link", { name }).closest("tr") as HTMLElement;
const table = () => screen.getByRole("table", { name: "Staff" });
const names = () => within(table()).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("link")[0].textContent);
const server = (status: number, message: string, code?: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

const card = (label: string) => within(screen.getByRole("region", { name: "Staff counts" })).getByText(label).parentElement as HTMLElement;

describe("Staff", () => {
  it("is laid out like the Teachers page: the title with Add staff, four numbers, the Active and Inactive tabs, the search with Role, and the table", async () => {
    openPage([ASHA, PRIYA, KABIR]);
    expect(await screen.findByRole("heading", { name: "All Staff", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add staff" })).toHaveAttribute("href", "/staff/new");
    await waitFor(() => expect(names()).toEqual(["Asha Rao", "Priya Nair"]));
    await waitFor(() => expect(card("Staff")).toHaveTextContent("2"));
    expect(card("Also teach")).toHaveTextContent("0");
    expect(card("Without login")).toHaveTextContent("0");
    await waitFor(() => expect(card("Inactive")).toHaveTextContent("1"));
    expect(screen.getByRole("tab", { name: /^Active staff ?2$/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /^Inactive ?1$/ })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /^All|No login/ })).not.toBeInTheDocument();
    expect(within(table()).getAllByRole("columnheader").map((c) => c.textContent)).toEqual(["Staff", "Contact", "Role", "Designation", "Joining date", "Login", "Action"]);
    expect(rowOf("Asha Rao")).toHaveTextContent("Receptionist");
    expect(rowOf("Asha Rao")).toHaveTextContent("Front desk");
    expect(rowOf("Asha Rao")).toHaveTextContent("98765 43210");
    expect(rowOf("Asha Rao")).toHaveTextContent("asha@school.example");
    // Given login access and not signed up yet: said in the Login column.
    expect(rowOf("Priya Nair")).toHaveTextContent("Pending");
    expect(screen.getByRole("navigation", { name: "Pages of staff members" })).toHaveTextContent("Showing 1 to 2 of 2 staff members");
  });

  it("has on a row the pencil alone: documents, login and making inactive are on the person's page", async () => {
    openPage([ASHA, PRIYA]);
    await screen.findByRole("table", { name: "Staff" });
    expect(screen.getByRole("link", { name: "Edit Asha Rao" })).toHaveAttribute("href", "/staff/asha/edit");
    expect(within(table()).queryByRole("button")).not.toBeInTheDocument();
  });

  it("the Inactive tab is one request, is kept in the address, and its people have no pencil", async () => {
    const { calls, router, user } = openPage();
    await screen.findByRole("table", { name: "Staff" });
    expect(lists(calls)).toHaveLength(1);
    expect(new URLSearchParams(lists(calls)[0].query).get("status")).toBe("active");
    await user.click(screen.getByRole("tab", { name: /^Inactive ?1$/ }));
    await waitFor(() => expect(names()).toEqual(["Kabir Khan"]));
    expect(router.state.location.search).toBe("?status=inactive");
    expect(rowOf("Kabir Khan")).toHaveTextContent("Inactive");
    expect(screen.queryByRole("link", { name: "Edit Kabir Khan" })).not.toBeInTheDocument();
    // The numbers on top do not change with the tab.
    expect(card("Staff")).toHaveTextContent("1");
    await waitFor(() => expect(card("Without login")).toHaveTextContent("2"));
  });

  it("keeps a No login tab only while somebody added before logins has none", async () => {
    const { user } = openPage();
    await user.click(await screen.findByRole("tab", { name: /^No login ?2$/ }));
    await waitFor(() => expect(names()).toEqual(["Ravi Menon", "Sunita Bose"]));
  });

  it("the role and the search are each one request answered by the server, and Clear filters takes the role off", async () => {
    const { calls, user } = openPage([ASHA, PRIYA]);
    await screen.findByRole("table", { name: "Staff" });
    await user.click(screen.getByRole("button", { name: /Role/ }));
    await user.click(await screen.findByRole("option", { name: "Accountant" }));
    expect(await screen.findByText("No staff member matches")).toBeInTheDocument();
    expect(new URLSearchParams(lists(calls).at(-1)!.query).get("role")).toBe("accountant");
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(names()).toEqual(["Asha Rao", "Priya Nair"]));
    await user.type(screen.getByLabelText("Search staff"), "zzz");
    await waitFor(() => expect(new URLSearchParams(lists(calls).at(-1)!.query).get("search")).toBe("zzz"));
  });

  it("says so when the school has no staff yet, with the way to add them", async () => {
    openPage([]);
    expect(await screen.findByText("No staff yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Add staff" }).every((l) => l.getAttribute("href") === "/staff/new")).toBe(true);
  });

  it("opens the person from the name and from a click on the row", async () => {
    const first = openPage([ASHA]);
    await first.user.click(await screen.findByRole("link", { name: "Asha Rao" }));
    expect(first.router.state.location.pathname).toBe("/staff/asha");
    cleanup();

    const second = openPage([ASHA]);
    await screen.findByRole("table", { name: "Staff" });
    await second.user.click(within(rowOf("Asha Rao")).getByText("Receptionist"));
    expect(second.router.state.location.pathname).toBe("/staff/asha");
  });

  it("an old notification's link to someone's documents opens their page", async () => {
    const { router } = openPage([ASHA], {}, {}, "/staff?documents=asha");
    await screen.findByText("One staff member");
    expect(router.state.location.pathname).toBe("/staff/asha");
  });

  it("says why when the list could not be read, with a way to try again", async () => {
    openPage([], { "GET /staff/members": server(500, "The staff could not be read.") });
    expect(await screen.findByText("The staff could not be read.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });
});

describe("Staff: what a row says about a person", () => {
  it("has the employee code, designation, joining date and the login's state, and not the gender, birth day or address", async () => {
    openPage([
      member({ id: "asha", name: "Asha Rao", designation: "Front desk", employeeCode: "S-1", joiningDate: "2024-04-01", gender: "Female", dateOfBirth: "1990-07-14", address: { line1: "5 MG Road", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" } }),
      member({ id: "ravi", name: "Ravi Menon", login: null }),
    ]);
    await screen.findByRole("table", { name: "Staff" });
    for (const said of ["S-1", "Front desk", "1 Apr 2024", "Active"]) expect(rowOf("Asha Rao")).toHaveTextContent(said);
    for (const unsaid of ["Female", "14 Jul 1990", "Bhopal", "Madhya Pradesh"]) expect(rowOf("Asha Rao")).not.toHaveTextContent(unsaid);
    expect(rowOf("Ravi Menon")).toHaveTextContent("No login");
  });
});

describe("Staff: the roles and who also teaches (2026-11-08)", () => {
  const LATA = member({ id: "lata", name: "Lata Das", role: "other", roleLabel: "Lab technician", roleOther: "Lab technician" });
  const MEERA = member({ id: "meera", name: "Meera Iyer", role: "management", roleLabel: "Management", alsoTeacher: true, isTeacher: true });

  it("shows the role the school wrote for Other, and a Teaches mark on whoever also teaches", async () => {
    openPage([LATA, MEERA, ASHA]);
    await screen.findByRole("table", { name: "Staff" });
    expect(rowOf("Lata Das")).toHaveTextContent("Lab technician");
    expect(rowOf("Lata Das")).not.toHaveTextContent("Teaches");
    expect(rowOf("Meera Iyer")).toHaveTextContent("Management");
    expect(rowOf("Meera Iyer")).toHaveTextContent("Teaches");
    expect(rowOf("Asha Rao")).not.toHaveTextContent("Teaches");
  });

  it("the Role filter has every kind of staff, Other included", async () => {
    const { calls, user } = openPage([LATA, MEERA, ASHA]);
    await screen.findByRole("table", { name: "Staff" });
    await user.click(screen.getByRole("button", { name: /Role/ }));
    const options = (await screen.findAllByRole("option")).map((o) => o.textContent?.trim());
    expect(options).toContain("Vice principal");
    expect(options).toContain("Librarian");
    expect(options.at(-1)).toBe("Other");
    await user.click(screen.getByRole("option", { name: "Other" }));
    await waitFor(() => expect(names()).toEqual(["Lata Das"]));
    expect(new URLSearchParams(lists(calls).at(-1)!.query).get("role")).toBe("other");
  });
});

describe("the Staff page for a person the school allowed (Permissions)", () => {
  const person = (permissions: string[]) => ({ role: "receptionist" as UserRole, permissions });

  it("a person who may only see the staff reads the list and opens a person, with no Add staff and no pencil", async () => {
    openPage(undefined, {}, person(["staff.view"]));
    expect(await screen.findByRole("link", { name: "Asha Rao" })).toHaveAttribute("href", "/staff/asha");
    expect(screen.queryByRole("link", { name: "Add staff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Edit Asha Rao" })).not.toBeInTheDocument();
  });

  it("allowed to add, they get Add staff; allowed to change, they get the pencil", async () => {
    openPage(undefined, {}, person(["staff.view", "staff.add"]));
    expect(await screen.findByRole("link", { name: "Add staff" })).toBeInTheDocument();
    cleanup();

    openPage(undefined, {}, person(["staff.view", "staff.edit"]));
    expect(await screen.findByRole("link", { name: "Edit Asha Rao" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add staff" })).not.toBeInTheDocument();
  });
});
