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

function openPage(people: StaffMember[] = [ASHA, RAVI, SUNITA, KABIR], extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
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
      };
    },
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/staff", element: <StaffDirectoryPage /> },
      { path: "/staff/new", element: <p>Add staff page</p> },
      { path: "/staff/:id/edit", element: <p>Change staff page</p> },
      { path: "/dashboard", element: <p>The dashboard</p> },
    ],
    { initialEntries: ["/staff"] }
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
const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const rowOf = (name: string) => screen.getByRole("link", { name }).closest("tr") as HTMLElement;
const table = () => screen.getByRole("table", { name: "Staff" });
const names = () => within(table()).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("link")[0].textContent);
const server = (status: number, message: string, code?: string, details: object[] = []) => () => new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });

describe("Staff", () => {
  it("lists everyone with the role, the status and the login (what they sign in with, and its state), and the count of each status on the tabs; Add staff is in the header", async () => {
    openPage();
    expect(await screen.findByRole("heading", { name: "Staff", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add staff" })).toHaveAttribute("href", "/staff/new");
    await waitFor(() => expect(names()).toEqual(["Asha Rao", "Kabir Khan", "Ravi Menon", "Sunita Bose"]));
    expect(screen.getByRole("tab", { name: "All 4" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Active 1" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "No login 2" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Inactive 1" })).toBeInTheDocument();
    expect(rowOf("Asha Rao")).toHaveTextContent("Receptionist");
    expect(rowOf("Asha Rao")).toHaveTextContent("Front desk");
    expect(rowOf("Asha Rao")).toHaveTextContent("asha@school.example");
    expect(rowOf("Asha Rao")).toHaveTextContent("Active");
    // An older login with only a username still shows it.
    expect(rowOf("Kabir Khan")).toHaveTextContent("kabir.khan_52");
    expect(rowOf("Kabir Khan")).toHaveTextContent("Inactive");
    expect(rowOf("Kabir Khan")).toHaveTextContent("Closed");
    expect(rowOf("Ravi Menon")).toHaveTextContent("No login");
    expect(screen.queryByRole("tab", { name: /Invited/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/invit/i)).not.toBeInTheDocument();
  });

  it("has no No login tab when everybody has a login (the usual case: a new person is added with one)", async () => {
    openPage([ASHA, KABIR]);
    await screen.findByRole("table", { name: "Staff" });
    expect(screen.getByRole("tab", { name: "All 2" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: /No login/ })).not.toBeInTheDocument();
  });

  it("a tab, a role and the search are each one request answered by the server, with the counts kept", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("table", { name: "Staff" });
    expect(lists(calls)).toHaveLength(1);
    await user.click(screen.getByRole("tab", { name: "No login 2" }));
    await waitFor(() => expect(names()).toEqual(["Ravi Menon", "Sunita Bose"]));
    expect(new URLSearchParams(lists(calls).at(-1)!.query).get("status")).toBe("invited");
    expect(screen.getByRole("tab", { name: "All 4" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /(^|\s)Role$/ }));
    await user.click(await screen.findByRole("option", { name: "Accountant" }));
    await waitFor(() => expect(names()).toEqual(["Sunita Bose"]));
    expect(new URLSearchParams(lists(calls).at(-1)!.query).get("role")).toBe("accountant");
    await user.type(screen.getByLabelText("Search staff"), "zzz");
    expect(await screen.findByText("No staff matches.")).toBeInTheDocument();
    await waitFor(() => expect(new URLSearchParams(lists(calls).at(-1)!.query).get("search")).toBe("zzz"));
  });

  it("searches by name, email or mobile", async () => {
    openPage();
    await screen.findByRole("table", { name: "Staff" });
    expect(screen.getByLabelText("Search staff")).toHaveAttribute("placeholder", "Search by name, email or mobile");
  });

  it("says so when the school has no staff yet, with the way to add them", async () => {
    openPage([]);
    expect(await screen.findByText("No staff yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Add staff" }).every((l) => l.getAttribute("href") === "/staff/new")).toBe(true);
    expect(screen.queryByText(/email/i)).not.toBeInTheDocument();
  });

  it("opens the change form from the name and from the pencil", async () => {
    const { router, user } = openPage();
    await screen.findByRole("table", { name: "Staff" });
    expect(screen.getByRole("link", { name: "Change Asha Rao" })).toHaveAttribute("href", "/staff/asha/edit");
    await user.click(screen.getByRole("link", { name: "Asha Rao" }));
    expect(router.state.location.pathname).toBe("/staff/asha/edit");
  });

  it("gives each person the login button their login needs (none, Pending, Active; nothing for an inactive person), and removes only a person with no login", async () => {
    openPage([ASHA, PRIYA, RAVI, KABIR]);
    await screen.findByRole("table", { name: "Staff" });
    expect(within(rowOf("Ravi Menon")).getByRole("button", { name: "Give login access: Ravi Menon" })).toBeInTheDocument();
    expect(within(rowOf("Priya Nair")).getByRole("button", { name: "Resend invitation: Priya Nair" })).toBeInTheDocument();
    expect(rowOf("Priya Nair")).toHaveTextContent("Pending");
    expect(within(rowOf("Asha Rao")).getByRole("button", { name: "Send password link: Asha Rao" })).toBeInTheDocument();
    expect(within(rowOf("Kabir Khan")).queryByRole("button", { name: /Give login access|Resend invitation|Send password link/ })).not.toBeInTheDocument();
    expect(within(rowOf("Asha Rao")).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    expect(within(rowOf("Ravi Menon")).getByRole("button", { name: "Remove Ravi Menon" })).toBeInTheDocument();
    // No username or password is made by the school any more.
    expect(screen.queryByRole("button", { name: /New password|Change the username|Make a login/ })).not.toBeInTheDocument();
  });

  it("Give login access to a person with no email asks for it, sends it in one request, and the window says where the invitation went", async () => {
    const { calls, user } = openPage([ASHA, SUNITA], {
      "POST /staff/members/sunita/login": (body) => {
        const email = (body as { email: string }).email;
        return { ...SUNITA, email, status: "active", login: { username: null, email, isActive: true, pending: true }, invite: { email, inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true } };
      },
    });
    await screen.findByRole("table", { name: "Staff" });
    await user.click(within(rowOf("Sunita Bose")).getByRole("button", { name: "Give login access: Sunita Bose" }));
    const dialog = await screen.findByRole("dialog", { name: "Give login access to Sunita Bose" });
    expect(within(dialog).getByLabelText(/^Email/)).toHaveValue("");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText("Enter the email: the login invitation is sent to it")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(dialog).getByLabelText(/^Email/), "Sunita@School.Example");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    const card = await within(dialog).findByRole("region", { name: "Login invitation" });
    expect(card).toHaveTextContent("Invitation sent to sunita@school.example");
    expect(writes(calls)).toEqual([expect.objectContaining({ method: "POST", path: "/staff/members/sunita/login", body: { email: "sunita@school.example" } })]);
  });

  it("Resend invitation uses the email they have", async () => {
    const { calls, user } = openPage([PRIYA], {
      "POST /staff/members/priya/login": () => ({ ...PRIYA, invite: { email: "priya@school.example", inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true } }),
    });
    await screen.findByRole("table", { name: "Staff" });
    await user.click(within(rowOf("Priya Nair")).getByRole("button", { name: "Resend invitation: Priya Nair" }));
    const dialog = await screen.findByRole("dialog", { name: "Resend invitation to Priya Nair" });
    expect(within(dialog).getByLabelText(/^Email/)).toHaveValue("priya@school.example");
    expect(within(dialog).getByLabelText(/^Email/)).toBeEnabled();
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByRole("region", { name: "Login invitation" })).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/members/priya/login", body: { email: "priya@school.example" } });
  });

  it("Reset login (2026-12-01): only for a login whose password is set; asks for the new email and sends it in one request", async () => {
    const { calls, user } = openPage([ASHA, PRIYA, RAVI, KABIR], {
      "POST /staff/members/asha/login/reset": () => ({ ...ASHA, invite: { email: "asha.new@school.example", inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true } }),
    });
    await screen.findByRole("table", { name: "Staff" });
    for (const name of ["Priya Nair", "Ravi Menon", "Kabir Khan"]) {
      expect(within(rowOf(name)).queryByRole("button", { name: /Reset login/ })).not.toBeInTheDocument();
    }
    await user.click(within(rowOf("Asha Rao")).getByRole("button", { name: "Reset login: Asha Rao" }));
    const dialog = await screen.findByRole("dialog", { name: "Reset Asha Rao's login" });
    expect(within(dialog).getByLabelText(/^New email/)).toHaveValue("");
    await user.type(within(dialog).getByLabelText(/^New email/), "asha.new@school.example");
    await user.click(within(dialog).getByRole("button", { name: "Reset login" }));
    expect(await within(dialog).findByRole("region", { name: "Login invitation" })).toHaveTextContent("Invitation sent to asha.new@school.example");
    expect(writes(calls)).toEqual([expect.objectContaining({ method: "POST", path: "/staff/members/asha/login/reset", body: { email: "asha.new@school.example" } })]);
  });

  it("keeps Reset login for the school admin: a person allowed to change staff does not get it", async () => {
    openPage([ASHA], {}, { role: "receptionist", permissions: ["staff.view", "staff.edit"] });
    expect(await screen.findByRole("button", { name: "Send password link: Asha Rao" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Reset login/ })).not.toBeInTheDocument();
  });

  it("Send password link keeps the email of a login whose password is set (2026-11-30): the box is off and says why", async () => {
    const { calls, user } = openPage([ASHA], {
      "POST /staff/members/asha/login": () => ({ ...ASHA, invite: { email: "asha@school.example", inviteExpiresAt: "2026-11-29T10:00:00.000Z", emailSent: true } }),
    });
    await screen.findByRole("table", { name: "Staff" });
    await user.click(within(rowOf("Asha Rao")).getByRole("button", { name: "Send password link: Asha Rao" }));
    const dialog = await screen.findByRole("dialog", { name: "Send Asha Rao a password link" });
    expect(within(dialog).getByLabelText(/^Email/)).toBeDisabled();
    expect(dialog).toHaveTextContent("Their password is set: the login email cannot be changed");
    await user.click(within(dialog).getByRole("button", { name: "Send link" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/members/asha/login", body: { email: "asha@school.example" } });
  });

  it("says why when the invitation could not be sent, under the email box, in the same window", async () => {
    const message = "This email already has a login. Use another email, or leave it empty";
    const { user } = openPage([RAVI], { "POST /staff/members/ravi/login": server(409, message, "LOGIN_EMAIL_TAKEN", [{ path: "email", message }]) });
    await user.click(await screen.findByRole("button", { name: "Give login access: Ravi Menon" }));
    const dialog = await screen.findByRole("dialog", { name: "Give login access to Ravi Menon" });
    expect(within(dialog).getByLabelText(/^Email/)).toHaveValue("ravi@school.example");
    await user.click(within(dialog).getByRole("button", { name: "Send invitation" }));
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(within(dialog).queryByRole("region", { name: "Login invitation" })).not.toBeInTheDocument();
  });

  it("removes a person who has no login after asking, and a window says they are gone", async () => {
    const { calls, user } = openPage([ASHA, RAVI], { "DELETE /staff/members/ravi": () => ({}) });
    await screen.findByRole("table", { name: "Staff" });
    await user.click(within(rowOf("Ravi Menon")).getByRole("button", { name: "Remove Ravi Menon" }));
    const ask = await screen.findByRole("dialog", { name: "Remove Ravi Menon?" });
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(ask).getByRole("button", { name: "Remove" }));
    expect(await screen.findByRole("dialog", { name: "Ravi Menon is removed" })).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(1);
    expect(writes(calls)[0]).toMatchObject({ method: "DELETE", path: "/staff/members/ravi" });
  });

  it("makes a person inactive after asking (their login closes) and active again only after a ticked box", async () => {
    const { calls, user } = openPage([ASHA, KABIR], {
      "PATCH /staff/members/asha": () => ({ ...ASHA, status: "inactive" }),
      "PATCH /staff/members/kabir": () => ({ ...KABIR, status: "active" }),
    });
    await screen.findByRole("table", { name: "Staff" });
    await user.click(within(rowOf("Asha Rao")).getByRole("button", { name: "Make Asha Rao inactive" }));
    const ask = await screen.findByRole("dialog", { name: "Make Asha Rao inactive?" });
    expect(ask).toHaveTextContent("cannot sign in");
    await user.click(within(ask).getByRole("button", { name: "Make inactive" }));
    expect(await screen.findByRole("dialog", { name: "Asha Rao is inactive" })).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/staff/members/asha", body: { isActive: false } });
    await user.click(within(screen.getByRole("dialog", { name: "Asha Rao is inactive" })).getByRole("button", { name: "OK" }));

    // A click by mistake brings nobody back: the window asks, and its box must be ticked (2026-11-29).
    await user.click(within(rowOf("Kabir Khan")).getByRole("button", { name: "Make Kabir Khan active" }));
    const sure = await screen.findByRole("dialog", { name: "Make Kabir Khan active?" });
    expect(within(sure).getByRole("button", { name: "Make active" })).toBeDisabled();
    expect(writes(calls)).toHaveLength(1);
    await user.click(within(sure).getByRole("checkbox", { name: "Yes, make Kabir Khan active" }));
    await user.click(within(sure).getByRole("button", { name: "Make active" }));
    const again = await screen.findByRole("dialog", { name: "Kabir Khan is active again" });
    expect(again).toHaveTextContent("They can sign in again.");
    expect(writes(calls)[1]).toMatchObject({ path: "/staff/members/kabir", body: { isActive: true } });
  });

  it("says why when the list could not be read, with a way to try again", async () => {
    const { user } = openPage([], { "GET /staff/members": server(500, "The staff could not be read.") });
    expect(await screen.findByText("The staff could not be read.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Try again" }));
  });
});

describe("Staff: the roles and who also teaches (2026-11-08)", () => {
  const LATA = member({ id: "lata", name: "Lata Das", role: "other", roleLabel: "Lab technician", roleOther: "Lab technician" });
  const MEERA = member({ id: "meera", name: "Meera Iyer", role: "management", roleLabel: "Management", alsoTeacher: true, isTeacher: true });
  const VIKRAM = member({ id: "vikram", name: "Vikram Joshi", role: "vice_principal", roleLabel: "Vice principal", alsoTeacher: true, status: "invited", login: null });

  it("shows the role the school wrote for Other, and a Teaches mark on whoever also teaches (also with no login yet)", async () => {
    openPage([LATA, MEERA, VIKRAM, ASHA]);
    await screen.findByRole("table", { name: "Staff" });
    expect(rowOf("Lata Das")).toHaveTextContent("Lab technician");
    expect(rowOf("Lata Das")).not.toHaveTextContent("Teaches");
    expect(rowOf("Meera Iyer")).toHaveTextContent("Management");
    expect(rowOf("Meera Iyer")).toHaveTextContent("Teaches");
    expect(rowOf("Vikram Joshi")).toHaveTextContent("Vice principal");
    expect(rowOf("Vikram Joshi")).toHaveTextContent("Teaches");
    expect(rowOf("Asha Rao")).not.toHaveTextContent("Teaches");
  });

  it("the Role filter has every kind of staff, Other included, and asks the server for the one picked", async () => {
    const { calls, user } = openPage([LATA, MEERA, VIKRAM, ASHA]);
    await screen.findByRole("table", { name: "Staff" });
    await user.click(screen.getByRole("button", { name: /(^|\s)Role$/ }));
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

  it("a person who may only see the staff reads the list: no Add staff, no names that open a change form, no login or inactive buttons", async () => {
    openPage(undefined, {}, person(["staff.view"]));
    expect(await screen.findByRole("heading", { name: "Staff", level: 1 })).toBeInTheDocument();
    await screen.findByText("Asha Rao");
    expect(screen.queryByRole("link", { name: "Add staff" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Asha Rao" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Make .* inactive|Give login access|Resend invitation|Send password link|Remove /i })).not.toBeInTheDocument();
  });

  it("allowed to add, they get Add staff; allowed to change, they get the buttons on each row", async () => {
    openPage(undefined, {}, person(["staff.view", "staff.add"]));
    expect(await screen.findByRole("link", { name: "Add staff" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Send password link/ })).not.toBeInTheDocument();
    cleanup();

    openPage(undefined, {}, person(["staff.view", "staff.edit"]));
    await screen.findByText("Asha Rao");
    expect(screen.queryByRole("link", { name: "Add staff" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send password link: Asha Rao" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Asha Rao" })).toBeInTheDocument();
  });
});

describe("a staff member's documents", () => {
  const DOCS = {
    documents: [
      { key: "aadhaarCard", label: "Aadhaar card", file: { name: "Aadhaar card Asha Rao.pdf", size: 4000, contentType: "application/pdf", uploadedAt: "2026-12-05T04:00:00.000Z" } },
      { key: "panCard", label: "PAN card", file: null },
    ],
  };

  it("opens from their row: what they gave, and what is missing", async () => {
    const { calls, user } = openPage([ASHA, RAVI], { "GET /staff/members/asha/documents": () => DOCS });
    await user.click(await screen.findByRole("button", { name: "Documents of Asha Rao" }));
    const dialog = await screen.findByRole("dialog");
    const list = await within(dialog).findByRole("list", { name: "Documents" });
    expect(within(list).getByRole("button", { name: "Download Aadhaar card" })).toBeInTheDocument();
    expect(within(list).getByRole("button", { name: "Upload PAN card" })).toBeInTheDocument();
    expect(within(dialog).getByText("1 of 2 uploaded")).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes("/documents")).map((c) => c.path)).toEqual(["/staff/members/asha/documents"]);
  });

  it("opens from a notification's link", async () => {
    const { router } = openPage([ASHA, RAVI], { "GET /staff/members/asha/documents": () => DOCS });
    await router.navigate("/staff?documents=asha");
    expect(await within(await screen.findByRole("dialog")).findByRole("list", { name: "Documents" })).toBeInTheDocument();
  });

  it("someone who may only look sees which have come, with no file or upload", async () => {
    const { user } = openPage([ASHA], { "GET /staff/members/asha/documents": () => DOCS }, { role: "receptionist", permissions: ["staff.view"] });
    await user.click(await screen.findByRole("button", { name: "Documents of Asha Rao" }));
    const list = await within(await screen.findByRole("dialog")).findByRole("list", { name: "Documents" });
    expect(within(list).queryAllByRole("button")).toEqual([]);
  });
});
