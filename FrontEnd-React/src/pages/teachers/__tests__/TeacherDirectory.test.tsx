import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { STRUCTURE } from "../../../test/schoolClass";
import { DEV, ENGLISH, MATHS, MEENA } from "../../../test/timetableFixtures";
import type { Teacher, UserRole } from "../../../types";
import TeacherDirectoryPage from "../TeacherDirectory";
import InactiveTeachersRedirect from "../InactiveTeachersRedirect";

const ASHA: Teacher = {
  ...MEENA,
  id: "asha",
  name: "Asha Rao",
  mobile: "9000000011",
  email: "asha@school.example",
  employeeCode: "T-7",
  designation: "PGT (Post graduate teacher)",
  classTeacherOf: ["Class 5 - A"],
  login: { username: "asha.rao_12", email: null, isActive: true, pending: false },
};

function openPage(path = "/teachers", extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  // The school admin unless said: the page asks who is looking (what the school allowed them).
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /staff/teachers": () => ({ items: [ASHA, DEV, MEENA] }),
    "GET /staff/teachers/summary": () => ({ teaching: 3, classTeachers: 1, withoutClasses: 1, left: 2 }),
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    "GET /academics/structure": () => STRUCTURE,
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/teachers/inactive", element: <InactiveTeachersRedirect /> },
      { path: "/teachers", element: <TeacherDirectoryPage /> },
      { path: "/teachers/new", element: <p>Add teacher</p> },
      { path: "/teachers/import", element: <p>Bulk upload teachers</p> },
      { path: "/teachers/fields", element: <p>Teacher fields</p> },
      { path: "/teachers/:id", element: <p>One teacher</p> },
      { path: "/teachers/:id/edit", element: <p>Change teacher</p> },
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
  return { calls, router, user: userEvent.setup() };
}

afterEach(() => {
  signOut();
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const listCalls = (calls: Call[]) => calls.filter((c) => c.method === "GET" && c.path === "/staff/teachers");
const lastQuery = (calls: Call[]) => new URLSearchParams(listCalls(calls).at(-1)?.query ?? "");
const rowsOf = (table: HTMLElement) => within(table).getAllByRole("row").slice(1);
type User = ReturnType<typeof userEvent.setup>;
/** Opens a filter (the app's dropdown: its name ends with the filter's name) and picks a row. */
async function pick(user: User, filter: string, option: string) {
  await user.click(screen.getByRole("button", { name: new RegExp(`(^|\\s)${filter}$`) }));
  await user.click(await screen.findByRole("option", { name: option }));
}

describe("Teacher (the menu entry on top)", () => {
  it("has a plain header with Add teacher, and four counts on top", async () => {
    // The numbers count up, as on the dashboard; for someone who asks for less motion they are there at once (so here too).
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const { calls } = openPage();
    expect(await screen.findByRole("heading", { name: "All Teachers", level: 1 })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add teacher" })).toHaveAttribute("href", "/teachers/new");
    const counts = screen.getByRole("region", { name: "Teacher counts" });
    await waitFor(() => expect(counts).toHaveTextContent(/Teachers\s*3.*Class teachers\s*1.*Without classes\s*1.*Have left\s*2/));
    expect(calls.filter((c) => c.path === "/staff/teachers/summary")).toHaveLength(1);
  });

  it("offers Bulk upload next to Add teacher: the teachers a school already has, from Excel (2026-11-07)", async () => {
    const { user, router } = openPage();
    await screen.findByRole("heading", { name: "All Teachers", level: 1 });
    const bulk = screen.getByRole("link", { name: "Bulk upload" });
    expect(bulk).toHaveAttribute("href", "/teachers/import");
    // Beside Add teacher, in front of it (the main button stays last).
    expect(bulk.nextElementSibling).toBe(screen.getByRole("link", { name: "Add teacher" }));
    await user.click(bulk);
    expect(router.state.location.pathname).toBe("/teachers/import");
  });

  it("offers Export, before Bulk upload and Add teacher: it opens the Export page with the list's search and filters (2026-11-13)", async () => {
    const { user, router } = openPage("/teachers?status=all&q=asha&subject=maths&class=c5&designation=PGT%20(Post%20graduate%20teacher)");
    await screen.findByRole("heading", { name: "All Teachers", level: 1 });
    const exportLink = screen.getByRole("link", { name: "Export" });
    expect(exportLink.nextElementSibling).toBe(screen.getByRole("link", { name: "Bulk upload" }));
    const href = new URL(exportLink.getAttribute("href")!, "http://x");
    expect(href.pathname).toBe("/teachers/export");
    expect(Object.fromEntries(href.searchParams)).toEqual({ status: "all", q: "asha", subject: "maths", class: "c5", designation: "PGT (Post graduate teacher)" });
    await user.click(exportLink);
    expect(router.state.location.pathname).toBe("/teachers/export");
  });

  it("has no Fields button: the school's fields are managed from Add teacher and Bulk upload (2026-11-30)", async () => {
    openPage();
    await screen.findByRole("heading", { name: "All Teachers", level: 1 });
    expect(screen.queryByRole("link", { name: "Fields" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export" })).toBeInTheDocument();
  });

  it("opens Export even while the list shows nobody: the Export page shows the file with a sample row (2026-11-13)", async () => {
    openPage("/teachers", { "GET /staff/teachers": () => ({ items: [] }) });
    expect(await screen.findByText("No teachers yet")).toBeInTheDocument();
    const exportLink = screen.getByRole("link", { name: "Export" });
    expect(exportLink).toHaveAttribute("href", "/teachers/export?status=active");
  });

  it("lists every teacher: who they are, how to reach them, what they teach and their class (no Login, Status or Days off column: they are on the teacher's page)", async () => {
    openPage();
    const table = await screen.findByRole("table", { name: "Teachers" });
    const rows = rowsOf(table);
    expect(rows.map((r) => within(r).getAllByRole("link")[0].textContent)).toEqual(["Asha Rao", "Dev Patel", "Meena Singh"]);
    expect(rows[0]).toHaveTextContent("PGT (Post graduate teacher)");
    expect(rows[0]).toHaveTextContent("90000 00011");
    expect(rows[0]).toHaveTextContent("asha@school.example");
    expect(rows[0]).toHaveTextContent("Class 5 - A");
    // The table is who, contact, what they teach and their classes, and the pencil: nothing wider than the screen.
    expect(within(table).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["Teacher", "Contact", "Can teach", "Classes & subjects", "Action"]);
    expect(rows[0]).not.toHaveTextContent("asha.rao_12");
    expect(rows[0]).not.toHaveTextContent("Teaching");
    expect(rows[0]).not.toHaveTextContent("Comes every day");
    expect(rows[2]).toHaveTextContent("Mathematics");
    expect(rows[1]).toHaveTextContent("Nothing assigned yet");
    expect(screen.getByText("Showing 1 to 3 of 3 teachers")).toBeInTheDocument();
  });

  it("shows the classes side by side in one line: four, then how many more (2026-12-13, the owner's reference)", async () => {
    const given = (label: string, subjectNames: string[]) => ({ academicYear: { id: "y", name: "2026-2027" }, classId: label, sectionId: null, label, subjectNames });
    const busy = { ...ASHA, classTeacherOf: [], assignments: [given("Class 1", ["EVS"]), given("Class 2 - C", ["EVS", "Maths"]), given("Class 3", ["EVS"]), given("Class 4", ["EVS"]), given("Class 5", ["EVS"]), given("Class 6", ["EVS"])] };
    openPage("/teachers", { "GET /staff/teachers": () => ({ items: [busy] }) });
    const row = rowsOf(await screen.findByRole("table", { name: "Teachers" }))[0];
    const chips = within(row).getByRole("list", { name: "Classes of Asha Rao" });
    expect(within(chips).getAllByRole("listitem").map((c) => c.textContent)).toEqual(["Class 1 - EVS", "Class 2 - C - EVS +1", "Class 3 - EVS", "Class 4 - EVS", "+2 more"]);
    expect(chips.className).not.toContain("flex-col");
    expect(within(chips).getByText("+2 more")).toHaveAttribute("title", "Class 5 - EVS, Class 6 - EVS");
  });

  it("shows who is a class teacher on a line of its own, above the classes; one class alone names its subjects (2026-12-13)", async () => {
    const one = { ...ASHA, classTeacherOf: ["Nursery - A"], assignments: [{ academicYear: { id: "y", name: "2026-2027" }, classId: "n", sectionId: null, label: "Nursery - A", subjectNames: ["Art", "English", "Hindi", "Maths", "Music"] }] };
    openPage("/teachers", { "GET /staff/teachers": () => ({ items: [one, DEV] }) });
    const [asha, dev] = rowsOf(await screen.findByRole("table", { name: "Teachers" }));
    const badge = within(asha).getByText("Class teacher - Nursery - A");
    const chips = within(asha).getByRole("list", { name: "Classes of Asha Rao" });
    expect(badge.compareDocumentPosition(chips) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(chips).not.toContainElement(badge);
    expect(within(chips).getAllByRole("listitem").map((c) => c.textContent)).toEqual(["Nursery - A - Art, English, Hindi +2"]);
    expect(dev).not.toHaveTextContent("Class teacher");
  });

  it("shows twelve teachers a page (like the students' list), with the page numbers under them; a filter starts again at the first", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({ ...ASHA, id: `t${i}`, name: `Teacher ${String(i + 1).padStart(2, "0")}` }));
    const { user, router } = openPage("/teachers", { "GET /staff/teachers": () => ({ items: many }) });
    const table = await screen.findByRole("table", { name: "Teachers" });
    expect(rowsOf(table)).toHaveLength(12);
    expect(screen.getByText("Showing 1 to 12 of 30 teachers")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Page 3" }));
    expect(rowsOf(await screen.findByRole("table", { name: "Teachers" }))).toHaveLength(6);
    expect(router.state.location.search).toContain("page=3");
    await pick(user, "Subject", "Mathematics");
    await waitFor(() => expect(router.state.location.search).not.toContain("page="));
  });

  it("opens a teacher from the name or anywhere on the row, and changes one from the pencil", async () => {
    const { user, router } = openPage();
    const table = await screen.findByRole("table", { name: "Teachers" });
    await user.click(within(table).getByRole("link", { name: "Asha Rao" }));
    expect(router.state.location.pathname).toBe("/teachers/asha");

    await router.navigate("/teachers");
    await user.click(within(await screen.findByRole("table", { name: "Teachers" })).getByText("asha@school.example"));
    expect(router.state.location.pathname).toBe("/teachers/asha");

    await router.navigate("/teachers");
    const pencil = await screen.findByRole("link", { name: "Edit Asha Rao" });
    expect(pencil).toHaveAttribute("href", "/teachers/asha/edit");
    await user.click(pencil);
    expect(router.state.location.pathname).toBe("/teachers/asha/edit");
  });

  it("keeps one icon on a row, a pencil: Week, Give classes, Has left and Bring back are on the teacher's own page (2026-11-13)", async () => {
    openPage();
    const table = await screen.findByRole("table", { name: "Teachers" });
    const rows = rowsOf(table);
    for (const row of rows) {
      for (const name of [/^Week$/, /Give .* classes/, /has left/i, /^Bring back/, /^Change$/]) {
        expect(within(row).queryByRole("link", { name })).not.toBeInTheDocument();
        expect(within(row).queryByRole("button", { name })).not.toBeInTheDocument();
      }
    }
    // The pencil is an icon only (no word beside it): its name is for a screen reader.
    const pencil = within(rows[0]).getByRole("link", { name: "Edit Asha Rao" });
    expect(pencil.textContent).toBe("");
    expect(within(rows[0]).getAllByRole("link")).toHaveLength(2);
  });

  it("has no pencil on a teacher who has left: the teacher's page brings them back", async () => {
    openPage("/teachers/inactive", { "GET /staff/teachers": () => ({ items: [{ ...ASHA, isActive: false, login: { username: "asha.rao_12", email: null, isActive: false, pending: false } }] }) });
    const table = await screen.findByRole("table", { name: "Teachers" });
    expect(within(table).queryByRole("link", { name: "Edit Asha Rao" })).not.toBeInTheDocument();
    expect(within(table).queryByRole("button", { name: /Bring back/ })).not.toBeInTheDocument();
    // With no Status column, a teacher who has left says so under the name.
    expect(within(table).getByText("Left")).toBeInTheDocument();
  });

  it("loads teaching teachers first and opens the inactive list from its own address", async () => {
    const { calls, user, router } = openPage();
    await screen.findByRole("table", { name: "Teachers" });
    expect(lastQuery(calls).get("status")).toBe("active");
    await user.type(screen.getByRole("textbox", { name: "Search teachers" }), "asha");
    await waitFor(() => expect(lastQuery(calls).get("search")).toBe("asha"));
    // One request for the word, not one for each letter.
    expect(listCalls(calls).filter((c) => c.query.includes("search=")).length).toBe(1);
    await router.navigate("/teachers/inactive?q=asha");
    await waitFor(() => expect(lastQuery(calls).get("status")).toBe("inactive"));
  });

  it("has the search and three filters (Subject, Class, Designation), each showing its own name (no labels)", async () => {
    openPage();
    await screen.findByRole("table", { name: "Teachers" });
    const bar = screen.getByRole("search", { name: "Find teachers" });
    expect(within(bar).getByRole("textbox", { name: "Search teachers" })).toBeInTheDocument();
    const dropdowns = within(bar).getAllByRole("button").map((b) => b.textContent?.trim());
    expect(dropdowns).toEqual(["Subject", "Class", "Designation"]);
    // The other filters are gone (the user asked on 2026-11-03).
    for (const gone of ["Employment", "Gender", "Login", "Class teacher"]) {
      expect(screen.queryByRole("button", { name: new RegExp(`(^|\\s)${gone}$`) })).not.toBeInTheDocument();
    }
  });

  it("filters by what they teach, a class and their post, each a question to the server kept in the address; the counts are not asked again", async () => {
    const { calls, user, router } = openPage();
    await screen.findByRole("table", { name: "Teachers" });
    await pick(user, "Subject", "Mathematics");
    await waitFor(() => expect(lastQuery(calls).get("subjectId")).toBe("maths"));
    expect(screen.getByRole("button", { name: /(^|\s)Subject$/ })).toHaveTextContent("Mathematics");
    await pick(user, "Class", "Class 5");
    await waitFor(() => expect(lastQuery(calls).get("classId")).toBe("c5"));
    await pick(user, "Designation", "PGT (Post graduate teacher)");
    await waitFor(() => expect(lastQuery(calls).get("designation")).toBe("PGT (Post graduate teacher)"));
    expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toMatchObject({ subject: "maths", class: "c5", designation: "PGT (Post graduate teacher)" });
    // The counts on top are the school's: a filter does not ask for them again.
    expect(calls.filter((c) => c.path === "/staff/teachers/summary")).toHaveLength(1);

    // "All subjects" in the list takes that one filter away.
    await pick(user, "Subject", "All subjects");
    await waitFor(() => expect(lastQuery(calls).get("subjectId")).toBeNull());
    expect(screen.getByRole("button", { name: /(^|\s)Subject$/ })).toHaveTextContent("Subject");
  });

  it("a dropdown picked while the search still waits is kept when the search goes out", async () => {
    const { user, router } = openPage();
    await screen.findByRole("table", { name: "Teachers" });
    await user.type(screen.getByRole("textbox", { name: "Search teachers" }), "a");
    // Within the 300 ms the search waits, the address changes (what a dropdown does, only quicker than a click can be).
    await act(() => router.navigate("/teachers?subject=maths", { replace: true }));
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("q")).toBe("a"));
    expect(new URLSearchParams(router.state.location.search).get("subject")).toBe("maths");
  });

  it("starts from the filters in the address (an old address with a filter that is gone asks nothing for it), and Clear filters takes them all away", async () => {
    const { calls, user } = openPage("/teachers?subject=maths&class=c5&login=with");
    await screen.findByRole("table", { name: "Teachers" });
    expect(lastQuery(calls).get("subjectId")).toBe("maths");
    expect(lastQuery(calls).get("classId")).toBe("c5");
    expect(lastQuery(calls).get("login")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    await waitFor(() => expect(lastQuery(calls).get("subjectId")).toBeNull());
    expect(lastQuery(calls).get("classId")).toBeNull();
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();
  });

  it("shows inactive teachers on their sidebar page and still supports older all-teacher links", async () => {
    const GONE: Teacher = { ...DEV, id: "gone", name: "Gone Teacher", isActive: false };
    const { calls, router } = openPage("/teachers/inactive", {
      "GET /staff/teachers": (_body, query) => ({ items: query.get("status") === "active" ? [ASHA] : query.get("status") === "inactive" ? [GONE] : [ASHA, GONE] }),
    });
    await screen.findByRole("table", { name: "Teachers" });
    await waitFor(() => expect(lastQuery(calls).get("status")).toBe("inactive"));
    // (Twice in the page: the Status column, and under the name for a phone, where that column is hidden.)
    await waitFor(() => expect(within(rowsOf(screen.getByRole("table", { name: "Teachers" }))[0]).getAllByText("Left").length).toBeGreaterThan(0));
    await router.navigate("/teachers?status=all");
    await waitFor(() => expect(lastQuery(calls).get("status")).toBe("all"));
  });

  describe("Active teachers and Inactive are TABS of this page (2026-11-22), not two pages of the menu", () => {
    const tabs = () => screen.getByRole("tablist", { name: "Which teachers to show" });
    const tab = (name: RegExp) => within(tabs()).getByRole("tab", { name });
    const here = (router: ReturnType<typeof openPage>["router"]) => router.state.location.pathname + router.state.location.search;
    const GONE: Teacher = { ...DEV, id: "gone", name: "Gone Teacher", isActive: false };
    const byStatus = { "GET /staff/teachers": (_body: unknown, query: URLSearchParams) => ({ items: query.get("status") === "inactive" ? [GONE] : [ASHA] }) };

    it("has the two tabs with their counts (the numbers the page already reads), Active teachers open", async () => {
      const { calls } = openPage();
      await screen.findByRole("table", { name: "Teachers" });
      await waitFor(() => expect(within(tabs()).getAllByRole("tab").map((t) => t.textContent)).toEqual(["Active teachers3", "Inactive2"]));
      expect(tab(/Active teachers/)).toHaveAttribute("aria-selected", "true");
      expect(tab(/Inactive/)).toHaveAttribute("aria-selected", "false");
      // The counts cost no request of their own.
      expect(calls.filter((c) => c.path === "/staff/teachers/summary")).toHaveLength(1);
    });

    it("sits BETWEEN the four counts and the filter row: counts, then tabs, then the search box", async () => {
      openPage();
      await screen.findByRole("table", { name: "Teachers" });
      const counts = screen.getByRole("region", { name: "Teacher counts" });
      const search = screen.getByRole("search", { name: "Find teachers" });
      const follows = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      expect(follows(counts, tabs())).toBe(true);
      expect(follows(tabs(), search)).toBe(true);
    });

    it("Inactive asks the server for the teachers who left and shows them; Active teachers brings the others back; the search is kept", async () => {
      const { calls, user, router } = openPage("/teachers?q=a", byStatus);
      await screen.findByText("Asha Rao");
      await user.click(tab(/Inactive/));
      expect(await screen.findByText("Gone Teacher")).toBeInTheDocument();
      expect(here(router)).toBe("/teachers?q=a&status=inactive");
      expect(tab(/Inactive/)).toHaveAttribute("aria-selected", "true");
      expect(lastQuery(calls).get("status")).toBe("inactive");
      expect(lastQuery(calls).get("search")).toBe("a");
      await user.click(tab(/Active teachers/));
      expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
      expect(here(router)).toBe("/teachers?q=a");
      expect(tab(/Active teachers/)).toHaveAttribute("aria-selected", "true");
    });

    it("opens straight on Inactive from the address (a link, a reload)", async () => {
      openPage("/teachers?status=inactive", byStatus);
      expect(await screen.findByText("Gone Teacher")).toBeInTheDocument();
      expect(tab(/Inactive/)).toHaveAttribute("aria-selected", "true");
    });

    it("the old address /teachers/inactive leads to the Inactive tab, keeping the search", async () => {
      const { router } = openPage("/teachers/inactive?q=asha", byStatus);
      expect(await screen.findByText("Gone Teacher")).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/teachers");
      expect(Object.fromEntries(new URLSearchParams(router.state.location.search))).toEqual({ status: "inactive", q: "asha" });
      expect(tab(/Inactive/)).toHaveAttribute("aria-selected", "true");
    });

    it("a teacher opened from the Inactive tab brings the person back to the Inactive tab", async () => {
      const { user, router } = openPage("/teachers?status=inactive", byStatus);
      await user.click(await screen.findByRole("link", { name: "Gone Teacher" }));
      expect(router.state.location.pathname).toBe("/teachers/gone");
      expect(router.state.location.state).toMatchObject({ cameFrom: { href: "/teachers?status=inactive", label: "Inactive teachers" } });
    });

    it("a school with no teachers at all (nobody active, nobody who left) has no tabs, only the card that says so", async () => {
      openPage("/teachers", { "GET /staff/teachers": () => ({ items: [] }), "GET /staff/teachers/summary": () => ({ teaching: 0, classTeachers: 0, withoutClasses: 0, left: 0 }) });
      expect(await screen.findByText("No teachers yet")).toBeInTheDocument();
      expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    });
  });

  it("says so when nobody matches, with a way back", async () => {
    const { user, calls } = openPage("/teachers?designation=Coordinator", { "GET /staff/teachers": () => ({ items: [] }) });
    expect(await screen.findByText("No teacher matches")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Clear filters" })[0]);
    await waitFor(() => expect(lastQuery(calls).get("designation")).toBeNull());
  });

  it("with no teachers at all, says so under the Add teacher button", async () => {
    openPage("/teachers", { "GET /staff/teachers": () => ({ items: [] }), "GET /staff/teachers/summary": () => ({ teaching: 0, classTeachers: 0, withoutClasses: 0, left: 0 }) });
    expect(await screen.findByText("No teachers yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Add teacher" }).every((l) => l.getAttribute("href") === "/teachers/new")).toBe(true);
  });
});

describe("the Teacher page for a person the school allowed (Permissions)", () => {
  const person = (permissions: string[]) => ({ role: "receptionist" as const, permissions });
  const buttons = () => ["Fields", "Manage fields", "Export", "Bulk upload", "Add teacher"].filter((name) => screen.queryByRole("link", { name }) || screen.queryByRole("button", { name }));

  it("a person who may only see the teachers reads the list: no Add teacher, Bulk upload, Fields, Export, and no pencil to change one", async () => {
    openPage("/teachers", {}, person(["teachers.view"]));
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual([]);
    expect(screen.queryByRole("link", { name: /^Edit / })).not.toBeInTheDocument();
  });

  it("each button comes with its own permission", async () => {
    openPage("/teachers", {}, person(["teachers.view", "teachers.add"]));
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual(["Bulk upload", "Add teacher"]);
    cleanup();

    openPage("/teachers", {}, person(["teachers.view", "teachers.export"]));
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual(["Export"]);
    cleanup();

    openPage("/teachers", {}, person(["teachers.view", "teachers.settings"]));
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual([]);
    cleanup();

    openPage("/teachers", {}, person(["teachers.view", "teachers.edit"]));
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual([]);
    expect(screen.getAllByRole("link", { name: /^Edit / }).length).toBeGreaterThan(0);
  });

  it("the school admin and the principal have everything", async () => {
    openPage("/teachers", {}, { role: "principal", permissions: [] });
    await screen.findByText("Asha Rao");
    expect(buttons()).toEqual(["Export", "Bulk upload", "Add teacher"]);
  });
});
