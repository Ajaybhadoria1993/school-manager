import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { MARKSHEET_DEFAULT } from "../../../constants/marksheet";
import SettingsPage from "../../../pages/settings/Settings";
import { AppThemeProvider } from "../../../theme/AppThemeProvider";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { MarksheetPage, UserRole } from "../../../types";

const downloads = vi.hoisted(() => [] as { name: string; text: string }[]);
vi.mock("../../../utils/downloadPdf", async (actual) => ({
  ...(await actual<object>()),
  downloadAsPdf: async (paper: HTMLElement, name: string) => void downloads.push({ name, text: paper.textContent ?? "" }),
}));

const page = (templates: MarksheetPage["templates"] = []): MarksheetPage => ({
  school: { name: "Holy Buds International School", address: "Circular Road, Shivpuri", email: "hb@school.example", phone: "9243426316", topLine: "DISE CODE - 23060130204", logoUrl: "", session: "2026-2027" },
  boardLogo: null,
  letterhead: { layout: "classic", color: "#1e2a6e", textSize: "medium", title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null },
  templates,
  classes: [
    { id: "c1", name: "Class 1", subjects: ["Sanskrit"] },
    { id: "c2", name: "Class 2", subjects: [] },
  ],
  subjects: ["English", "Hindi", "Sanskrit"],
});
const saved = { id: "m1", ...MARKSHEET_DEFAULT, name: "Seniors", classIds: ["c1"] };

function openPage(extra: Record<string, Handler> = {}, who: { role?: UserRole; permissions?: string[] } = {}) {
  signInAs(who.role ?? "school_admin", who.permissions);
  const calls = fakeApi({ "GET /documents/marksheet": () => page(), ...extra });
  const router = createMemoryRouter([{ path: "/settings", element: <SettingsPage /> }], { initialEntries: ["/settings?tab=marksheet"] });
  render(
    <Provider store={store}>
      <AppThemeProvider>
        <ToastProvider>
          <RouterProvider router={router} />
        </ToastProvider>
      </AppThemeProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
  downloads.length = 0;
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET").map((c) => ({ method: c.method, path: c.path, body: c.body }));
const preview = () => screen.getByRole("article", { name: "Marksheet preview" });
const box = (name: string) => screen.getByRole("textbox", { name });
const press = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("button", { name }));
const look = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("tab", { name: "Preview" }));
const edit = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("tab", { name: "Edit" }));

describe("Settings > Marksheet template", () => {
  it("is for whoever may set the grading", () => {
    openPage({}, { role: "receptionist", permissions: ["documents.view"] });
    expect(screen.queryByRole("button", { name: "Marksheet template" })).not.toBeInTheDocument();
  });

  const tabNames = () => within(screen.getByRole("tablist", { name: "Marksheet template" })).getAllByRole("tab").map((tab) => tab.textContent);

  it("starts a school on Term wise alone with + New beside it, on its own header, and saves it", async () => {
    const { calls, user } = openPage({ "POST /documents/marksheet/templates": (body) => ({ id: "m1", ...(body as object) }) });
    expect(await screen.findByRole("tab", { name: "Term wise", selected: true })).toBeInTheDocument();
    await edit(user);
    expect(tabNames()).toEqual(["Term wise", "+ New"]);
    expect(box("School name")).toHaveValue("Holy Buds International School");
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/documents/marksheet/templates", body: { name: "Term wise" } });
  });

  it("shows the sample until the exam timetable has a paper, then the template the timetable says (nothing is saved by itself)", async () => {
    const timetable = [
      { name: "Half Yearly", full: true, papers: [{ classId: "c1", subject: "Computer", maxMarks: 50 }, { classId: "c2", subject: "GK", maxMarks: 25 }] },
      { name: "Unit Test 1", full: false, papers: [{ classId: "c1", subject: "Computer", maxMarks: 10 }] },
    ];
    const { calls } = openPage({ "GET /documents/marksheet": () => ({ ...page(), timetable }) });
    await screen.findByRole("tab", { name: "Term wise", selected: true });
    // The sample's fixed terms and subjects are gone: the exams and subjects of the timetable are there.
    await waitFor(() => expect(preview()).toHaveTextContent("Half Yearly"));
    expect(preview()).toHaveTextContent("Unit Test 1");
    expect(preview()).toHaveTextContent("Computer");
    expect(preview()).toHaveTextContent("GK");
    expect(preview()).not.toHaveTextContent("MID - TERM");
    expect(preview()).not.toHaveTextContent("Rhymes");
    expect(writes(calls)).toEqual([]);
  });

  it("has the lines the timetable split a paper into (LKG: English = Written, Oral, Rhymes), whatever the school named them", async () => {
    const parts = [{ name: "Reading", max: 30 }, { name: "Oral", max: 10 }, { name: "Poem", max: null }];
    const timetable = [{ name: "Term I", full: true, papers: [{ classId: "c1", subject: "English", maxMarks: 40, parts }] }];
    const { calls } = openPage({ "GET /documents/marksheet": () => ({ ...page(), timetable }) });
    await screen.findByRole("tab", { name: "Term wise", selected: true });
    await waitFor(() => expect(preview()).toHaveTextContent("Reading"));
    expect(preview()).toHaveTextContent("Poem");
    expect(preview()).not.toHaveTextContent("Written");
    expect(writes(calls)).toEqual([]);
  });

  it("keeps the sample while the timetable has no paper", async () => {
    openPage({ "GET /documents/marksheet": () => ({ ...page(), timetable: [] }) });
    await screen.findByRole("tab", { name: "Term wise", selected: true });
    await waitFor(() => expect(preview()).toHaveTextContent("MID - TERM"));
    expect(preview()).toHaveTextContent("English");
  });

  it("shows only the school's own templates and + New once it has saved one", async () => {
    openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    expect(tabNames()).toEqual(["Seniors", "+ New"]);
  });

  it("prints the empty format once it is saved, and not while something is unsaved", async () => {
    const print = vi.fn();
    window.print = print as unknown as typeof window.print;
    const { user } = openPage({ "POST /documents/marksheet/templates": (body) => ({ id: "m1", ...(body as object) }) });
    await screen.findByRole("tab", { name: "Term wise" });
    await edit(user);
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
    await press(user, "Save");
    await user.click(await screen.findByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    const paper = document.querySelector<HTMLElement>(".print-root")!;
    expect(paper).toHaveTextContent("Student Name");
    expect(paper).toHaveTextContent("ANNUAL EXAM");
    expect(paper).not.toHaveTextContent("Aarav Sharma");
    window.dispatchEvent(new Event("afterprint"));
    await waitFor(() => expect(document.querySelector(".print-root")).not.toBeInTheDocument());
    await user.type(box("Heading of the sheet"), " X");
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
  });

  it("downloads the empty format of a saved template as a PDF file, without the print window", async () => {
    const print = vi.fn();
    window.print = print as unknown as typeof window.print;
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await press(user, "Download PDF");
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].name).toBe("Seniors marksheet.pdf");
    expect(downloads[0].text).toContain("Student Name");
    expect(downloads[0].text).not.toContain("Aarav Sharma");
    expect(print).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("article", { name: "Marksheet preview" })).not.toBeInTheDocument());
    await user.type(box("Heading of the sheet"), " X");
    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
  });

  it("opens on the whole sheet in the preview, which can be drawn bigger or smaller and made full screen", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    expect(screen.getByRole("tab", { name: "Preview", selected: true })).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Aarav Sharma");
    const size = screen.getByRole("status", { name: "Zoom" });
    expect(size).toHaveTextContent("100%");
    await press(user, "Zoom in");
    expect(size).toHaveTextContent("110%");
    await press(user, "Zoom out");
    await press(user, "Zoom out");
    expect(size).toHaveTextContent("90%");
    await press(user, "Fit page");
    expect(size).toHaveTextContent("100%");
    await press(user, "Full screen");
    expect(screen.getByRole("button", { name: "Exit full screen" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.getByRole("button", { name: "Full screen" })).toBeInTheDocument();
  });

  it("opens a new or copied template ready to be changed", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    await user.click(screen.getByRole("tab", { name: "+ New" }));
    expect(screen.getByRole("tab", { name: "Edit", selected: true })).toBeInTheDocument();
    await look(user);
    await press(user, "Copy template");
    expect(screen.getByRole("tab", { name: "Edit", selected: true })).toBeInTheDocument();
  });

  it("offers the designs as cards: each brings its theme colour, the marks stay the same, and it is saved for the school", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": () => page([saved]), "PUT /documents/marksheet/letterhead": (body) => body });
    await screen.findByRole("tab", { name: "Seniors" });
    const cards = within(screen.getByRole("group", { name: "Layout" })).getAllByRole("button");
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual(["Classic", "Modern", "Compact", "Royal", "Stripe", "Elegant"]);
    await press(user, "Royal");
    expect(screen.getByRole("button", { name: "Royal", pressed: true })).toBeInTheDocument();
    await look(user);
    expect(preview()).toHaveClass("ms-frame");
    expect(preview().style.getPropertyValue("--ms-color")).toBe("#7a1f2b");
    expect(preview()).toHaveTextContent("English Written");
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/documents/marksheet/letterhead", body: { layout: "frame", color: "#7a1f2b", titleColor: null } });
  });

  it("changes every box on the sheet itself; Reset takes it back and nothing is sent", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    expect(await screen.findByRole("tab", { name: "Seniors", selected: true })).toBeInTheDocument();
    await edit(user);
    expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument();
    await user.clear(box("English Written TERM - I"));
    await user.type(box("English Written TERM - I"), "40");
    await user.clear(box("English Oral TERM - I"));
    await user.type(box("English Oral TERM - I"), "G");
    await press(user, "Add class subjects");
    await look(user);
    expect(preview()).toHaveTextContent("Sanskrit");
    expect(preview()).toHaveTextContent("/40");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await press(user, "Reset");
    expect(preview()).not.toHaveTextContent("Sanskrit");
    expect(writes(calls)).toEqual([]);
  });

  it("adds an exam and a line of a subject, and removes a subject", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await press(user, "Add exam");
    expect(box("Exam 5 name")).toHaveValue("EXAM 5");
    expect(box("English Written EXAM 5")).toHaveValue("100");
    await press(user, "Add a line to EVS");
    await user.type(box("Subject 4 line 2"), "Written");
    expect(box("EVS Written ANNUAL EXAM")).toHaveValue("100");
    await press(user, "Remove subject 1");
    expect(screen.queryByRole("textbox", { name: "English Written TERM - I" })).not.toBeInTheDocument();
  });

  it("keeps one heading and header over every template: typed once, it is there on the next tab, without asking", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await user.clear(box("Heading of the sheet"));
    await user.type(box("Heading of the sheet"), "PROGRESS CARD");
    await user.click(screen.getByRole("tab", { name: "+ New" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(box("Heading of the sheet")).toHaveValue("PROGRESS CARD");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
  });

  it("has a grand total column, total and percentage rows, the session and signatures inside the table when asked", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => page([saved]) });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await press(user, "Add total column");
    await press(user, "Add percentage row");
    await press(user, "Add heading above the table");
    await press(user, "Add session line");
    await press(user, "Signatures inside the table");
    await look(user);
    for (const words of ["Grand Total", "Percentage", "Statement Of Marks", "Session - 2026-2027"]) expect(preview()).toHaveTextContent(words);
    expect(within(preview()).getByRole("rowheader", { name: "Principal Signature" })).toBeInTheDocument();
  });

  it("copies a template for other classes, and saves it as another", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": () => page([saved]), "POST /documents/marksheet/templates": (body) => ({ id: "m2", ...(body as object) }) });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await press(user, "Copy template");
    expect(screen.getByLabelText(/Template name/)).toHaveValue("Seniors copy");
    await press(user, "Width of field 1");
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/documents/marksheet/templates", body: { name: "Seniors copy", classIds: [], totalRow: "Total" } });
  });

  it("takes each column's marks from the exam chosen for it", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": () => ({ ...page([saved]), exams: ["Half-Yearly Exam"] }), "PUT /documents/marksheet/templates/m1": (body) => ({ id: "m1", ...(body as object) }) });
    await screen.findByRole("tab", { name: "Seniors" });
    await user.click(screen.getByRole("button", { name: /^Exams/ }));
    await user.click(screen.getByRole("button", { name: /TERM - I$/ }));
    await user.click(await screen.findByRole("option", { name: "Half-Yearly Exam" }));
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    const columns = (writes(calls)[0].body as { columns: { exam?: string }[] }).columns;
    expect(columns.map((c) => c.exam)).toEqual(["Half-Yearly Exam", undefined, undefined, undefined]);
  });

  it("changes the header for every template: typed over where it stands, and an emptied line is not printed", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": () => page([saved]), "PUT /documents/marksheet/letterhead": (body) => body });
    await screen.findByRole("tab", { name: "Seniors" });
    await edit(user);
    await user.clear(box("School name"));
    await user.type(box("School name"), "HOLY BUDS SCHOOL");
    await user.clear(box("Address"));
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/documents/marksheet/letterhead", body: { name: "HOLY BUDS SCHOOL", address: "", phone: null } });
    await look(user);
    expect(within(preview()).getByRole("heading", { level: 1 })).toHaveTextContent("HOLY BUDS SCHOOL");
    expect(preview()).not.toHaveTextContent("Circular Road");
  });
});

describe("Fill from exam timetable", () => {
  const timetable = [
    { name: "Half Yearly", full: true, papers: [{ classId: "c1", subject: "Computer", maxMarks: 50 }, { classId: "c2", subject: "GK", maxMarks: 25 }] },
    { name: "Unit Test 1", full: false, papers: [{ classId: "c1", subject: "Computer", maxMarks: 10 }] },
  ];
  const withTimetable = () => ({ ...page([saved]), timetable });

  it("adds the ticked exams of the template's classes to the sheet, says what to check, and saves nothing by itself", async () => {
    const { calls, user } = openPage({ "GET /documents/marksheet": withTimetable, "PUT /documents/marksheet/templates/m1": (body) => ({ id: "m1", ...(body as object) }) });
    await screen.findByRole("tab", { name: "Seniors" });
    await press(user, "Fill from exam timetable");
    const ask = await screen.findByRole("dialog", { name: "Fill from exam timetable" });
    // The unit test is there to be added, but is not ticked by itself.
    expect(within(ask).getByRole("switch", { name: "Half Yearly" })).toBeChecked();
    expect(within(ask).getByRole("switch", { name: "Unit Test 1" })).not.toBeChecked();
    await user.click(within(ask).getByRole("button", { name: "Fill" }));

    expect(await screen.findByText(/Added 1 column and 1 subject/)).toBeInTheDocument();
    expect(writes(calls)).toEqual([]);
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    const body = writes(calls)[0].body as typeof saved;
    expect(body.columns.at(-1)).toEqual({ label: "Half Yearly", counts: 100 });
    // Class 1 is this template's: Class 2's GK is not added.
    expect(body.subjects.map((s) => s.name)).toEqual([...MARKSHEET_DEFAULT.subjects.map((s) => s.name), "Computer"]);
    expect(body.subjects.at(-1)!.parts[0].cells.at(-1)).toBe(50);
  });

  it("says when there is no timetable for the classes", async () => {
    const { user } = openPage({ "GET /documents/marksheet": () => ({ ...page([saved]), timetable: [] }) });
    await screen.findByRole("tab", { name: "Seniors" });
    await press(user, "Fill from exam timetable");
    expect(await screen.findByRole("dialog", { name: "Fill from exam timetable" })).toHaveTextContent("No exam timetable for these classes yet");
  });
});
