import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import store from "../../../redux/store";
import { allApiSlices } from "../../../redux/api/apiRoot";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import { ToastProvider } from "../../../components/ui/toast-context";
import { DEFAULT_FIELD_RULES, type FieldRules } from "../../../constants/studentFields";
import type { AcademicStructure, AuthUser, ImportSheet, StudentSettings } from "../../../types";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { CAPACITY, SETTINGS, STRUCTURE } from "../../../test/fixtures";
import StudentImportPage from "../StudentImport";

/** Bulk upload and what the school made mandatory (Manage fields), and the streams the file names that the school lacks (2026-11-30). */

const optional = Object.fromEntries(Object.keys(DEFAULT_FIELD_RULES).map((key) => [key, "optional"])) as FieldRules;
const settings = (fields: Partial<FieldRules>): StudentSettings => ({ ...SETTINGS, fields: { ...optional, ...fields } });

const HEADERS = ["Student Name", "Class", "Gender", "DOB", "Father Name", "Mobile No", "Address", "City", "State", "PIN", "Previous School"];
const HOME = ["12 MG Road", "Bhopal", "MP", "462001", "Little Flower School"];
const sheet = (...rows: string[][]): ImportSheet => ({ fileName: "list.csv", sheetName: "", headerRow: 1, headers: HEADERS, rows: rows.map((cells, i) => ({ row: i + 2, cells })) });
const TWO = sheet(
  ["Asha Verma", "Class 1", "F", "14-05-2019", "Ravi Verma", "9876543210", ...HOME],
  ["Sara Khan", "Class 1", "F", "03-03-2019", "Imran Khan", "9866677788", ...HOME]
);

const api = (file: ImportSheet, extra: Record<string, Handler> = {}) =>
  fakeApi({
    "GET /academics/structure": () => STRUCTURE,
    "GET /students/capacity": () => CAPACITY,
    "GET /students/settings": () => settings({}),
    "POST /students/import/read": () => file,
    "POST /students/import/match": () => ({ matches: [] }),
    ...extra,
  });

async function openPage(role: AuthUser["role"] = "school_admin") {
  store.dispatch(sessionStarted({ user: { id: "u1", name: "Admin", role, permissions: ["students.view", "students.add"] } as unknown as AuthUser, tenant: null }));
  const router = createMemoryRouter(
    [
      { path: "/school/students/import", element: <StudentImportPage /> },
      { path: "/school/students/fields", element: <p>The Manage fields page</p> },
    ],
    { initialEntries: ["/school/students/import"] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  await screen.findByText("Drag and drop your students file here");
  return { router, user: userEvent.setup() };
}

async function openFile(role: AuthUser["role"] = "school_admin") {
  const { router, user } = await openPage(role);
  await user.upload(document.getElementById("students-file") as HTMLInputElement, new File(["(the sheet)"], "list.csv", { type: "text/csv" }));
  // A window may open over the table at once (a stream the school lacks), which hides it from roles.
  await screen.findByRole("table", { name: "Your file", hidden: true });
  return Object.assign(user, { router });
}
const box = (title: string, row: number) => screen.getByLabelText(`${title}, row ${row}`, { selector: "input" });
const uploadButton = () => screen.getByRole("button", { name: /^Upload \d+ students?$/ });

afterEach(() => {
  cleanup();
  store.dispatch(signedOut());
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
  vi.unstubAllGlobals();
});

// 2026-12-17, owner: a bulk upload never stops. What the school made mandatory and the file leaves empty is listed above the table (to fill now or later
// on the student's page); the rows are still uploaded.
describe("Bulk upload lists what the school made mandatory and the file leaves empty, and still uploads the rows", () => {
  it("adds the column, lists the empty boxes, and fills them all at once", async () => {
    api(TWO, { "GET /students/settings": () => settings({ addressArea: "required" }) });
    const user = await openFile();
    expect(uploadButton()).toHaveTextContent("Upload 2 students");
    expect(box("Area or landmark", 2)).not.toHaveAttribute("aria-invalid");
    const panel = screen.getByRole("region", { name: "Fill what your school needs" });
    expect(panel).toHaveTextContent("Area or landmark · 2 rows empty");

    await user.type(within(panel).getByLabelText("Area or landmark for every row"), "Arera Colony");
    await user.click(within(panel).getByRole("button", { name: "Fill Area or landmark in 2 rows" }));
    expect(box("Area or landmark", 2)).toHaveValue("Arera Colony");
    expect(box("Area or landmark", 3)).toHaveValue("Arera Colony");
    expect(uploadButton()).toHaveTextContent("Upload 2 students");
    expect(screen.queryByRole("region", { name: "Fill what your school needs" })).not.toBeInTheDocument();
  });

  it("does not ask the occupation of a parent the school already has", async () => {
    const calls = api(TWO, {
      "GET /students/settings": () => settings({ guardianOccupation: "required" }),
      "POST /students/import/match": () => ({ matches: [], knownParents: ["9876543210"] }),
    });
    await openFile();
    // Asha's father is in the school: only Sara is listed as waiting for an occupation (both are uploaded all the same).
    await waitFor(() => expect(screen.getByRole("region", { name: "Fill what your school needs" })).toHaveTextContent("Father's occupation · 1 row empty"));
    expect(uploadButton()).toHaveTextContent("Upload 2 students");
    expect(calls.find((c) => c.path === "/students/import/match")?.body).toMatchObject({ parentMobiles: ["9876543210", "9866677788"] });
  });
});

describe("a red box goes back to normal as soon as what is typed in it is right", () => {
  const NUMBERED: ImportSheet = {
    fileName: "list.csv",
    sheetName: "",
    headerRow: 1,
    headers: ["Admission No.", ...HEADERS],
    rows: [{ row: 2, cells: ["ADM-2026-0001", ...TWO.rows[0].cells] }],
  };
  const holder = (name: string) => ({ id: name, name, admissionNumber: "", dateOfBirth: "2019-01-01", className: "Class 1", sectionName: null, inactive: false });
  /** The school: 0001 is Ayaan's, 0002 is Anvi's, any other number is free. */
  const taken: Handler = (body) => {
    const { rows } = body as { rows: { row: number; admissionNumber?: string }[] };
    const owners: Record<string, string> = { "ADM-2026-0001": "Ayaan Pandey", "ADM-2026-0002": "Anvi Bansal" };
    return { matches: rows.flatMap((r) => (owners[r.admissionNumber ?? ""] ? [{ row: r.row, kind: "number", student: { ...holder(owners[r.admissionNumber!]), admissionNumber: r.admissionNumber } }] : [])) };
  };

  it("a box that is typed in keeps the cursor, and its row leaves the list of what is needed once the box is left; the rows stay uploadable all along", async () => {
    api(TWO, { "GET /students/settings": () => settings({ addressArea: "required" }) });
    const user = await openFile();
    const panel = () => screen.getByRole("region", { name: "Fill what your school needs" });
    expect(panel()).toHaveTextContent("Area or landmark · 2 rows empty");
    await user.type(box("Area or landmark", 2), "Arera");
    // No Tab, no click elsewhere: the cursor stays in the box.
    expect(box("Area or landmark", 2)).toHaveFocus();
    expect(uploadButton()).toHaveTextContent("Upload 2 students");
    await user.type(box("Area or landmark", 2), " Colony");
    await user.tab();
    expect(box("Area or landmark", 2)).toHaveValue("Arera Colony");
    expect(panel()).toHaveTextContent("Area or landmark · 1 row empty");
    expect(uploadButton()).toHaveTextContent("Upload 2 students");
  });

  it("an admission number that is another student's: the warning goes as another is typed, and the school is asked about the new one when the box is left", async () => {
    const calls = api(NUMBERED, { "POST /students/import/match": taken });
    const user = await openFile();
    const asked = () => calls.filter((c) => c.path === "/students/import/match");
    await waitFor(() => expect(box("Admission No.", 2)).toHaveAttribute("aria-invalid", "true"));

    await user.clear(box("Admission No.", 2));
    await user.type(box("Admission No.", 2), "ADM-2026-0999");
    expect(box("Admission No.", 2)).not.toHaveAttribute("aria-invalid");
    expect(box("Admission No.", 2)).toHaveFocus();
    expect(asked()).toHaveLength(1);
    await user.tab();
    await waitFor(() => expect(asked()).toHaveLength(2));
    // Only that row is asked about.
    expect((asked()[1].body as { rows: unknown[] }).rows).toEqual([expect.objectContaining({ row: 2, admissionNumber: "ADM-2026-0999" })]);
    expect(uploadButton()).toHaveTextContent("Upload 1 student");

    // A number that is somebody else's too is said again, with whose it is.
    await user.clear(box("Admission No.", 2));
    await user.type(box("Admission No.", 2), "ADM-2026-0002");
    await user.tab();
    await waitFor(() => expect(box("Admission No.", 2)).toHaveAttribute("aria-invalid", "true"));
    expect(box("Admission No.", 2).parentElement).toHaveTextContent("Anvi Bansal");
    expect(uploadButton()).toHaveTextContent("Upload 0 students");
  });
});

describe("Manage fields from Bulk upload", () => {
  it("is a button on the page that goes straight there before a file is chosen, saying where it came from", async () => {
    api(TWO);
    const { router, user } = await openPage();
    await user.click(screen.getByRole("link", { name: "Manage fields" }));
    expect(await screen.findByText("The Manage fields page")).toBeInTheDocument();
    expect(router.state.location.state).toEqual({ from: "import" });
  });

  it("asks first when a file is open: the table is not kept", async () => {
    api(TWO);
    const user = await openFile();
    await user.click(screen.getByRole("link", { name: "Manage fields" }));
    const dialog = await screen.findByRole("dialog", { name: "Leave the bulk upload?" });
    expect(user.router.state.location.pathname).toBe("/school/students/import");
    await user.click(within(dialog).getByRole("button", { name: "Go to Manage fields" }));
    expect(await screen.findByText("The Manage fields page")).toBeInTheDocument();
    expect(user.router.state.location.state).toEqual({ from: "import" });
  });

  it("is not offered to a person who may not change the fields", async () => {
    api(TWO);
    await openPage("receptionist");
    expect(screen.queryByRole("link", { name: "Manage fields" })).not.toBeInTheDocument();
  });
});

describe("Bulk upload and a stream the school does not have", () => {
  const science = { id: "c11s", name: "Class 11 Science", order: 11, departmentId: null, capacity: 40, sections: [] };
  const biology = { id: "c11b", name: "Class 11 Biology", order: 12, departmentId: null, capacity: 40, sections: [] };
  const withScience: AcademicStructure = { ...STRUCTURE, classes: [...STRUCTURE.classes, science] };
  const FILE = sheet(
    ["Asha Verma", "11 Biology", "F", "14-05-2009", "Ravi Verma", "9876543210", ...HOME],
    ["Sara Khan", "11 biology", "F", "03-03-2009", "Imran Khan", "9866677788", ...HOME]
  );

  it("opens the window by itself, adds the stream and the rows are ready", async () => {
    let classes = withScience;
    const calls = api(FILE, {
      "GET /academics/structure": () => classes,
      "POST /academics/classes": () => {
        classes = { ...withScience, classes: [...withScience.classes, biology] };
        return biology;
      },
    });
    const user = await openFile();
    const dialog = await screen.findByRole("dialog", { name: "Add a stream" });
    expect(dialog).toHaveTextContent("Class 11 Biology · 2 students in your file");
    expect(within(dialog).getByRole("textbox", { name: "Stream" })).toHaveValue("Biology");
    expect(within(dialog).getByRole("textbox", { name: "Seats" })).toHaveValue("40");
    await user.click(within(dialog).getByRole("button", { name: "Add stream" }));

    await waitFor(() => expect(uploadButton()).toHaveTextContent("Upload 2 students"));
    expect(calls.find((c) => c.method === "POST" && c.path === "/academics/classes")?.body).toEqual({ name: "Class 11 Biology", departmentId: null, capacity: 40, sectionCount: 0 });
    expect(screen.queryByText(/Your school does not have/)).not.toBeInTheDocument();
  });

  it("left for later it stays closed, with a line above the table to open it again", async () => {
    api(FILE, { "GET /academics/structure": () => withScience });
    const user = await openFile();
    await user.click(within(await screen.findByRole("dialog", { name: "Add a stream" })).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByText(/Your school does not have/)).toHaveTextContent("Class 11 Biology (2 rows)");
    await user.click(screen.getByRole("button", { name: "Add stream" }));
    expect(await screen.findByRole("dialog", { name: "Add a stream" })).toBeInTheDocument();
  });

  it("a mistyped stream is offered as the school's own, and its rows take that class", async () => {
    const calls = api(sheet(["Asha Verma", "11 Scince", "F", "14-05-2009", "Ravi Verma", "9876543210", ...HOME]), { "GET /academics/structure": () => withScience });
    const user = await openFile();
    const dialog = await screen.findByRole("dialog", { name: "Add a stream" });
    await user.click(within(dialog).getByRole("button", { name: "Use it" }));
    await waitFor(() => expect(box("Class", 2)).toHaveValue("Class 11 Science"));
    expect(uploadButton()).toHaveTextContent("Upload 1 student");
    expect(calls.some((c) => c.method === "POST" && c.path === "/academics/classes")).toBe(false);
  });

  it("is only said to a person who may not make classes", async () => {
    api(FILE, { "GET /academics/structure": () => withScience });
    await openFile("receptionist");
    expect(await screen.findByText(/Your school does not have/)).toHaveTextContent("Ask your school admin to add it");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add stream" })).not.toBeInTheDocument();
  });
});
