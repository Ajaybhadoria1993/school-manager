import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { STRUCTURE } from "../../../test/fixtures";
import type { AcademicStructure, Exam, ExamDetail, ExamRooms, ExamRoster } from "../../../types";
import ExamsPage from "../Exams";

/**
 * Exam > Students and Exam > Rooms (2026-11-27, the user: "ek tab jismein sab bacche hon, filter laga ho, naam, father name, roll number; admission
 * ke time roll number nahi diya to yahan de sakein; ek tab Room number: kitne se kitne bacche kis room mein"). "Today" is Friday 6 Nov 2026.
 */

const C1 = { id: "c1", name: "Class 1", order: 1 };
const C2 = { id: "c2", name: "Class 2", order: 2 };
const EXAM: Exam = {
  id: "e3",
  name: "Unit Test 2",
  type: "unit_test",
  typeLabel: "Unit test",
  full: false,
  startDate: "2026-11-05",
  endDate: "2026-11-09",
  schoolHours: null,
  scope: "classes",
  audience: { label: "Class 1 and Class 2", departments: [], classes: [C1, C2] },
  note: null,
  status: "running",
  paperCount: 0,
  classCount: 0,
};
const DETAIL: ExamDetail = { ...EXAM, audience: EXAM.audience!, papers: [] };

const child = (id: string, name: string, admissionNumber: string, over: Partial<ExamRoster["items"][number]> = {}): ExamRoster["items"][number] => ({
  id,
  name,
  admissionNumber,
  fatherName: null,
  classId: "c1",
  className: "Class 1",
  sectionId: null,
  sectionName: null,
  rollNumber: null,
  room: null,
  ...over,
});
const IN_C2 = { classId: "c2", className: "Class 2" };
/** Every child of the exam, as the server lists them (class, section, roll number, name). */
const ROSTER: ExamRoster = {
  classId: null,
  className: null,
  sectionId: null,
  sections: [],
  classes: [
    { id: "c1", name: "Class 1", sections: [] },
    {
      id: "c2",
      name: "Class 2",
      sections: [
        { id: "c2-A", name: "A" },
        { id: "c2-B", name: "B" },
      ],
    },
  ],
  items: [
    child("asha", "Asha Verma", "ADM-1", { fatherName: "Ravi Verma", rollNumber: 1, room: "Room 101" }),
    child("mira", "Mira Shah", "ADM-3", { fatherName: "Anil Shah" }),
    child("kabir", "Kabir Rao", "ADM-2"),
    child("dev", "Dev Patel", "ADM-4", { ...IN_C2, fatherName: "Raj Patel", sectionId: "c2-A", sectionName: "A", rollNumber: 4 }),
    child("isha", "Isha Sen", "ADM-5", { ...IN_C2, sectionId: "c2-B", sectionName: "B" }),
  ],
  counts: { students: 5, withoutRoll: 3, withoutRoom: 1 },
};
const ROOMS: ExamRooms = {
  items: [{ id: "r1", examId: "e3", room: "Room 101", classId: "c1", className: "Class 1", sectionId: null, sectionName: null, place: "Class 1", fromRoll: 1, toRoll: 30, students: 1 }],
  left: [
    { classId: "c1", className: "Class 1", sectionId: null, sectionName: null, place: "Class 1", withoutRoom: 0, withoutRoll: 2 },
    { classId: "c2", className: "Class 2", sectionId: "c2-A", sectionName: "A", place: "Class 2A", withoutRoom: 1, withoutRoll: 0 },
  ],
};
const SCHOOL: AcademicStructure = {
  ...STRUCTURE,
  classes: [
    { id: "c1", name: "Class 1", order: 1, departmentId: null, capacity: null, sections: [] },
    {
      id: "c2",
      name: "Class 2",
      order: 2,
      departmentId: null,
      capacity: null,
      sections: [
        { id: "c2-A", classId: "c2", name: "A", capacity: 30, room: null },
        { id: "c2-B", classId: "c2", name: "B", capacity: 30, room: null },
      ],
    },
  ],
};

const refused = (message: string, status: number, extra: object = {}) => () => new Response(JSON.stringify({ success: false, message, ...extra }), { status, headers: { "Content-Type": "application/json" } });

function openPage(tab: "students" | "rooms", extra: Record<string, Handler> = {}) {
  store.dispatch(sessionStarted({ user: { id: "u1", name: "Anuj", email: "a@school.example", username: null, role: "school_admin", tenantId: "t1", emailVerifiedAt: null }, tenant: null }));
  const calls = fakeApi({
    "GET /exams": () => ({ items: [EXAM] }),
    "GET /exams/e3": () => DETAIL,
    "GET /exams/e3/students": () => ROSTER,
    "PUT /exams/e3/roll-numbers": (body) => ({ updated: (body as { rows: unknown[] }).rows.length }),
    "GET /exams/e3/rooms": () => ROOMS,
    "POST /exams/e3/rooms": (body) => ({ ...ROOMS.items[0], id: "r2", ...(body as object), students: 0 }),
    "PATCH /exams/e3/rooms/r1": (body) => ({ ...ROOMS.items[0], ...(body as object) }),
    "DELETE /exams/e3/rooms/r1": () => ({ id: "r1" }),
    "GET /academics/structure": () => SCHOOL,
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/exams", element: <ExamsPage /> }], { initialEntries: [`/school/exams?tab=${tab}`] });
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, router, user: userEvent.setup() };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-06T06:00:00.000Z"));
});

afterEach(() => {
  cleanup();
  store.dispatch(signedOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const rowOf = (table: HTMLElement, name: string) => within(table).getByRole("row", { name: new RegExp(name) });
const rollBox = (name: string) => screen.getByLabelText(`Roll number of ${name}`);

const namesIn = (table: HTMLElement) => within(table).getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[1].textContent);
// The class is a dropdown that can be searched (2026-12-04: "filter ek line mein"; it was a chip per class).
const classBox = () => screen.getByRole("combobox", { name: "Class" });
async function chooseClass(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(classBox());
  await user.click(await screen.findByRole("option", { name: label }));
}
const reads = (calls: Call[]) => calls.filter((c) => c.path === "/exams/e3/students");

describe("Exam > Students", () => {
  it("opens on All: how many children write the exam, every child of every class with their class, and the count of each class in the dropdown, the filters on one line", async () => {
    const { calls, user } = openPage("students");
    expect(screen.getByRole("tab", { name: "Students" })).toHaveAttribute("aria-selected", "true");
    const table = await screen.findByRole("table", { name: "Children of the exam" });
    expect(screen.getByText("5 children")).toBeInTheDocument();
    expect(screen.getByText(/3 without a roll number · 1 without a room/)).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Class" })).not.toBeInTheDocument();
    expect(classBox()).toHaveValue("All classes · 5");
    const filters = classBox().closest("[data-filters]");
    expect(filters).not.toBeNull();
    expect(filters).toContainElement(document.getElementById("timetable-exam"));
    expect(filters).toContainElement(screen.getByLabelText("Search"));
    await user.click(classBox());
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual(["All classes · 5", "Class 1 · 3", "Class 2 · 2"]);
    await user.keyboard("{Escape}");
    const asha = rowOf(table, "Asha Verma");
    expect(within(asha).getByLabelText("Roll number of Asha Verma")).toHaveValue(1);
    expect(asha).toHaveTextContent("ADM-1");
    expect(asha).toHaveTextContent("Ravi Verma");
    expect(asha).toHaveTextContent("Class 1");
    expect(asha).toHaveTextContent("Room 101");
    // A class with two sections says which one; a class with none is only its name.
    expect(rowOf(table, "Dev Patel")).toHaveTextContent("Class 2A");
    expect(reads(calls)).toHaveLength(1);
    expect(reads(calls)[0].query).toBe("");

    await user.type(screen.getByLabelText("Search"), "kabir");
    expect(namesIn(table)).toEqual(["Kabir RaoADM-2"]);
  });

  it("a class chosen shows that class only, a class with sections can be narrowed to one, and nothing is read again", async () => {
    const { calls, router, user } = openPage("students");
    await screen.findByRole("table", { name: "Children of the exam" });
    await chooseClass(user, "Class 2 · 2");
    const table = screen.getByRole("table", { name: "Children of Class 2" });
    expect(namesIn(table)).toEqual(["Dev PatelADM-4", "Isha SenADM-5"]);
    expect(screen.getByText("2 children")).toBeInTheDocument();
    expect(router.state.location.search).toContain("class=c2");
    await user.click(document.getElementById("students-section")!);
    await user.click(await screen.findByRole("option", { name: "B" }));
    expect(namesIn(table)).toEqual(["Isha SenADM-5"]);
    await chooseClass(user, "All classes · 5");
    expect(screen.getByRole("table", { name: "Children of the exam" })).toBeInTheDocument();
    expect(router.state.location.search).not.toContain("class=");
    expect(reads(calls)).toHaveLength(1);
  });

  it("Number the rest gives the children shown the next numbers of their own class or section, A to Z; Save sends only what changed", async () => {
    const { calls, user } = openPage("students");
    await screen.findByRole("table", { name: "Children of the exam" });
    expect(screen.getByRole("button", { name: "Save roll numbers" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Number the rest" }));
    expect(rollBox("Kabir Rao")).toHaveValue(2);
    expect(rollBox("Mira Shah")).toHaveValue(3);
    // Class 2 - B has nobody numbered yet: its first child is 1.
    expect(rollBox("Isha Sen")).toHaveValue(1);
    await user.click(screen.getByRole("button", { name: "Save roll numbers" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({
      method: "PUT",
      path: "/exams/e3/roll-numbers",
      body: {
        rows: [
          { studentId: "mira", rollNumber: 3 },
          { studentId: "kabir", rollNumber: 2 },
          { studentId: "isha", rollNumber: 1 },
        ],
      },
    });
    expect(await screen.findByText("3 roll numbers saved.")).toBeInTheDocument();
  });

  it("with a class chosen only its children are numbered; what was typed stays while the filter changes", async () => {
    const { user } = openPage("students");
    await screen.findByRole("table", { name: "Children of the exam" });
    await user.type(rollBox("Isha Sen"), "7");
    await chooseClass(user, "Class 1 · 3");
    await user.click(screen.getByRole("button", { name: "Number the rest" }));
    await chooseClass(user, "All classes · 5");
    expect(rollBox("Kabir Rao")).toHaveValue(2);
    expect(rollBox("Isha Sen")).toHaveValue(7);
  });

  it("a number given twice in a class is said under its box and nothing is sent; what the server refuses is said above the table", async () => {
    const { calls, user } = openPage("students", {
      "PUT /exams/e3/roll-numbers": refused("Roll number 5 of Class 1 is Dev Patel's", 409, { code: "ROLL_NUMBER_TAKEN" }),
    });
    await screen.findByRole("table", { name: "Children of the exam" });
    await user.type(rollBox("Kabir Rao"), "1");
    await user.click(screen.getByRole("button", { name: "Save roll numbers" }));
    expect(await screen.findByText("Roll number 1 is given twice")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.clear(rollBox("Kabir Rao"));
    await user.type(rollBox("Kabir Rao"), "5");
    await user.click(screen.getByRole("button", { name: "Save roll numbers" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Roll number 5 of Class 1 is Dev Patel's");
  });

  it("text the number box cannot read (like 1e) does not clear a saved roll number: Save refuses it and says so under the box", async () => {
    const { calls, user } = openPage("students");
    await screen.findByRole("table", { name: "Children of the exam" });
    const box = rollBox("Asha Verma");
    // A number box holding "1e" reports an empty value and says so in validity.badInput; jsdom does not do that on its own.
    Object.defineProperty(box, "validity", { value: { badInput: true }, configurable: true });
    fireEvent.change(box, { target: { value: "" } });
    await user.click(screen.getByRole("button", { name: "Save roll numbers" }));
    expect(await screen.findByText(/must be a whole number/)).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
  });

  it("the same number in two classes is fine; a wrong box that is filtered away is named above the table", async () => {
    const { calls, user } = openPage("students");
    await screen.findByRole("table", { name: "Children of the exam" });
    await user.type(rollBox("Isha Sen"), "1");
    await user.type(rollBox("Kabir Rao"), "1");
    await chooseClass(user, "Class 2 · 2");
    await user.click(screen.getByRole("button", { name: "Save roll numbers" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Kabir Rao, Class 1: Roll number 1 is given twice");
    expect(writes(calls)).toHaveLength(0);
  });

  it("shows 50 children a page", async () => {
    const many: ExamRoster = {
      ...ROSTER,
      items: Array.from({ length: 60 }, (_, i) => child(`s${i}`, `Child ${String(i + 1).padStart(2, "0")}`, `ADM-${i + 1}`, { rollNumber: i + 1 })),
      counts: { students: 60, withoutRoll: 0, withoutRoom: 60 },
    };
    const { user } = openPage("students", { "GET /exams/e3/students": () => many });
    const table = await screen.findByRole("table", { name: "Children of the exam" });
    expect(namesIn(table)).toHaveLength(50);
    expect(screen.getByText("Showing 1 to 50 of 60 students")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next page" }));
    expect(namesIn(table)).toHaveLength(10);
  });
});

describe("Exam > Rooms", () => {
  it("each room with its class, roll numbers and how many children; the ones not in a room yet are said on top", async () => {
    const { calls, user } = openPage("rooms");
    const table = await screen.findByRole("table", { name: "Rooms" });
    const room = rowOf(table, "Room 101");
    expect(room).toHaveTextContent("Class 1");
    expect(room).toHaveTextContent("1 to 30");
    const left = screen.getByRole("region", { name: "Not in a room yet" });
    // One line (2026-12-04): how many classes and children; the classes by name only when asked.
    expect(left).toHaveTextContent("Not in a room yet:2 classes · 1 child · 2 without a roll number");
    expect(left).not.toHaveTextContent("Class 2A");
    const show = within(left).getByRole("button", { name: /Show/ });
    expect(show).toHaveAttribute("aria-expanded", "false");
    await user.click(show);
    expect(left).toHaveTextContent("Class 1 · 2 without a roll number");
    expect(left).toHaveTextContent("Class 2A · 1 child");
    await user.click(within(left).getByRole("button", { name: /Hide/ }));
    expect(left).not.toHaveTextContent("Class 2A");
    // The exam, how many rooms there are and Add room are on one line.
    const filters = screen.getByRole("button", { name: "Add room" }).closest("[data-filters]");
    expect(filters).not.toBeNull();
    expect(filters).toContainElement(document.getElementById("timetable-exam"));
    expect(filters).toHaveTextContent("1 room");
    // The school's sections are read only when a row is written.
    expect(calls.map((c) => c.path)).not.toContain("/academics/structure");
  });

  it("Add room writes a row: the room, the class (and its section), from and to after the class's last run; Save sends it", async () => {
    const { calls, user } = openPage("rooms");
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(screen.getByRole("button", { name: "Add room" }));
    const editing = within(table).getAllByRole("row")[1];
    expect(within(editing).getByLabelText("From roll")).toHaveValue(31);
    expect(within(editing).getByLabelText("To roll")).toHaveValue(60);
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    expect(await within(table).findByText("Enter the room")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    await user.type(within(editing).getByLabelText("Room"), "Room 102");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/exams/e3/rooms", body: { room: "Room 102", classId: "c1", sectionId: null, fromRoll: 31, toRoll: 60 } });
    expect(await screen.findByText("Room 102 is saved.")).toBeInTheDocument();
  });

  it("a run is refused before anything is sent when its children are in a room already: it says which room and how many (2026-12-09)", async () => {
    const { calls, user } = openPage("rooms");
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(screen.getByRole("button", { name: "Add room" }));
    const editing = within(table).getAllByRole("row")[1];
    await user.type(within(editing).getByLabelText("Room"), "Room 102");
    await user.clear(within(editing).getByLabelText("From roll"));
    await user.type(within(editing).getByLabelText("From roll"), "1");
    await user.clear(within(editing).getByLabelText("To roll"));
    await user.type(within(editing).getByLabelText("To roll"), "15");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    expect(await within(table).findByText("Class 1 roll 1 to 30 (1 child) is in Room 101 already")).toBeInTheDocument();
    // The same room again is refused in the same way.
    await user.clear(within(editing).getByLabelText("Room"));
    await user.type(within(editing).getByLabelText("Room"), "Room 101");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    expect(await within(table).findByText("Class 1 roll 1 to 30 (1 child) is in Room 101 already")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);
    // Changing the run to the next free numbers lets it through.
    await user.clear(within(editing).getByLabelText("From roll"));
    await user.type(within(editing).getByLabelText("From roll"), "31");
    await user.clear(within(editing).getByLabelText("To roll"));
    await user.type(within(editing).getByLabelText("To roll"), "60");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
  });

  it("the room is written on every run, a second run of the same room too (it was left blank and looked like a room with no number)", async () => {
    openPage("rooms", { "GET /exams/e3/rooms": () => ({ ...ROOMS, items: [...ROOMS.items, { ...ROOMS.items[0], id: "r2", fromRoll: 31, toRoll: 60, students: 0 }] }) });
    const table = await screen.findByRole("table", { name: "Rooms" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    for (const row of rows) expect(within(row).getAllByRole("cell")[0]).toHaveTextContent("Room 101");
    // The teachers have no button of their own: the row's pencil changes them.
    expect(within(table).queryByRole("button", { name: /teacher|duty/i })).not.toBeInTheDocument();
    expect(within(rows[0]).getAllByRole("cell")[4]).toHaveTextContent("–");
    expect(within(rows[1]).getAllByRole("cell")[4]).toHaveTextContent("–");
    expect(within(rows[0]).getAllByRole("button")).toHaveLength(2);
  });

  it("a class with sections asks for its section; the server's refusal (an overlap) is said in the row, which stays open", async () => {
    const { calls, user } = openPage("rooms", { "POST /exams/e3/rooms": refused("Class 2 - A roll 1 to 30 is in Room 101 already", 409, { code: "ROOM_OVERLAP" }) });
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(screen.getByRole("button", { name: "Add room" }));
    const editing = within(table).getAllByRole("row")[1];
    await user.type(within(editing).getByLabelText("Room"), "Room 101");
    await user.click(document.getElementById("room-class-new")!);
    await user.click(await screen.findByRole("option", { name: "Class 2" }));
    expect(document.getElementById("room-section-new")).not.toBeNull();
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    expect(await within(table).findByText("Class 2 - A roll 1 to 30 is in Room 101 already")).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ body: { classId: "c2", sectionId: "c2-A" } });
    expect(within(table).getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("a run is changed from its pencil and taken away from its bin", async () => {
    const { calls, user } = openPage("rooms");
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(within(rowOf(table, "Room 101")).getByRole("button", { name: "Change Room 101, Class 1" }));
    const editing = within(table).getAllByRole("row")[1];
    expect(within(editing).getByLabelText("Room")).toHaveValue("Room 101");
    await user.clear(within(editing).getByLabelText("To roll"));
    await user.type(within(editing).getByLabelText("To roll"), "25");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e3/rooms/r1", body: { room: "Room 101", classId: "c1", sectionId: null, fromRoll: 1, toRoll: 25 } });

    await user.click(await within(table).findByRole("button", { name: "Take Room 101, Class 1 away" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Take Room 101 away?" })).getByRole("button", { name: "Take away" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(writes(calls)[1]).toMatchObject({ method: "DELETE", path: "/exams/e3/rooms/r1" });
  });

  it("while a run is written its Children cell counts the children whose roll numbers it holds (2026-11-27: it was blank until saved)", async () => {
    const { user } = openPage("rooms", {
      "GET /exams/e3/rooms": () => ({
        ...ROOMS,
        rolls: [
          { classId: "c1", sectionId: null, numbers: [1, 2, 3, 35, 40] },
          { classId: "c2", sectionId: "c2-A", numbers: [4] },
        ],
      }),
    });
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(screen.getByRole("button", { name: "Add room" }));
    const editing = within(table).getAllByRole("row")[1];
    // 31 to 60 of Class 1: roll 35 and 40.
    expect(within(editing).getByLabelText("Children in this run")).toHaveTextContent("2");
    await user.clear(within(editing).getByLabelText("From roll"));
    await user.type(within(editing).getByLabelText("From roll"), "1");
    expect(within(editing).getByLabelText("Children in this run")).toHaveTextContent("5");
    await user.click(document.getElementById("room-class-new")!);
    await user.click(await screen.findByRole("option", { name: "Class 2" }));
    // Class 2 - A, 1 to 30: roll 4.
    expect(within(editing).getByLabelText("Children in this run")).toHaveTextContent("1");
  });
});

describe("Exam > Rooms: who is on duty", () => {
  const TWO_ROOMS: ExamRooms = {
    ...ROOMS,
    items: [...ROOMS.items, { id: "r2", examId: "e3", room: "Room 102", classId: "c2", className: "Class 2", sectionId: "c2-A", sectionName: "A", place: "Class 2A", fromRoll: 1, toRoll: 30, students: 1 }],
    duties: [{ room: "Room 102", teachers: [{ id: "t3", name: "Kiran Rao" }] }],
  };
  const TEACHERS = {
    items: [
      { id: "t2", name: "Dev Patel" },
      { id: "t3", name: "Kiran Rao" },
      { id: "t1", name: "Meena Singh" },
    ],
  };

  const patched = { "PATCH /exams/e3/rooms/r2": (body: unknown) => ({ ...TWO_ROOMS.items[1], ...(body as object) }) };

  it("each room says its teachers, to read only: the one pencil of a row changes the room, class, roll numbers and teachers together (2026-12-09)", async () => {
    const { calls, user } = openPage("rooms", {
      "GET /exams/e3/rooms": () => TWO_ROOMS,
      "GET /exams/e3/teachers": () => TEACHERS,
      ...patched,
      "PUT /exams/e3/duties": (body) => ({ room: "Room 101", teachers: (body as { teacherIds: string[] }).teacherIds.map((id) => TEACHERS.items.find((t) => t.id === id)) }),
    });
    const table = await screen.findByRole("table", { name: "Rooms" });
    expect(within(table).getByRole("columnheader", { name: "On duty" })).toBeInTheDocument();
    expect(rowOf(table, "Room 102")).toHaveTextContent("Kiran Rao");
    // No pencil of its own for the teachers, and they are read only when a row is opened.
    expect(within(table).queryByRole("button", { name: /Add teacher|Change duty/ })).not.toBeInTheDocument();
    expect(calls.map((c) => c.path)).not.toContain("/exams/e3/teachers");

    await user.click(within(rowOf(table, "Room 101")).getByRole("button", { name: "Change Room 101, Class 1" }));
    const editing = within(table).getAllByRole("row")[1];
    expect(within(editing).getByLabelText("Room")).toHaveValue("Room 101");
    await user.click(document.getElementById("duty-r1")!);
    expect(await screen.findByRole("option", { name: "Kiran Rao · Room 102" })).toHaveAttribute("aria-disabled", "true");
    await user.click(screen.getByRole("option", { name: "Meena Singh" }));
    await user.click(screen.getByRole("option", { name: "Dev Patel" }));
    await user.keyboard("{Escape}");
    expect(writes(calls)).toHaveLength(0);
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e3/rooms/r1", body: { room: "Room 101", classId: "c1", fromRoll: 1, toRoll: 30 } });
    expect(writes(calls)[1]).toMatchObject({ method: "PUT", path: "/exams/e3/duties", body: { room: "Room 101", teacherIds: ["t2", "t1"] } });
    expect(await screen.findByText("Room 101 is saved.")).toBeInTheDocument();
  });

  it("every run of a room shows the room's teachers, not the first row only", async () => {
    openPage("rooms", { "GET /exams/e3/rooms": () => ({ ...TWO_ROOMS, items: [...TWO_ROOMS.items, { ...TWO_ROOMS.items[1], id: "r3", fromRoll: 31, toRoll: 60, students: 0 }] }) });
    const table = await screen.findByRole("table", { name: "Rooms" });
    const runs = within(table).getAllByRole("row").filter((r) => /Room 102/.test(r.textContent ?? ""));
    expect(runs).toHaveLength(2);
    for (const run of runs) expect(within(run).getAllByRole("cell")[4]).toHaveTextContent("Kiran Rao");
  });

  it("the teachers are sent only when they were touched; none left picked takes them off", async () => {
    const { calls, user } = openPage("rooms", {
      "GET /exams/e3/rooms": () => TWO_ROOMS,
      "GET /exams/e3/teachers": () => TEACHERS,
      ...patched,
      "PUT /exams/e3/duties": () => ({ room: "Room 102", teachers: [] }),
    });
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(within(rowOf(table, "Room 102")).getByRole("button", { name: "Change Room 102, Class 2A" }));
    let editing = within(table).getAllByRole("row")[2];
    // Kiran Rao, the room's teacher, is already in the box; a change that leaves them alone sends the run only.
    expect(editing).toHaveTextContent("Kiran Rao");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/exams/e3/rooms/r2" });
    expect(await screen.findByText("Room 102 is saved.")).toBeInTheDocument();

    await user.click(within(rowOf(table, "Room 102")).getByRole("button", { name: "Change Room 102, Class 2A" }));
    editing = within(table).getAllByRole("row")[2];
    await user.click(document.getElementById("duty-r2")!);
    await user.click(await screen.findByRole("option", { name: "Kiran Rao" }));
    await user.keyboard("{Escape}");
    await user.click(within(editing).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(3));
    expect(writes(calls)[2]).toMatchObject({ method: "PUT", path: "/exams/e3/duties", body: { room: "Room 102", teacherIds: [] } });
  });

  it("a refusal of the teachers is said after the room is saved: the room stays saved", async () => {
    const { calls, user } = openPage("rooms", {
      "GET /exams/e3/rooms": () => TWO_ROOMS,
      "GET /exams/e3/teachers": () => TEACHERS,
      ...patched,
      "PUT /exams/e3/duties": refused("Meena Singh is on duty in Room 102 already", 409, { code: "DUTY_TAKEN" }),
    });
    const table = await screen.findByRole("table", { name: "Rooms" });
    await user.click(within(rowOf(table, "Room 101")).getByRole("button", { name: "Change Room 101, Class 1" }));
    await user.click(document.getElementById("duty-r1")!);
    await user.click(await screen.findByRole("option", { name: "Meena Singh" }));
    await user.keyboard("{Escape}");
    await user.click(within(within(table).getAllByRole("row")[1]).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(2));
    expect(await screen.findByText("Room 101 is saved, but its teachers are not: Meena Singh is on duty in Room 102 already")).toBeInTheDocument();
  });
});
