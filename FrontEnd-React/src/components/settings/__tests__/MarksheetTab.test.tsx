import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { MARKSHEET_DESIGN } from "../../../constants/marksheet";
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

/** Class 1 has five-mark subjects of its own; Class 2 another exam, English split into lines. */
const CLASSES: MarksheetPage["classes"] = [
  { id: "c1", name: "Nursery", columns: [{ label: "Half Yearly Exam", counts: 100 }], subjects: ["English", "Rhymes", "Drawing"].map((name) => ({ name, parts: [{ name: "", cells: [50] }] })) },
  { id: "c2", name: "UKG", columns: [{ label: "Half Yearly Exam", counts: 20 }, { label: "Annual Exam", counts: 80 }], subjects: [{ name: "Computer", parts: [{ name: "Written", cells: [80, 80] }, { name: "Oral", cells: [20, null] }] }] },
];
const page = (classes = CLASSES): MarksheetPage => ({
  school: { name: "Holy Buds International School", address: "Circular Road, Shivpuri", email: "hb@school.example", phone: "9243426316", topLine: "DISE CODE - 23060130204", logoUrl: "", session: "2026-2027" },
  boardLogo: null,
  letterhead: { layout: "classic", color: "#1e2a6e", textSize: "medium", title: "STUDENT PROGRESS REPORT CARD", titleColor: null, showSession: false, fieldStyle: "lines", signaturesInTable: false, watermarkLogo: false, watermarkName: false, name: null, topLine: null, address: null, email: null, phone: null, showLogo: true, signatures: ["Principal Signature", "Class Teacher Signature"], footerNote: null },
  design: MARKSHEET_DESIGN,
  classes,
});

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

  it("is seen on each class's own exams and subjects, as its exam timetable has them, with nothing to fill", async () => {
    const { calls, user } = openPage();
    await waitFor(() => expect(preview()).toHaveTextContent("Rhymes"));
    expect(preview()).toHaveTextContent("Half Yearly Exam");
    expect(preview()).not.toHaveTextContent("Computer");
    await user.click(screen.getByRole("button", { name: /See it for/ }));
    await user.click(await screen.findByRole("option", { name: "UKG" }));
    expect(preview()).toHaveTextContent("Computer Written");
    expect(preview()).toHaveTextContent("20% of Half Yearly Exam");
    expect(preview()).not.toHaveTextContent("Rhymes");
    await edit(user);
    for (const gone of ["Add subject", "Add exam", "Copy template", "Fill from exam timetable"]) expect(screen.queryByRole("button", { name: gone })).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Subject 1" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(writes(calls)).toEqual([]);
  });

  it("shows sample marks while no class has an exam timetable", async () => {
    openPage({ "GET /documents/marksheet": () => page([]) });
    expect(await screen.findByText("Sample marks: no exam timetable yet")).toBeInTheDocument();
    expect(preview()).toHaveTextContent("Social Science");
  });

  it("prints and downloads the empty sheet, and not while something is unsaved", async () => {
    const print = vi.fn();
    window.print = print as unknown as typeof window.print;
    const { user } = openPage();
    await user.click(await screen.findByRole("button", { name: "Print" }));
    await waitFor(() => expect(print).toHaveBeenCalled());
    const paper = document.querySelector<HTMLElement>(".print-root")!;
    expect(paper).toHaveTextContent("Student Name");
    expect(paper).toHaveTextContent("Rhymes");
    expect(paper).not.toHaveTextContent("Aarav Sharma");
    window.dispatchEvent(new Event("afterprint"));
    await waitFor(() => expect(document.querySelector(".print-root")).not.toBeInTheDocument());
    await press(user, "Download PDF");
    await waitFor(() => expect(downloads).toHaveLength(1));
    expect(downloads[0].name).toBe("Nursery marksheet.pdf");
    expect(downloads[0].text).not.toContain("Aarav Sharma");
    expect(print).toHaveBeenCalledTimes(1);
    await edit(user);
    await user.type(box("Heading of the sheet"), " X");
    expect(screen.queryByRole("button", { name: "Print" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download PDF" })).not.toBeInTheDocument();
  });

  it("opens on the whole sheet in the preview, which can be drawn bigger or smaller and made full screen", async () => {
    const { user } = openPage();
    await waitFor(() => expect(preview()).toHaveTextContent("Aarav Sharma"));
    expect(screen.getByRole("tab", { name: "Preview", selected: true })).toBeInTheDocument();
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

  it("offers the templates as cards: each brings its theme colour, the marks stay the same, and one Save keeps it for every class", async () => {
    const { calls, user } = openPage({ "PUT /documents/marksheet/letterhead": (body) => body });
    const cards = within(await screen.findByRole("group", { name: "Layout" })).getAllByRole("button");
    expect(cards.map((card) => card.getAttribute("aria-label"))).toEqual(["Classic", "Modern", "Compact", "Royal", "Stripe", "Elegant"]);
    await press(user, "Royal");
    expect(screen.getByRole("button", { name: "Royal", pressed: true })).toBeInTheDocument();
    expect(preview()).toHaveClass("ms-frame");
    expect(preview().style.getPropertyValue("--ms-color")).toBe("#7a1f2b");
    expect(preview()).toHaveTextContent("Rhymes");
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PUT", path: "/documents/marksheet/letterhead", body: { layout: "frame", color: "#7a1f2b", titleColor: null, design: MARKSHEET_DESIGN } });
    expect(Object.keys(writes(calls)[0].body as object)).not.toEqual(expect.arrayContaining(["columns"]));
  });

  it("changes the header and the lines on the sheet itself; an emptied line is not printed, and Reset takes an unsaved one back", async () => {
    const { calls, user } = openPage({ "PUT /documents/marksheet/letterhead": (body) => body });
    await screen.findByRole("button", { name: "Save" });
    await edit(user);
    await user.clear(box("School name"));
    await user.type(box("School name"), "HOLY BUDS SCHOOL");
    await user.clear(box("Address"));
    await user.clear(box("Bottom line 1"));
    await press(user, "Save");
    // A line with no name is asked for, and nothing is sent.
    expect(screen.getByRole("alert")).toHaveTextContent("Name this line");
    expect(writes(calls)).toEqual([]);
    await user.type(box("Bottom line 1"), "Grand total");
    await press(user, "Save");
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toMatchObject({ name: "HOLY BUDS SCHOOL", address: "", phone: null, design: { summary: expect.arrayContaining([{ key: "total", label: "Grand total" }]) } });
    await waitFor(() => expect(screen.queryByText("Unsaved changes")).not.toBeInTheDocument());
    await press(user, "Remove field 1");
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    await press(user, "Reset");
    await look(user);
    expect(preview()).toHaveTextContent("Student Name");
    expect(within(preview()).getByRole("heading", { level: 1 })).toHaveTextContent("HOLY BUDS SCHOOL");
    expect(preview()).not.toHaveTextContent("Circular Road");
    expect(writes(calls)).toHaveLength(1);
  });

  it("has a grand total column, total and percentage rows, the session and signatures inside the table when asked", async () => {
    const { user } = openPage();
    await screen.findByRole("button", { name: "Save" });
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
});
