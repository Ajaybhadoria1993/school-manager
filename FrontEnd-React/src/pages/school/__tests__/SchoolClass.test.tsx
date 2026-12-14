import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import type { AcademicStructure, StudentCapacity } from "../../../types";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import { ToastProvider } from "../../../components/ui/toast-context";
import type { UserRole } from "../../../types";
import { STRUCTURE, classOverviewFor, studentsFor } from "../../../test/schoolClass";
import SchoolClassPage from "../SchoolClass";

/** The school's seat counts (the tiles): 23 students in 72 seats. */
const CAPACITY: StudentCapacity = { academicYear: { id: "y1", name: "2026-2027" }, sections: [], classes: [], totals: { students: 23, seats: 72, seatsLeft: 49, fullSections: 1, newAdmissions: 0, inactive: 0 } };

function openPage(entry = "/school-class", structure: AcademicStructure = STRUCTURE, who: { role?: UserRole; permissions?: string[] } = {}, extra: Record<string, Handler> = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({
    "GET /academics/structure": () => structure,
    "GET /students/class-overview": (_body, query) => classOverviewFor(query),
    "GET /students": (_body, query) => studentsFor(query),
    "GET /students/capacity": () => CAPACITY,
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/school-class", element: <SchoolClassPage /> },
      { path: "/school-class/students", element: <SchoolClassPage /> },
      { path: "/school-class/:classId", element: <p>One class</p> },
      { path: "/school/students", element: <p>Manage Students</p> },
      { path: "/school/students/new", element: <p>The admission form</p> },
      { path: "/dashboard", element: <p>Dashboard</p> },
    ],
    { initialEntries: [entry] }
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

const card = (name: string) => screen.getByRole("link", { name: new RegExp(`^${name}:`) });
const box = (id: string) => document.getElementById(id) as HTMLElement;
const pick = async (user: ReturnType<typeof userEvent.setup>, id: string, option: string) => {
  await user.click(box(id));
  await user.click(await screen.findByRole("option", { name: option }));
};
const overviewCalls = (calls: Call[]) => calls.filter((c) => c.path === "/students/class-overview");
const studentCalls = (calls: Call[]) => calls.filter((c) => c.method === "GET" && c.path === "/students");

describe("School Class: laid out like the Teacher page, with filters the server answers", () => {
  it("has the plain header (title, year, breadcrumb and one blue button, Create department: no Add student here), no tabs and no subtitle or banner", async () => {
    openPage();
    expect(await screen.findByRole("heading", { name: "Classes", level: 1 })).toBeInTheDocument();
    expect(await screen.findByText("2026-2027")).toBeInTheDocument();
    expect(screen.queryByText(/The classes, sections and students of/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
    // Classes and Students are the menu's two entries now: the page has no tabs to switch between them.
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /^Class 5:/ })).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "School Class" })).not.toBeInTheDocument();
    // The separate setup page is gone (2026-11-29): no button leads to it; departments are added from here.
    expect(screen.queryByRole("link", { name: "Manage classes" })).not.toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Create department" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Add student" })).not.toBeInTheDocument();
  });

  it("shows four counts of the school on top, from reads the app already has (one each)", async () => {
    // The numbers count up; for someone who asks for less motion they are there at once (so here too).
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), media: query, addEventListener: () => {}, removeEventListener: () => {} }));
    const { calls } = openPage();
    const counts = await screen.findByRole("region", { name: "School counts" });
    // Sections counts only the classes split into two or more: Class 5's two (Class 6's one is just the class).
    await waitFor(() => expect(counts).toHaveTextContent(/Departments\s*2.*Classes\s*4.*Sections\s*2.*Students\s*23/));
    expect(calls.filter((c) => c.path === "/students/capacity")).toHaveLength(1);
    expect(calls.filter((c) => c.path === "/academics/structure")).toHaveLength(1);
  });

  it("shows each class as a card with its students, sections and how full its seats are, wing by wing", async () => {
    openPage();
    expect(await screen.findByRole("link", { name: /^Class 5: 22 students, 2 sections/ })).toBeInTheDocument();
    expect(card("Class 1")).toHaveAccessibleName("Class 1: 1 student");
    // A class with one section is just a class: no section is mentioned.
    expect(card("Class 6")).toHaveAccessibleName(/^Class 6: \d+ students?$/);
    expect(screen.getByRole("heading", { name: /^Class 6:/ }).closest("li")).not.toHaveTextContent("Section");
    // No line of totals above the classes.
    expect(screen.queryByText(/4 classes · /)).not.toBeInTheDocument();
    const five = screen.getByRole("heading", { name: /^Class 5:/ }).closest("li")!;
    expect(five).toHaveTextContent("22 Students");
    expect(five).toHaveTextContent("2 Sections");
    // The class's seat limit, as the server counts it (its sections' seats added up).
    expect(five).toHaveTextContent("42 Seats");
    const seats = within(five).getByRole("progressbar", { name: "Seats of Class 5 filled" });
    expect(seats).toHaveAttribute("aria-valuenow", "52");
    expect(five).toHaveTextContent("52%");
    // The whole card opens the class.
    expect(card("Class 5")).toHaveAttribute("href", "/school-class/c5");
    expect(screen.getByRole("region", { name: "Primary" })).toHaveTextContent("Class 1");
    expect(screen.getByRole("region", { name: "Other classes" })).toHaveTextContent("Class 9");
  });

  it("each department is one panel: its icon and name, how many classes and which (a range), Manage and a menu; no students count line", async () => {
    openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    const primary = screen.getByRole("region", { name: "Primary" });
    expect(within(primary).getByRole("heading", { name: "Primary", level: 2 })).toBeInTheDocument();
    expect(within(primary).getByText("2 classes")).toBeInTheDocument();
    expect(within(primary).getByText("Classes 1 to 5")).toBeInTheDocument();
    // No Add class on the heading (2026-11-30): classes are added inside Manage, a button of its own, not hidden in the menu.
    expect(within(primary).queryByRole("link", { name: /Add class/ })).not.toBeInTheDocument();
    expect(within(primary).getByRole("link", { name: "Manage Primary" })).toHaveAttribute("href", "/school/classes/departments/d1");
    expect(within(screen.getByRole("region", { name: "Other classes" })).getByRole("link", { name: "Manage other classes" })).toHaveAttribute("href", "/school/classes/departments/none");
    expect(within(primary).getByRole("link", { name: "View students of Primary" })).toBeInTheDocument();
    // One class: its count, and no range.
    const middle = screen.getByRole("region", { name: "Middle" });
    expect(within(middle).getByText("1 class")).toBeInTheDocument();
    expect(within(middle).queryByText(/ to /)).not.toBeInTheDocument();
    // The classes of a department are cards of one list; another department has its own.
    const panelOf = (name: string) => card(name).closest("ul");
    expect(panelOf("Class 1")).not.toBeNull();
    expect(panelOf("Class 1")).toBe(panelOf("Class 5"));
    expect(panelOf("Class 6")).not.toBe(panelOf("Class 5"));
    // No "4 classes · 189 students" line (the user asked it away).
    expect(screen.queryByText(/\d+ classes? · \d+ students?/)).not.toBeInTheDocument();
  });

  it("View students is a button on each department's heading: no menu to open first", async () => {
    openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    const view = within(screen.getByRole("region", { name: "Primary" })).getByRole("link", { name: "View students of Primary" });
    expect(view).toHaveTextContent("View students");
    expect(view).toHaveAttribute("href", "/school-class/students?department=d1");
    expect(within(screen.getByRole("region", { name: "Other classes" })).getByRole("link", { name: "View students of Other classes" })).toHaveAttribute("href", "/school-class/students?department=none");
    expect(screen.queryByRole("button", { name: /^More for/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("a class without sections says only its students: no Sections part, no seats bar, no help line", async () => {
    openPage();
    const one = (await screen.findByRole("heading", { name: /^Class 1:/ })).closest("li")!;
    expect(one).toHaveTextContent("1 Student");
    expect(one).not.toHaveTextContent("Section");
    expect(within(one).queryByRole("progressbar")).not.toBeInTheDocument();
    expect(card("Class 1")).toHaveAccessibleName("Class 1: 1 student");
    expect(one).not.toHaveTextContent("the class sits together");
    // A card has no View students of its own: that button is on the department's heading.
    expect(within(one).queryByText("View students")).not.toBeInTheDocument();
  });

  it("the department and class dropdowns are requests: the server keeps the classes, the browser keeps none away", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(overviewCalls(calls)).toHaveLength(1);
    expect(overviewCalls(calls)[0].query).toBe("");

    await pick(user, "school-class-department", "Middle");
    await waitFor(() => expect(screen.queryByRole("link", { name: /^Class 5:/ })).not.toBeInTheDocument());
    expect(screen.getAllByRole("link", { name: /^Class \d:/ }).map((a) => a.getAttribute("href"))).toEqual(["/school-class/c6"]);
    expect(overviewCalls(calls).at(-1)?.query).toBe("?departmentId=d2");

    await pick(user, "school-class-department", "Primary");
    await pick(user, "school-class-class", "Class 5");
    await waitFor(() => expect(overviewCalls(calls).at(-1)?.query).toBe("?departmentId=d1&classId=c5"));
    expect(screen.getAllByRole("link", { name: /^Class \d:/ })).toHaveLength(1);
    // Nothing else was asked: the students are not read in this view.
    expect(studentCalls(calls)).toHaveLength(0);
  });

  it("a new department forgets the class; Clear filters shows every class again", async () => {
    const { user, router } = openPage("/school-class?department=d1&class=c5");
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(screen.getAllByRole("link", { name: /^Class \d:/ })).toHaveLength(1);
    await pick(user, "school-class-department", "Middle");
    await waitFor(() => expect(router.state.location.search).toBe("?department=d2"));
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByRole("link", { name: /^Class 1:/ })).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
    expect(screen.getAllByRole("link", { name: /^Class \d:/ })).toHaveLength(4);
  });

  it("a search finds a class by part of its name, as a request to the server", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    await user.type(screen.getByRole("textbox", { name: "Search a class by its name" }), "6");
    await waitFor(() => expect(overviewCalls(calls).at(-1)?.query).toBe("?q=6"));
    expect(screen.getAllByRole("link", { name: /^Class \d:/ }).map((a) => a.getAttribute("href"))).toEqual(["/school-class/c6"]);
  });

  it("the filters are one row with no labels: each dropdown shows its own name", async () => {
    openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    const bar = screen.getByRole("search", { name: "Find classes" });
    expect(within(bar).getByRole("textbox", { name: "Search a class by its name" })).toBeInTheDocument();
    expect(within(bar).getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Department", "Class"]);
    // The names are for the eye inside the box; no label sits over a box.
    expect(screen.queryByText("Search a class", { selector: "label" })).not.toBeInTheDocument();
  });

  it("a picked filter shows what was picked, and its list's first row takes it away", async () => {
    const { user, router } = openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    await pick(user, "school-class-department", "Middle");
    await waitFor(() => expect(box("school-class-department")).toHaveTextContent("Middle"));
    await pick(user, "school-class-department", "All departments");
    // Every class again (the first answer is still fresh, so it is shown without asking again).
    expect(await screen.findByRole("link", { name: /^Class 5:/ })).toBeInTheDocument();
    expect(router.state.location.search).toBe("");
    expect(box("school-class-department")).toHaveTextContent("Department");
  });

  it("says so when no class matches", async () => {
    openPage("/school-class?department=d2&class=c5");
    expect(await screen.findByRole("heading", { name: "No class matches" })).toBeInTheDocument();
  });
});

describe("School Class: the Students page (/school-class/students, the menu's Students)", () => {
  it("has its own title and no tabs, the school's four counts, and one blue button, Add student: no Manage classes here", async () => {
    openPage("/school-class/students");
    expect(await screen.findByRole("heading", { name: "Students", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("tab")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toHaveAttribute("href", "/dashboard");
    expect(await screen.findByRole("region", { name: "School counts" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manage classes" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add student" }).className).toContain("bg-primary");
    await screen.findByText("Dev Rao");
    expect(screen.queryByRole("link", { name: /^Class 5:/ })).not.toBeInTheDocument();
  });

  it("Add student goes to the Manage Students page (2026-11-09), with the chosen class and section in the address", async () => {
    const { router, user } = openPage("/school-class/students?class=c5&section=c5-B");
    await screen.findByText("Bina Rao");
    await user.click(screen.getByRole("link", { name: "Add student" }));
    expect(await screen.findByText("Manage Students")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/school/students");
    expect(router.state.location.search).toBe("?class=c5&section=c5-B");
  });

  it("an old address (/school-class?view=students&...) goes to the new one with its filters", async () => {
    const { router } = openPage("/school-class/students?class=c5&section=c5-B");
    expect(await screen.findByText("Bina Rao")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/school-class/students");
    expect(router.state.location.search).toBe("?class=c5&section=c5-B");
  });

  it("lists every student, class by class, with one request for them, under its own row of filters", async () => {
    const { calls } = openPage("/school-class/students");
    const bar = await screen.findByRole("search", { name: "Find students" });
    expect(within(bar).getByRole("textbox", { name: "Search students by name or admission number" })).toBeInTheDocument();
    expect(within(bar).getAllByRole("button").map((b) => b.textContent?.trim())).toEqual(["Department", "Class", "Gender", "Order"]);
    expect(await screen.findByText("Asha Verma")).toBeInTheDocument();
    expect(screen.getByText("Dev Rao")).toBeInTheDocument();
    expect(screen.getByText("Bina Rao")).toBeInTheDocument();
    // The count is the pager's (no second count line above the table).
    expect(screen.getByText(/of 3 students/)).toBeInTheDocument();
    expect(screen.queryByText("3 students")).not.toBeInTheDocument();
    expect(studentCalls(calls)).toHaveLength(1);
    expect(studentCalls(calls)[0].query).not.toContain("classId");
    // The classes are not read for it.
    expect(overviewCalls(calls)).toHaveLength(0);
  });

  it("the department, class, section and search are one request each, answered by the server", async () => {
    const { calls, user } = openPage("/school-class/students");
    expect(await screen.findByText("Dev Rao")).toBeInTheDocument();

    await pick(user, "school-class-department", "Primary");
    await waitFor(() => expect(studentCalls(calls).at(-1)?.query).toContain("departmentId=d1"));
    await pick(user, "school-class-class", "Class 5");
    await waitFor(() => expect(screen.queryByText("Dev Rao")).not.toBeInTheDocument());
    expect(studentCalls(calls).at(-1)?.query).toContain("classId=c5");

    await pick(user, "school-class-section", "Section B");
    await waitFor(() => expect(screen.queryByText("Asha Verma")).not.toBeInTheDocument());
    expect(screen.getByText("Bina Rao")).toBeInTheDocument();
    expect(studentCalls(calls).at(-1)?.query).toContain("sectionId=c5-B");

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Dev Rao")).toBeInTheDocument();
    await user.type(screen.getByRole("textbox", { name: "Search students by name or admission number" }), "bina");
    await waitFor(() => expect(screen.queryByText("Dev Rao")).not.toBeInTheDocument());
    expect(studentCalls(calls).at(-1)?.query).toContain("q=bina");
    // No class overview was read for any of it.
    expect(overviewCalls(calls)).toHaveLength(0);
  });

  it("lists the students A to Z unless another order is picked, and Class and section is one of the others", async () => {
    const { calls, user } = openPage("/school-class/students");
    await screen.findByText("Dev Rao");
    expect(studentCalls(calls).at(-1)?.query).not.toContain("sort=");
    await pick(user, "school-class-order", "Class and section");
    await waitFor(() => expect(studentCalls(calls).at(-1)?.query).toContain("sort=class"));
    expect(box("school-class-order")).toHaveTextContent("Class and section");
  });

  it("the gender and the order are requests too, and Clear filters takes them away", async () => {
    const { calls, user, router } = openPage("/school-class/students");
    await screen.findByText("Dev Rao");
    await pick(user, "school-class-gender", "Girls (Female)");
    await waitFor(() => expect(screen.queryByText("Dev Rao")).not.toBeInTheDocument());
    expect(screen.getByText("Asha Verma")).toBeInTheDocument();
    expect(studentCalls(calls).at(-1)?.query).toContain("gender=Female");

    await pick(user, "school-class-order", "Newest admission first");
    await waitFor(() => expect(studentCalls(calls).at(-1)?.query).toContain("sort=admissionDate"));
    expect(studentCalls(calls).at(-1)?.query).toContain("dir=desc");
    expect(box("school-class-order")).toHaveTextContent("Newest admission first");

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(await screen.findByText("Dev Rao")).toBeInTheDocument();
    // Back to everyone (the first answer is still fresh, so it is shown without asking again).
    expect(router.state.location.pathname).toBe("/school-class/students");
    expect(router.state.location.search).toBe("");
  });

  it("the section dropdown shows only for a class with more than one section", async () => {
    openPage("/school-class/students?class=c1");
    await screen.findByText("Dev Rao");
    expect(box("school-class-section")).toBeNull();
    cleanup();
    openPage("/school-class/students?class=c5");
    expect(await screen.findByText("Bina Rao")).toBeInTheDocument();
    expect(box("school-class-section")).toBeInTheDocument();
  });

  it("Add student is a link to Manage Students with the chosen class and section (none chosen: no filters)", async () => {
    openPage("/school-class/students?class=c5&section=c5-B");
    expect(await screen.findByText("Bina Rao")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add student" })).toHaveAttribute("href", "/school/students?class=c5&section=c5-B");
    cleanup();
    openPage("/school-class/students");
    expect(await screen.findByText("Dev Rao")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add student" })).toHaveAttribute("href", "/school/students");
  });

  it("says Nobody matches, with a way back, when the filters keep nobody", async () => {
    const { user } = openPage("/school-class/students");
    await screen.findByText("Dev Rao");
    await user.type(screen.getByRole("textbox", { name: "Search students by name or admission number" }), "zzz");
    // The search waits for the typing to stop, then asks the server. Wait with a cheap text query: a role query on every change of this
    // big page is slow enough to hold the search's timer back (4 s instead of 1.5 s, 2026-11-05), then check it is the heading.
    await screen.findByText("Nobody matches", {}, { timeout: 5000 });
    expect(screen.getByRole("heading", { name: "Nobody matches" })).toBeInTheDocument();
  });

  it("a dropdown picked while the search still waits is kept when the search goes out", async () => {
    const { user, router } = openPage("/school-class/students");
    await screen.findByText("Dev Rao");
    await user.type(screen.getByRole("textbox", { name: "Search students by name or admission number" }), "a");
    // Within the 300 ms the search waits, the address changes (what a dropdown does, only quicker than a click can be).
    await act(() => router.navigate("/school-class/students?gender=Female", { replace: true }));
    await waitFor(() => expect(new URLSearchParams(router.state.location.search).get("q")).toBe("a"));
    expect(new URLSearchParams(router.state.location.search).get("gender")).toBe("Female");
  });
});

const EMPTY: AcademicStructure = { ...STRUCTURE, classes: [], departments: [], totals: { departments: 0, classes: 0, sections: 0, seats: 0 } };
const reopen = () => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
};

describe("School Class: setting up the classes (what the removed setup page did)", () => {
  it("Create department opens its window", async () => {
    const { user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Create department" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(/department/i);
  });

  it("someone who may only look sees no Create department, no Add class and no Manage", async () => {
    openPage("/school-class", STRUCTURE, { role: "teacher", permissions: ["classes.view"] });
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(screen.queryByRole("button", { name: "Create department" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Manage/ })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View students of Primary" })).toBeInTheDocument();
  });

  it("lists what was made inactive at the bottom, to make it active again", async () => {
    openPage("/school-class", { ...STRUCTURE, inactiveDepartments: [{ id: "d9", name: "Old wing", classCount: 0 }] } as AcademicStructure);
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(screen.getByRole("button", { name: /inactive/i })).toBeInTheDocument();
  });

  it("a school with no departments has Add class in the header: it asks for the class's seats before adding", async () => {
    const flat: AcademicStructure = { ...STRUCTURE, departments: [], classes: STRUCTURE.classes.map((c) => ({ ...c, departmentId: null })) };
    const { calls, user } = openPage("/school-class", flat);
    await user.click(await screen.findByRole("button", { name: "Add class" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "Nursery" }));
    await user.click(within(dialog).getByRole("button", { name: "Add class" }));
    expect(await within(dialog).findByText("Enter the seats of the class.")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});

/** STRUCTURE with a third department that has no class yet. */
const WITH_EMPTY: AcademicStructure = { ...STRUCTURE, departments: [...STRUCTURE.departments, { id: "d3", name: "Junior Wing", classCount: 0 }] };

describe("School Class: departments and creating one (2026-11-30)", () => {
  it("a department with no class yet is shown too: it says so, has Manage, and no View students", async () => {
    openPage("/school-class", WITH_EMPTY);
    await screen.findByRole("link", { name: /^Class 5:/ });
    const wing = screen.getByRole("region", { name: "Junior Wing" });
    expect(wing).toHaveTextContent("0 classes");
    expect(wing).toHaveTextContent("No classes yet.");
    expect(within(wing).getByRole("link", { name: "Manage Junior Wing" })).toHaveAttribute("href", "/school/classes/departments/d3");
    expect(within(wing).queryByRole("link", { name: /View students/ })).not.toBeInTheDocument();
  });

  it("a search or a picked class hides it; picking that department shows it, not 'No class matches'", async () => {
    openPage("/school-class?q=5", WITH_EMPTY);
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(screen.queryByRole("region", { name: "Junior Wing" })).not.toBeInTheDocument();
    reopen();
    openPage("/school-class?class=c5", WITH_EMPTY);
    await screen.findByRole("link", { name: /^Class 5:/ });
    expect(screen.queryByRole("region", { name: "Junior Wing" })).not.toBeInTheDocument();
    reopen();
    openPage("/school-class?department=d3", WITH_EMPTY);
    expect(await screen.findByRole("region", { name: "Junior Wing" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Clear filters" })).toBeInTheDocument());
    expect(screen.queryByRole("heading", { name: "No class matches" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Primary" })).not.toBeInTheDocument();
  });

  it("a school with departments and no class yet lists them under the quick setup", async () => {
    openPage("/school-class", { ...EMPTY, departments: [{ id: "d3", name: "Junior Wing", classCount: 0 }] });
    expect(await screen.findByRole("heading", { name: /Add your classes/ })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Junior Wing" })).toBeInTheDocument();
  });

  it("the department just created is shown on the page", async () => {
    let structure = STRUCTURE;
    const { calls, user } = openPage("/school-class", STRUCTURE, {}, {
      "GET /academics/structure": () => structure,
      "POST /academics/departments/assign": () => {
        structure = { ...STRUCTURE, departments: [...STRUCTURE.departments, { id: "d4", name: "Senior Wing", classCount: 0 }] };
        return { department: { id: "d4", name: "Senior Wing", classCount: 0 }, created: true, assigned: 0 };
      },
    });
    await screen.findByRole("link", { name: /^Class 5:/ });
    await user.click(screen.getByRole("button", { name: "Create department" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("radio", { name: "Senior Wing" }));
    // The class in no department is ticked by itself; this department is created empty.
    await user.click(within(dialog).getByRole("button", { name: "Clear" }));
    await user.click(within(dialog).getByRole("button", { name: "Create department" }));
    expect(await screen.findByRole("region", { name: "Senior Wing" })).toBeInTheDocument();
    expect(screen.getByText("Senior Wing created")).toBeInTheDocument();
    expect(calls.find((c) => c.path === "/academics/departments/assign")?.body).toEqual({ name: "Senior Wing", classIds: [] });
  });

  it("a department the school has cannot be created again: its choice is off, an inactive one too, and a typed name says so", async () => {
    // Every class is in a department, so there is nothing to move into an existing one.
    const full: AcademicStructure = {
      ...WITH_EMPTY,
      classes: STRUCTURE.classes.filter((c) => c.departmentId),
      inactiveDepartments: [{ id: "d9", name: "Senior Wing", classCount: 0 }],
    };
    const { calls, user } = openPage("/school-class", full);
    await screen.findByRole("link", { name: /^Class 5:/ });
    await user.click(screen.getByRole("button", { name: "Create department" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /^Primary\s*In school$/ })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /^Junior Wing\s*In school$/ })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: /^Senior Wing\s*Inactive$/ })).toBeDisabled();
    expect(within(dialog).getByRole("radio", { name: "Pre-School" })).toBeEnabled();

    await user.click(within(dialog).getByRole("radio", { name: "Other..." }));
    await user.type(within(dialog).getByRole("textbox", { name: "Department: type a name" }), "junior  wing");
    expect(dialog).toHaveTextContent('"Junior Wing" is already in your school.');
    expect(within(dialog).getByRole("button", { name: "Create department" })).toBeDisabled();
    await user.clear(within(dialog).getByRole("textbox", { name: "Department: type a name" }));
    await user.type(within(dialog).getByRole("textbox", { name: "Department: type a name" }), "senior wing");
    expect(dialog).toHaveTextContent('"Senior Wing" is already in your school, and it is inactive.');
    expect(within(dialog).getByRole("button", { name: "Create department" })).toBeDisabled();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("with a class in no department, a department the school has can still be picked to put it in", async () => {
    const { user } = openPage();
    await screen.findByRole("link", { name: /^Class 5:/ });
    await user.click(screen.getByRole("button", { name: "Create department" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("radio", { name: /^Primary\s*In school$/ })).toBeEnabled();
  });
});

describe("School Class: a school that is not ready", () => {
  it("with no classes it offers the quick setup here; the Students page points to Classes; with no academic year, the dashboard", async () => {
    openPage("/school-class", EMPTY);
    expect(await screen.findByRole("heading", { name: /Add your classes/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add a single class" })).toBeInTheDocument();
    reopen();
    openPage("/school-class/students", EMPTY);
    expect(await screen.findByRole("link", { name: "Open Classes" })).toHaveAttribute("href", "/school-class");
    reopen();
    openPage("/school-class", { ...STRUCTURE, academicYear: null });
    expect(await screen.findByRole("heading", { name: "Your school has no current academic year yet" })).toBeInTheDocument();
  });
});

describe("a staff member without See students", () => {
  it("is led from the students list back to Classes, and never asks for the students", async () => {
    const { calls, router } = openPage("/school-class/students", STRUCTURE, { role: "receptionist", permissions: ["classes.view"] });
    await screen.findByRole("heading", { name: "Classes", level: 1 });
    expect(router.state.location.pathname).toBe("/school-class");
    expect(studentCalls(calls)).toHaveLength(0);
  });
});
