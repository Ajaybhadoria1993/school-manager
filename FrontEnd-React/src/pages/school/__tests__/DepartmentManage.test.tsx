import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import type { ClassItem } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { STRUCTURE as BASE } from "../../../test/schoolClass";
import DepartmentManagePage from "../DepartmentManage";

/**
 * Primary holds Class 1 (40 seats, no sections) and Class 5 (sections A 40 and B 2, so 42 seats; its stored number, 100, is an old one);
 * Middle holds Class 6, whose own seats were never set (it has one section of 30).
 */
const SEATS: Record<string, number | null> = { c1: 40, c5: 100, c6: null };
const STRUCTURE = {
  ...BASE,
  classes: BASE.classes.map((c) => (c.id in SEATS ? { ...c, capacity: SEATS[c.id] } : c)),
};
const classOf = (id: string): ClassItem => STRUCTURE.classes.find((c) => c.id === id)!;

/** `more`: the server says the department has this many classes in all (so the list has several pages), though it sends only these. */
function department(entry = "/school/classes/departments/d1", more?: number, structure: typeof STRUCTURE = STRUCTURE, extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    "GET /academics/structure": () => structure,
    "GET /academics/classes": (_body, query) => {
      const items = structure.classes.filter((c) => c.departmentId === (query.get("departmentId") === "none" ? null : query.get("departmentId")));
      const total = more ?? items.length;
      return { items, page: 1, limit: 10, total, totalPages: Math.ceil(total / 10) };
    },
    "GET /academics/classes/c1": () => structure.classes.find((c) => c.id === "c1"),
    "GET /academics/classes/c5": () => classOf("c5"),
    "GET /academics/classes/c6": () => classOf("c6"),
    "POST /academics/departments/d1/classes": () => ({ department: { id: "d1", name: "Primary", classCount: 3 }, moved: 0, created: 1 }),
    "PATCH /academics/classes/c1": (body) => ({ ...classOf("c1"), ...(body as object) }),
    "PATCH /academics/classes/c5": (body) => ({ ...classOf("c5"), ...(body as object) }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], { initialEntries: [entry] });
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

describe("a department's screen, the top of the page", () => {
  it("is a plain header like Students: the name, what is in it, a way back, and the neighbouring department", async () => {
    department();
    const title = await screen.findByRole("heading", { name: "Primary", level: 1 });
    const header = title.closest("header")!;
    expect(header).toHaveTextContent("2 classes");
    expect(header).toHaveTextContent("2 sections");
    // The department's seats are those of its classes: 40, and Class 5's sections' 42.
    expect(header).toHaveTextContent("82 seats");
    expect(within(header).getByRole("link", { name: "Classes" })).toHaveAttribute("href", "/school-class");
    expect(within(header).getByRole("link", { name: /Middle/ })).toHaveAttribute("href", "/school/classes/departments/d2");
    // No deep-blue banner.
    expect(document.querySelector(".from-navy")).toBeNull();
  });
});

describe("a department's screen, the search and the list", () => {
  it("has one slim row for the search and the sort, not a card of its own, with no titles above the boxes", async () => {
    department();
    const bar = await screen.findByRole("search");
    expect(within(bar).getByRole("textbox", { name: "Search classes by name" })).toBeInTheDocument();
    expect(bar.closest(".shadow-card")).toBeNull();
    expect(screen.queryByText("Class name")).toBeNull();
    expect(screen.queryByText("Sort by")).toBeNull();
    expect(within(bar).getByRole("button", { name: "Sorted lowest first: press for highest first" })).toHaveTextContent("Lowest first");
  });

  it("shows no paging controls for a short list: 'Showing 1 to 2 of 2' says nothing the list does not", async () => {
    department();
    await screen.findByRole("button", { name: /Class 1/ });
    expect(screen.queryByText(/Showing/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Next page" })).toBeNull();
  });

  it("shows them when the list has more than one page", async () => {
    department("/school/classes/departments/d1", 25);
    await screen.findByRole("button", { name: /Class 1/ });
    expect(await screen.findByText("Showing 1 to 2 of 25")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Next page" })).toBeEnabled();
  });
});

describe("a class with one section is just a class", () => {
  it("says no section in the list, and shows its room and seats with no section name or bin, offering to split it", async () => {
    department("/school/classes/departments/d2?class=c6");
    expect(await screen.findByRole("heading", { name: "Room and seats" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Room of Class 6 - A" })).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Name of Class 6 - A" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Class 6 - A" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make sections of Class 6" })).toHaveTextContent("Make sections");
    expect(screen.queryByText(/1 section/)).not.toBeInTheDocument();
    expect(screen.queryByText(/seats are in sections/)).not.toBeInTheDocument();
  });
});

describe("a department's screen, the seats of each class", () => {
  it("shows every class's seats in the list, even a class with no sections, and says so when they are not set", async () => {
    department();
    const rows = await screen.findAllByRole("button", { name: /Class (1|5)/ });
    expect(rows[0]).toHaveTextContent("Class 1");
    // A class that is not split says only its seats.
    expect(rows[0]).toHaveTextContent("40 seats");
    expect(rows[0]).not.toHaveTextContent(/section/i);
    expect(rows[1]).toHaveTextContent("2 sections · 42 seats");

    cleanup();
    department("/school/classes/departments/d2");
    const middle = await screen.findByRole("button", { name: /Class 6/ });
    expect(middle).toHaveTextContent("30 seats");
  });

  it("a class with sections has no seats box of its own: it says how many they have together", async () => {
    department("/school/classes/departments/d1?class=c5");
    expect(await screen.findByText("42 seats in all.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Seats of Class 5" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Seats of Class 5 - A" })).toHaveValue("40");
  });

  it("adds no note under a class with no sections: its seats are in the box and that is all there is to say", async () => {
    department("/school/classes/departments/d1?class=c1");
    expect(await screen.findByRole("textbox", { name: "Seats of Class 1" })).toHaveValue("40");
    // A help button is a box: it may not sit inside a paragraph (the browser reports it as an error).
    expect(document.querySelector("p div")).toBeNull();
    expect(screen.queryByText(/for the whole class/)).toBeNull();
    expect(screen.queryByText(/of 40 seats/)).toBeNull();
  });

  it("asks for the seats of a class with no sections that has none yet, without holding a rename back", async () => {
    const none = { ...STRUCTURE, classes: STRUCTURE.classes.map((c) => (c.id === "c1" ? { ...c, capacity: null } : c)) };
    department("/school/classes/departments/d1?class=c1", undefined, none);
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 1" });
    expect(seats).toHaveValue("");
    expect(screen.getByText("Seats not set. Enter them and press Save.")).toBeInTheDocument();
  });

  it("changes the seats with the one Save, and sends only the seats", async () => {
    const { calls, user } = department("/school/classes/departments/d1?class=c1");
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 1" });
    const save = screen.getByRole("button", { name: "Save changes" });
    expect(save).toBeDisabled();

    await user.clear(seats);
    await user.type(seats, "55");
    expect(save).toBeEnabled();
    await user.click(save);

    await waitFor(() => expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(1));
    expect(calls.find((c) => c.method === "PATCH")).toMatchObject({ path: "/academics/classes/c1", body: { capacity: 55 } });
  });

  it("will not save empty seats, says why, and sends nothing", async () => {
    const { calls, user } = department("/school/classes/departments/d1?class=c1");
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 1" });
    await user.clear(seats);
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("Enter the seats of the class.")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "PATCH")).toHaveLength(0);
  });

});

describe("a department's screen, the class on the right", () => {
  it("says a class with no sections has none and puts the one button that adds one in the middle of that box, not twice", async () => {
    department("/school/classes/departments/d1?class=c1");
    expect(await screen.findByText("No sections yet")).toBeInTheDocument();
    expect(screen.getByText("Add sections (A, B, C) only if this class is split into groups.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Add section A to Class 1" })).toHaveLength(1);
    // The old long explanations are gone.
    expect(screen.queryByText(/sits together/)).toBeNull();
    expect(screen.queryByText(/Not split into sections/)).toBeNull();
  });

  it("keeps the Section button in the header once the class has sections", async () => {
    department("/school/classes/departments/d1?class=c5");
    expect(await screen.findByRole("button", { name: "Add section C to Class 5" })).toBeInTheDocument();
    expect(screen.queryByText("No sections yet")).toBeNull();
  });

  it("does not repeat itself for a class that is already in a department", async () => {
    department("/school/classes/departments/d1?class=c1");
    await screen.findByRole("textbox", { name: "Seats of Class 1" });
    expect(screen.queryByText(/It is in no department yet/)).toBeNull();
  });
});

describe("a department's screen, renaming the department and making it inactive", () => {
  it("is done from the pencil beside the name: one window with the name, and no way to delete anything", async () => {
    department();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Rename or make Primary inactive" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Department name")).toBeInTheDocument();
    expect(within(dialog).getByText("Pick a name from the list, or choose Other... to type your own.")).toBeInTheDocument();
    expect(within(dialog).queryByText(/Delete/)).toBeNull();
  });

  it("will not make a department with active classes inactive: it says how many, and the button is off", async () => {
    department();
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Rename or make Primary inactive" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("It still has 2 active classes. Make them inactive first.")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Make inactive" })).toBeDisabled();
  });

  it("asks first, then makes a department with no active class inactive and goes back to the classes", async () => {
    const calls = fakeApi({
      "GET /academics/structure": () => ({ ...STRUCTURE, departments: [{ id: "d1", name: "Primary", classCount: 0 }] }),
      "GET /academics/classes": () => ({ items: [], page: 1, limit: 10, total: 0, totalPages: 1 }),
      "POST /academics/departments/d1/deactivate": () => ({ id: "d1", name: "Primary", classCount: 0, status: "inactive" }),
    });
    const router = createMemoryRouter(
      [
        { path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> },
        { path: "/school-class", element: <p>The classes list</p> },
      ],
      { initialEntries: ["/school/classes/departments/d1"] }
    );
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Rename or make Primary inactive" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Make inactive" }));

    expect(await screen.findByText("Make Primary inactive?")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is deleted/)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);

    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Make inactive" }));
    expect(await screen.findByText("The classes list")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/academics/departments/d1/deactivate"]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });
});

describe("a department's screen, a class is made inactive, never deleted", () => {
  it("has Make inactive and no Delete, and asks first, saying nothing is deleted", async () => {
    department("/school/classes/departments/d1?class=c1");
    const user = userEvent.setup();
    expect(await screen.findByRole("button", { name: "Make Class 1 inactive" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete Class 1/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Make Class 1 inactive" }));
    expect(await screen.findByText("Make Class 1 inactive?")).toBeInTheDocument();
    expect(screen.getByText(/Nothing is deleted/)).toBeInTheDocument();
    expect(screen.getByText(/still has students cannot be made inactive/)).toBeInTheDocument();
  });

  it("sends only the deactivate request (never a delete)", async () => {
    const { calls, user } = department("/school/classes/departments/d1?class=c1");
    await user.click(await screen.findByRole("button", { name: "Make Class 1 inactive" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Make inactive" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/academics/classes/c1/deactivate"]);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(0);
  });

  it("a class that still has students is refused: the server's words are shown in the window, and the class stays", async () => {
    fakeApi({
      "GET /academics/structure": () => STRUCTURE,
      "GET /academics/classes": () => ({ items: [classOf("c1")], page: 1, limit: 10, total: 1, totalPages: 1 }),
      "GET /academics/classes/c1": () => classOf("c1"),
      "POST /academics/classes/c1/deactivate": () =>
        new Response(JSON.stringify({ success: false, message: "Class 1 has 12 students. Move them to another class, or make them inactive, first.", code: "CLASS_HAS_STUDENTS" }), {
          status: 409,
          headers: { "Content-Type": "application/json" },
        }),
    });
    const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], {
      initialEntries: ["/school/classes/departments/d1?class=c1"],
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Make Class 1 inactive" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Make inactive" }));
    expect(await within(await screen.findByRole("dialog")).findByText("Class 1 has 12 students. Move them to another class, or make them inactive, first.")).toBeInTheDocument();
    // Still on the class: the window is open over it and nothing left the screen (the page behind a window is hidden from a screen reader).
    expect(screen.getByRole("textbox", { name: "Seats of Class 1", hidden: true })).toBeInTheDocument();
  });

  it("shows an inactive class read-only, with who made it inactive and Make active", async () => {
    const inactive: ClassItem = { ...classOf("c1"), status: "inactive", inactive: { at: "2026-11-10T10:00:00.000Z", by: { name: "Meena Rao", role: "school_admin" } } };
    fakeApi({
      "GET /academics/structure": () => STRUCTURE,
      "GET /academics/classes": () => ({ items: [], page: 1, limit: 10, total: 0, totalPages: 1 }),
      "GET /academics/classes/c1": () => inactive,
      "POST /academics/classes/c1/reactivate": () => ({ ...inactive, status: "active", inactive: null }),
    });
    const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], {
      initialEntries: ["/school/classes/departments/d1?class=c1"],
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    expect(await screen.findByText(/made inactive by Meena Rao on/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make Class 1 active" })).toBeInTheDocument();
    // Read-only: nothing to type in, nothing to save, nothing to make inactive.
    expect(screen.queryByRole("textbox", { name: "Seats of Class 1" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Save changes" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Make Class 1 inactive" })).toBeNull();
  });
});

describe("a department's screen, adding a class to it", () => {
  async function typeANewClass() {
    const page = department();
    await screen.findByRole("heading", { name: "Primary", level: 1 });
    await page.user.click(screen.getByRole("button", { name: "Add class" }));
    const name = await screen.findByRole("combobox", { name: "Add a class to Primary" });
    await page.user.type(name, "Class 2");
    // The list of classes stays open while a name that is in it is typed, and hides the rest of the page from a screen reader: close it.
    await page.user.keyboard("{Escape}");
    return page;
  }

  it("needs the seats of a class that is new: a Seats box appears, and without it nothing is sent", async () => {
    const { calls, user } = await typeANewClass();
    expect(await screen.findByRole("textbox", { name: "Seats of Class 2" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Add this class" }));
    expect(await screen.findByText("Enter the seats of the class.")).toBeInTheDocument();
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("sends the seats with the new class", async () => {
    const { calls, user } = await typeANewClass();
    await user.type(await screen.findByRole("textbox", { name: "Seats of Class 2" }), "45");
    await user.click(screen.getByRole("button", { name: "Add this class" }));

    await waitFor(() => expect(calls.filter((c) => c.method === "POST")).toHaveLength(1));
    expect(calls.find((c) => c.method === "POST")).toMatchObject({
      path: "/academics/departments/d1/classes",
      body: { classIds: [], names: ["Class 2"], capacity: 45, sectionCount: 0 },
    });
  });
});

describe("a department's screen, adding a section to a class that has seats", () => {
  it("takes any number of seats and says what the class will have; the name starts with a capital", async () => {
    const { calls, user } = department("/school/classes/departments/d1?class=c5");
    await user.click(await screen.findByRole("button", { name: "Add section C to Class 5" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).queryByText(/seats left/)).not.toBeInTheDocument();

    const name = within(dialog).getByRole("textbox", { name: /Section name/ });
    await user.clear(name);
    await user.type(name, "science");
    expect(name).toHaveValue("Science");
    // 42 are held of 100: 80 more make the class 122.
    await user.type(within(dialog).getByRole("textbox", { name: /Seats/ }), "80");
    expect(within(dialog).getByText(/Class 5 will then have 122 seats\./)).toBeInTheDocument();
    await user.type(within(dialog).getByRole("textbox", { name: /Room/ }), "202");
    await user.click(within(dialog).getByRole("button", { name: "Add section" }));
    await waitFor(() => expect(calls.some((c) => c.method === "POST")).toBe(true));
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/academics/classes/c5/sections", body: { name: "Science", capacity: 80, room: "202" } });
  });
});

describe("a department's screen, a class with students in it cannot get a first section by hand", () => {
  const REFUSED = () =>
    new Response(
      JSON.stringify({
        success: false,
        message: "Class 1 has 40 students who are not in a section. Divide the class into sections instead: the students are shared out between them.",
        code: "CLASS_HAS_UNSECTIONED_STUDENTS",
        details: [{ path: "classId", message: "40 students are not in a section", enrolled: 40 }],
      }),
      { status: 409, headers: { "Content-Type": "application/json" } }
    );

  async function openAddSection(handlers: Parameters<typeof fakeApi>[0] = {}) {
    const calls = fakeApi({
      "GET /academics/structure": () => ({ ...STRUCTURE, classes: STRUCTURE.classes.map((c) => (c.id === "c1" ? { ...c, capacity: 100 } : c)) }),
      "GET /academics/classes": () => ({ items: [classOf("c1")], page: 1, limit: 10, total: 1, totalPages: 1 }),
      "GET /academics/classes/c1": () => ({ ...classOf("c1"), capacity: 100 }),
      "POST /academics/classes/c1/sections": REFUSED,
      ...handlers,
    });
    const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], {
      initialEntries: ["/school/classes/departments/d1?class=c1"],
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Add section A to Class 1" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByRole("textbox", { name: /Seats/ }), "40");
    await user.click(within(dialog).getByRole("button", { name: "Add section" }));
    return { calls, user };
  }

  it("says why, and offers to divide the class instead", async () => {
    await openAddSection();
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText(/Class 1 has 40 students who are not in a section/)).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Divide Class 1 into sections" })).toBeInTheDocument();
  });

  it("divides it: the window shows where the 40 students would go, and one request makes the sections", async () => {
    const { calls, user } = await openAddSection({
      "POST /academics/classes/c1/divide": () => ({
        class: classOf("c1"),
        sections: [
          { id: "n1", name: "A", capacity: 25, room: null, students: 20 },
          { id: "n2", name: "B", capacity: 25, room: null, students: 20 },
        ],
        moved: 40,
        classSeats: { from: 100, to: 100 },
      }),
    });
    await user.click(await screen.findByRole("button", { name: "Divide Class 1 into sections" }));
    const dialog = await screen.findByRole("dialog", { name: "Divide Class 1 into sections" });
    expect(within(dialog).getByText("A: 20 students · B: 20 students")).toBeInTheDocument();
    // No newcomer here: 20 students need 20 seats, rounded up to 20.
    expect(within(dialog).getByRole("textbox", { name: "Seats in each section" })).toHaveValue("20");
    expect(within(dialog).queryByText(/The new student goes/)).toBeNull();

    await user.click(within(dialog).getByRole("button", { name: "Make sections" }));
    await waitFor(() => expect(calls.some((c) => c.path === "/academics/classes/c1/divide")).toBe(true));
    expect(calls.find((c) => c.path === "/academics/classes/c1/divide")).toMatchObject({ method: "POST", body: { count: 2, capacity: 20 } });
    expect(await screen.findByText(/Class 1 is divided into A, B. 40 students shared out./)).toBeInTheDocument();
  });

  it("will not take seats too few for the students, and sends nothing", async () => {
    const { calls, user } = await openAddSection();
    await user.click(await screen.findByRole("button", { name: "Divide Class 1 into sections" }));
    const dialog = await screen.findByRole("dialog", { name: "Divide Class 1 into sections" });
    const each = within(dialog).getByRole("textbox", { name: "Seats in each section" });
    await user.clear(each);
    await user.type(each, "10");
    await user.click(within(dialog).getByRole("button", { name: "Make sections" }));
    expect(await within(dialog).findAllByText(/At least 20 seats each/)).not.toHaveLength(0);
    expect(calls.filter((c) => c.path.endsWith("/divide"))).toHaveLength(0);
  });
});

describe("a department's screen, a class made inactive stays in the list", () => {
  /** Class 1 can be made inactive and active again; the server's answers follow its status, as the real one does. */
  function withStatus(start: "active" | "inactive") {
    let status: "active" | "inactive" = start;
    const c1 = () => ({ ...classOf("c1"), status, inactive: status === "inactive" ? { at: "2026-11-10T10:00:00.000Z", by: { name: "Meena Rao", role: "school_admin" } } : null });
    const calls = fakeApi({
      "GET /academics/structure": () => STRUCTURE,
      "GET /academics/classes": (_body, query) => {
        const wanted = query.get("status") ?? "active";
        const items = [c1(), classOf("c5")].filter((c) => (wanted === "all" ? true : (c.status ?? "active") === wanted));
        return { items, page: 1, limit: 10, total: items.length, totalPages: 1 };
      },
      "GET /academics/classes/c1": () => c1(),
      "GET /academics/classes/c5": () => classOf("c5"),
      "POST /academics/classes/c1/deactivate": () => {
        status = "inactive";
        return c1();
      },
      "POST /academics/classes/c1/reactivate": () => {
        status = "active";
        return c1();
      },
    });
    const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], {
      initialEntries: ["/school/classes/departments/d1?class=c1"],
    });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    return { calls, router, user: userEvent.setup() };
  }
  const classList = () => screen.getAllByRole("list")[0];
  const listed = (name: string) => within(classList()).getByText(name).closest("li") as HTMLElement;

  it("the list asks for every class, active and inactive, and marks an inactive one", async () => {
    const { calls } = withStatus("inactive");
    expect(await screen.findByText("Inactive", { selector: "span.rounded-full" })).toBeInTheDocument();
    const asked = calls.find((c) => c.method === "GET" && c.path === "/academics/classes");
    expect(new URLSearchParams(asked?.query).get("status")).toBe("all");
    // Greyed: its name is muted and it still has its place in the list, next to the active class.
    expect(within(listed("Class 1")).getByText("Inactive")).toBeInTheDocument();
    expect(within(listed("Class 5")).queryByText("Inactive")).toBeNull();
  });

  it("Make inactive keeps the class where it was: still in the list, still open, now marked inactive, with Make active", async () => {
    const { user } = withStatus("active");
    await user.click(await screen.findByRole("button", { name: "Make Class 1 inactive" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Make inactive" }));

    // The class on the right says it is inactive and offers Make active; the list still has it, marked.
    expect(await screen.findByRole("button", { name: "Make Class 1 active" })).toBeInTheDocument();
    expect(within(listed("Class 1")).getByText("Inactive")).toBeInTheDocument();
    expect(screen.getByText(/made inactive by Meena Rao on/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Seats of Class 1" })).toBeNull();
    expect(screen.getByText(/It stays in the list/)).toBeInTheDocument();
  });

  it("Make active brings it back to a class that can be changed, still in its place", async () => {
    const { user, calls } = withStatus("inactive");
    await user.click(await screen.findByRole("button", { name: "Make Class 1 active" }));
    expect(await screen.findByRole("textbox", { name: "Seats of Class 1" })).toBeInTheDocument();
    expect(within(listed("Class 1")).queryByText("Inactive")).toBeNull();
    expect(calls.filter((c) => c.method === "POST").map((c) => c.path)).toEqual(["/academics/classes/c1/reactivate"]);
  });

  it("an inactive class can be picked from the list like any other, to be opened", async () => {
    const { user } = withStatus("inactive");
    await user.click(await within((await screen.findAllByRole("list"))[0]).findByText("Class 5"));
    expect(await screen.findByRole("textbox", { name: "Name of Class 5" })).toBeInTheDocument();
    await user.click(within(listed("Class 1")).getByRole("button"));
    expect(await screen.findByRole("button", { name: "Make Class 1 active" })).toBeInTheDocument();
  });

  it("the header says how many classes of the department are inactive", async () => {
    fakeApi({
      "GET /academics/structure": () => ({ ...STRUCTURE, inactiveClasses: [{ ...classOf("c1"), id: "c10", name: "Class 10", status: "inactive" }] }),
      "GET /academics/classes": () => ({ items: [classOf("c5")], page: 1, limit: 10, total: 1, totalPages: 1 }),
      "GET /academics/classes/c5": () => classOf("c5"),
    });
    const router = createMemoryRouter([{ path: "/school/classes/departments/:departmentId", element: <DepartmentManagePage /> }], { initialEntries: ["/school/classes/departments/d1"] });
    render(
      <Provider store={store}>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </Provider>
    );
    const title = await screen.findByRole("heading", { name: "Primary", level: 1 });
    expect(title.closest("header")).toHaveTextContent("1 inactive");
  });

  it("a Status box shows all classes, only the active ones or only the inactive ones, and Clear brings back all", async () => {
    const { user, calls } = withStatus("inactive");
    await screen.findAllByRole("list");
    await user.click(screen.getByRole("button", { name: /Show classes/ }));
    await user.click(await screen.findByRole("option", { name: "Inactive only" }));
    await waitFor(() => expect(calls.some((c) => c.method === "GET" && c.path === "/academics/classes" && new URLSearchParams(c.query).get("status") === "inactive")).toBe(true));
    expect(within(classList()).queryByText("Class 5")).toBeNull();
    expect(within(classList()).getByText("Class 1")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear" }));
    await waitFor(() => expect(within(classList()).getByText("Class 5")).toBeInTheDocument());
  });
});

describe("the bin of a section: students are moved, never lost", () => {
  /** How many students sit in each section, as the school's seat counts say. */
  const loads = (counts: Record<string, number>) => () => ({
    academicYear: { id: "y1", name: "2026-2027" },
    sections: Object.entries(counts).map(([sectionId, enrolled]) => ({ sectionId, classId: "c5", capacity: 40, enrolled, seatsLeft: 0, nextRollNumber: 1 })),
    classes: [],
    totals: { students: 0, seats: 0, seatsLeft: 0, fullSections: 0, newAdmissions: 0, inactive: 0 },
  });
  const removals = (calls: { method: string; path: string; query: string }[]) => calls.filter((c) => c.method === "DELETE").map((c) => c.path + c.query);

  async function openBin(structure: typeof STRUCTURE, counts: Record<string, number>) {
    const page = department("/school/classes/departments/d1?class=c5", undefined, structure, {
      "GET /students/capacity": loads(counts),
      "GET /academics/classes/c5": () => structure.classes.find((c) => c.id === "c5"),
      "DELETE /academics/sections/c5-B": () => ({ moved: counts["c5-B"] ?? 0 }),
    });
    await page.user.click(await screen.findByRole("button", { name: "Delete Class 5 - B" }));
    return page;
  }

  it("with one other section says all students go there, and does both in one request", async () => {
    const { calls, user } = await openBin(STRUCTURE, { "c5-A": 30, "c5-B": 12 });
    const dialog = await screen.findByRole("dialog", { name: "Class 5 - B has 12 students" });
    expect(await within(dialog).findByText("All 12 students will move to Class 5 - A.")).toBeInTheDocument();
    // A has 40 seats for 42 students.
    expect(within(dialog).getByText("Class 5 - A will then have 42 seats.")).toBeInTheDocument();
    expect(removals(calls)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: "Move students and delete" }));
    await waitFor(() => expect(removals(calls)).toEqual(["/academics/sections/c5-B?moveTo=c5-A"]));
    expect(await screen.findByText("12 students moved to Class 5 - A. Class 5 - B deleted")).toBeInTheDocument();
  });

  it("with more than one other section asks which, and sends nothing until one is chosen", async () => {
    const three = { ...STRUCTURE, classes: STRUCTURE.classes.map((c) => (c.id === "c5" ? { ...c, sections: [...c.sections, { id: "c5-C", classId: "c5", name: "C", capacity: 40, room: "5C" }] } : c)) };
    const { calls, user } = await openBin(three, { "c5-A": 30, "c5-B": 5, "c5-C": 10 });
    const dialog = await screen.findByRole("dialog", { name: "Class 5 - B has 5 students" });
    await user.click(await within(dialog).findByRole("button", { name: "Move students and delete" }));
    expect(await within(dialog).findByText("Choose the section they move to.")).toBeInTheDocument();
    expect(removals(calls)).toEqual([]);
    await user.click(within(dialog).getByRole("button", { name: /Choose a section/ }));
    await user.click(await screen.findByRole("option", { name: "Section C (10 students of 40 seats)" }));
    await user.click(within(dialog).getByRole("button", { name: "Move students and delete" }));
    await waitFor(() => expect(removals(calls)).toEqual(["/academics/sections/c5-B?moveTo=c5-C"]));
  });

  it("an empty section is only asked about", async () => {
    const { calls, user } = await openBin(STRUCTURE, { "c5-A": 30 });
    const dialog = await screen.findByRole("dialog", { name: "Delete Class 5 - B?" });
    await user.click(await within(dialog).findByRole("button", { name: "Delete section" }));
    await waitFor(() => expect(removals(calls)).toEqual(["/academics/sections/c5-B"]));
  });
});

describe("fewer seats than students: the school chooses who moves", () => {
  const KIDS = [1, 2, 3, 4, 5].map((n) => ({ id: `s${n}`, name: `Kid ${n}`, rollNumber: n, admissionNumber: `A-00${n}` }));
  const refused = (message: string) =>
    new Response(JSON.stringify({ success: false, message, code: "SECTION_SEATS_BELOW_STUDENTS", details: [{ path: "capacity", message: "At least 5 seats" }] }), { status: 400, headers: { "Content-Type": "application/json" } });
  const WARNING = "Class 5 - A has 5 students, so its seats cannot be 3. It needs at least 5.";

  async function lower() {
    const page = department("/school/classes/departments/d1?class=c5", undefined, STRUCTURE, {
      "PATCH /academics/sections/c5-A": (body) => ((body as { move?: unknown }).move ? { ...STRUCTURE.classes.find((c) => c.id === "c5")!.sections[0], capacity: 3 } : refused(WARNING)),
      "GET /academics/sections/c5-A/students": () => KIDS,
      "GET /students/capacity": () => ({ academicYear: null, sections: [{ sectionId: "c5-B", classId: "c5", capacity: 2, enrolled: 2, seatsLeft: 0, nextRollNumber: 3 }], classes: [], totals: {} }),
    });
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 5 - A" });
    await page.user.clear(seats);
    await page.user.type(seats, "3");
    await page.user.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Class 5 - A has 5 students" });
    return { ...page, dialog };
  }
  const patches = (calls: { method: string; body: unknown }[]) => calls.filter((c) => c.method === "PATCH").map((c) => c.body);

  it("warns how many are too many, ticks the last roll numbers, and moves them with the new seats in one request", async () => {
    const { calls, user, dialog } = await lower();
    expect(within(dialog).getByText("3 seats are not enough: move at least 2 students to another section.")).toBeInTheDocument();
    expect(within(dialog).getByText("Class 5 - B")).toBeInTheDocument();
    const boxes = within(within(dialog).getByRole("list", { name: "Students of Class 5 - A" })).getAllByRole("checkbox");
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, false, false, true, true]);
    expect(await within(dialog).findByText("Class 5 - B will then have 4 seats.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Move 2 students and save" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)[1]).toEqual({ capacity: 3, move: { to: "c5-B", studentIds: ["s4", "s5"] } });
    expect(await screen.findByText("2 students moved to Class 5 - B. Class 5 - A now has 3 seats")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("the school chooses which students; too few are not accepted, and Cancel changes nothing", async () => {
    const { calls, user, dialog } = await lower();
    await user.click(within(dialog).getByRole("checkbox", { name: /Kid 5/ }));
    await user.click(within(dialog).getByRole("button", { name: "Move 1 student and save" }));
    expect(within(dialog).getByText("Choose at least 2 students to move.")).toBeInTheDocument();
    await user.click(within(dialog).getByRole("checkbox", { name: /Kid 1/ }));
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(patches(calls)).toHaveLength(1);
    // The card keeps the warning: nothing was saved.
    expect(await screen.findByText(WARNING)).toBeInTheDocument();
  });

  it("says \"1 seat is\", and leaves the roll column out when nobody has a roll number", async () => {
    const { user } = department("/school/classes/departments/d1?class=c5", undefined, STRUCTURE, {
      "PATCH /academics/sections/c5-A": () => refused("Class 5 - A has 5 students, so its seats cannot be 1. It needs at least 5."),
      "GET /academics/sections/c5-A/students": () => KIDS.map((kid) => ({ ...kid, rollNumber: null })),
    });
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 5 - A" });
    await user.clear(seats);
    await user.type(seats, "1");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    const dialog = await screen.findByRole("dialog", { name: "Class 5 - A has 5 students" });
    expect(within(dialog).getByText("1 seat is not enough: move at least 4 students to another section.")).toBeInTheDocument();
    const rows = within(within(dialog).getByRole("list", { name: "Students of Class 5 - A" })).getAllByRole("listitem");
    expect(rows[0]).toHaveTextContent(/^Kid 1A-001$/);
  });

  it("a class with only one section is just told: no window to move anyone", async () => {
    const only = "Class 6 has 5 students, so its seats cannot be 3. It needs at least 5.";
    const { user } = department("/school/classes/departments/d2?class=c6", undefined, STRUCTURE, { "PATCH /academics/sections/c6-A": () => refused(only) });
    const seats = await screen.findByRole("textbox", { name: "Seats of Class 6 - A" });
    await user.clear(seats);
    await user.type(seats, "3");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText(only)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
