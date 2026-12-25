import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { ART, ENGLISH, MATHS } from "../../../test/timetableFixtures";
import type { ClassSubjects, Subject } from "../../../types";
import TimetableSubjectsPage from "../TimetableSubjects";

const { sections: _n, ...MATHS_IN } = MATHS;
const { sections: _m, ...ENGLISH_IN } = ENGLISH;
/** Class 1 studies Maths and English, Class 5 only English, Nursery nothing yet. */
const CLASSES: ClassSubjects[] = [
  { id: "n", name: "Nursery", subjects: [] },
  { id: "c1", name: "Class 1", subjects: [MATHS_IN, ENGLISH_IN] },
  { id: "c5", name: "Class 5", subjects: [ENGLISH_IN] },
];

function openPage(subjects: Subject[], extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    // The page reads every subject once and shows the tab's.
    "GET /subjects": () => ({ items: subjects }),
    // And every class with what it studies, once.
    "GET /subjects/by-class": () => ({ classes: CLASSES }),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/school/timetable/subjects", element: <TimetableSubjectsPage /> }], { initialEntries: ["/school/timetable/subjects"] });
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

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const server = (status: number, message: string, code?: string, details?: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });
const chips = () => within(screen.getByRole("group", { name: "The usual subjects" }));
/** Adding is a button at the top: it opens the window with the usual subjects and the form for one's own. */
const openAdd = async (user: ReturnType<typeof userEvent.setup>) => user.click(await screen.findByRole("button", { name: "Add subjects" }));

describe("Subjects: the usual ones", () => {
  it("shows the usual subjects as chips, the ones the school has already ticked and out of reach", async () => {
    const { user } = openPage([MATHS, ENGLISH]);
    expect(await screen.findByRole("heading", { name: "Subjects", level: 1 })).toBeInTheDocument();
    expect(await screen.findByRole("cell", { name: "Mathematics" })).toBeInTheDocument();
    await openAdd(user);
    expect(chips().getByRole("button", { name: /^Mathematics/ })).toBeDisabled();
    expect(chips().getByRole("button", { name: "Hindi" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Add the ticked subjects" })).toBeEnabled();
  });

  it("adds the ticked ones in one request, and says how many", async () => {
    const { calls, user } = openPage([MATHS], { "POST /subjects/quick-add": (body) => ({ created: (body as { names: string[] }).names.map((n, i) => ({ ...ART, id: `n${i}`, name: n })), skipped: [] }) });
    await screen.findByRole("cell", { name: "Mathematics" });
    await openAdd(user);
    await user.click(chips().getByRole("button", { name: "Hindi" }));
    await user.click(chips().getByRole("button", { name: "Music" }));
    await user.click(screen.getByRole("button", { name: "Add 2 subjects" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/subjects/quick-add", body: { names: ["Hindi", "Music"] } });
    expect(await screen.findByText("2 subjects added")).toBeInTheDocument();
    // The ticks are cleared.
    expect(screen.getByRole("button", { name: "Add the ticked subjects" })).toBeEnabled();
  });

  it("2026-12-24: Add with nothing ticked is not switched off; it says what to do and sends nothing", async () => {
    const { calls, user } = openPage([]);
    await screen.findByText(/No subjects yet/);
    await openAdd(user);
    await user.click(screen.getByRole("button", { name: "Add the ticked subjects" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Tick the subjects to add");
    expect(writes(calls)).toHaveLength(0);
  });

  it("untick a chip takes it back out", async () => {
    const { user } = openPage([]);
    await screen.findByText(/No subjects yet/);
    await openAdd(user);
    await user.click(chips().getByRole("button", { name: "Hindi" }));
    expect(screen.getByRole("button", { name: "Add 1 subject" })).toBeInTheDocument();
    await user.click(chips().getByRole("button", { name: "Hindi" }));
    expect(screen.getByRole("button", { name: "Add the ticked subjects" })).toBeEnabled();
  });
});

describe("Subjects: one of the school's own", () => {
  it("asks for the name before sending, then adds it with its code and kind, and clears the boxes", async () => {
    const { calls, user } = openPage([], { "POST /subjects": (body) => ({ ...ART, id: "new", ...(body as object) }) });
    await screen.findByText(/No subjects yet/);
    await openAdd(user);
    const form = screen.getByRole("form", { name: "Add your own subject" });
    await user.click(within(form).getByRole("button", { name: "Add" }));
    expect(await within(form).findByText("Enter the subject name")).toBeInTheDocument();
    expect(writes(calls)).toHaveLength(0);

    await user.type(within(form).getByLabelText(/^Subject name/), "Robotics");
    await user.type(within(form).getByLabelText(/Short code/), "ROB");
    await user.click(within(form).getByRole("button", { name: "Add" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0].body).toEqual({ name: "Robotics", code: "ROB", category: "academic" });
    await waitFor(() => expect(within(form).getByLabelText(/^Subject name/)).toHaveValue(""));
  });

  it("shows the server's reason under the box it is about", async () => {
    const { user } = openPage([], { "POST /subjects": server(409, "Your school already has a subject called Mathematics.", "SUBJECT_EXISTS", [{ path: "name", message: "Your school already has a subject called Mathematics" }]) });
    await screen.findByText(/No subjects yet/);
    await openAdd(user);
    const form = screen.getByRole("form", { name: "Add your own subject" });
    await user.type(within(form).getByLabelText(/^Subject name/), "maths");
    await user.click(within(form).getByRole("button", { name: "Add" }));
    expect(await within(form).findByText("Your school already has a subject called Mathematics")).toBeInTheDocument();
  });
});

describe("Subjects: class by class", () => {
  const classes = () => within(screen.getByRole("navigation", { name: "Classes" }));

  it("lists All subjects first and then each class with how many subjects it studies", async () => {
    openPage([MATHS, ENGLISH]);
    await screen.findByRole("cell", { name: "Mathematics" });
    expect(classes().getAllByRole("button").map((b) => b.textContent)).toEqual(["All subjects2", "Nursery0", "Class 12", "Class 51"]);
    expect(classes().getByRole("button", { name: /^All subjects/ })).toHaveAttribute("aria-current", "true");
  });

  it("a class shows the subjects it studies, each with its kind", async () => {
    const { user } = openPage([MATHS, ENGLISH, ART]);
    await user.click(await classes().findByRole("button", { name: /^Class 1/ }));
    const list = within(screen.getByRole("region", { name: "Class 1" }));
    expect(list.getByRole("heading", { name: /Class 1/ })).toHaveTextContent("2 subjects");
    expect(list.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["MathematicsWith marks", "EnglishENGWith marks"]);
    // The school's whole table is not on the page while a class is open.
    expect(screen.queryByRole("cell", { name: "Mathematics" })).not.toBeInTheDocument();
    await user.click(classes().getByRole("button", { name: /^Class 5/ }));
    expect(within(screen.getByRole("region", { name: "Class 5" })).getAllByRole("listitem")).toHaveLength(1);
  });

  it("a class that studies nothing yet says so, and All subjects brings the table back", async () => {
    const { user } = openPage([MATHS]);
    await user.click(await classes().findByRole("button", { name: /^Nursery/ }));
    expect(screen.getByText("No subjects for this class yet.")).toBeInTheDocument();
    await user.click(classes().getByRole("button", { name: /^All subjects/ }));
    expect(await screen.findByRole("cell", { name: "Mathematics" })).toBeInTheDocument();
  });

  it("moving between classes asks for nothing more", async () => {
    const { calls, user } = openPage([MATHS, ENGLISH]);
    await user.click(await classes().findByRole("button", { name: /^Class 1/ }));
    await user.click(classes().getByRole("button", { name: /^Class 5/ }));
    await user.click(classes().getByRole("button", { name: /^All subjects/ }));
    expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
  });

  it("the list of classes is there even when the subjects cannot be read", async () => {
    openPage([MATHS], { "GET /subjects/by-class": server(500, "Could not read") });
    expect(await screen.findByRole("cell", { name: "Mathematics" })).toBeInTheDocument();
    expect(classes().getByRole("button", { name: /^All subjects/ })).toBeInTheDocument();
  });
});

describe("Subjects: counts, search and filters on All subjects (2026-12-22)", () => {
  const MUSIC = { ...ART, id: "music", name: "Music", sections: 3 };
  const names = () => screen.queryAllByRole("cell").flatMap((c) => ["Mathematics", "English", "Art & Craft", "Music"].filter((n) => c.textContent?.startsWith(n)));
  async function pickFilter(user: ReturnType<typeof userEvent.setup>, filter: string, option: string) {
    await user.click(screen.getByRole("button", { name: new RegExp(`(^|\\s)${filter}$`) }));
    await user.click(await screen.findByRole("option", { name: option }));
  }

  it("counts the subjects in use on top: all, with marks, activities and the ones no class studies", async () => {
    openPage([MATHS, ENGLISH, ART, MUSIC, { ...ART, id: "old", name: "Old", isActive: false }]);
    const counts = await screen.findByRole("region", { name: "Subject counts" });
    await waitFor(() => expect(counts).toHaveTextContent(/Total subjects\s*4.*With marks\s*2.*Activities\s*2.*In no class\s*1/));
  });

  it("searches by name or short code", async () => {
    const { user } = openPage([MATHS, ENGLISH, ART]);
    await screen.findByRole("cell", { name: "Mathematics" });
    await user.type(screen.getByRole("textbox", { name: "Search subjects" }), "eng");
    expect(names()).toEqual(["English"]);
    await user.clear(screen.getByRole("textbox", { name: "Search subjects" }));
    await user.type(screen.getByRole("textbox", { name: "Search subjects" }), "zzz");
    expect(await screen.findByText("No subject matches")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toEqual(["Mathematics", "English", "Art & Craft"]);
  });

  it("filters by kind and by whether a class studies it", async () => {
    const { user } = openPage([MATHS, ENGLISH, ART, MUSIC]);
    await screen.findByRole("cell", { name: "Mathematics" });
    await pickFilter(user, "Kind", "Activity, no marks");
    expect(names().sort()).toEqual(["Art & Craft", "Music"]);
    await pickFilter(user, "Kind", "All kinds");
    await pickFilter(user, "Classes", "In no class");
    expect(names()).toEqual(["Art & Craft"]);
  });

  it("a count card is also a filter: pressing it shows those subjects, from any class", async () => {
    const { user } = openPage([MATHS, ENGLISH, ART, MUSIC]);
    await screen.findByRole("cell", { name: "Mathematics" });
    await user.click(screen.getByRole("button", { name: /^Activities/ }));
    expect(names().sort()).toEqual(["Art & Craft", "Music"]);
    expect(screen.getByRole("button", { name: /^Activities/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: /^In no class/ }));
    expect(names()).toEqual(["Art & Craft"]);
    // From a class it goes back to the whole list first.
    await user.click(screen.getByRole("button", { name: /^Class 1/ }));
    await user.click(screen.getByRole("button", { name: /^With marks/ }));
    expect(names()).toEqual(["Mathematics", "English"]);
    await user.click(screen.getByRole("button", { name: /^Total subjects/ }));
    expect(names()).toHaveLength(4);
  });

  it("numbers the rows, says Active, and cuts a long list into pages of ten", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ ...ENGLISH, id: `s${i}`, name: `Subject ${String(i + 1).padStart(2, "0")}`, code: null }));
    const { user } = openPage(many);
    await screen.findByRole("cell", { name: "Subject 01" });
    expect(screen.getByText("Showing 1 to 10 of 12 subjects")).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Subject 11" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Active")).toHaveLength(10);
    await user.click(screen.getByRole("button", { name: "Page 2" }));
    expect(screen.getByRole("cell", { name: "Subject 11" })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "11" })).toBeInTheDocument();
    expect(screen.getByText("Showing 11 to 12 of 12 subjects")).toBeInTheDocument();
  });
});

describe("Subjects: which classes teach a subject (2026-12-22)", () => {
  it("Taught in has the number of classes and an icon that names them on hover", async () => {
    const { user } = openPage([MATHS, ENGLISH, ART]);
    const english = (await screen.findByRole("cell", { name: /^English/ })).closest("tr")!;
    expect(english).toHaveTextContent("2 classes");
    await user.hover(within(english).getByRole("button", { name: "Classes of English" }));
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Class 1");
    expect(tip).toHaveTextContent("Class 5");
    // A subject no class studies has nothing to name.
    expect(screen.queryByRole("button", { name: "Classes of Art & Craft" })).not.toBeInTheDocument();
  });
});

describe("Subjects: the list", () => {
  it("shows the kind and where each is taught", async () => {
    openPage([MATHS, ART]);
    const maths = (await screen.findByRole("cell", { name: "Mathematics" })).closest("tr")!;
    expect(maths).toHaveTextContent("With marks");
    // Taught in Class 1 only (its two sections are one class).
    expect(maths).toHaveTextContent("1 class");
    const art = screen.getByRole("cell", { name: "Art & Craft" }).closest("tr")!;
    expect(art).toHaveTextContent("Activity");
    expect(art).toHaveTextContent("No class yet");
  });

  it("changes a subject with one request that names it", async () => {
    const { calls, user } = openPage([ENGLISH], { "PATCH /subjects/english": (body) => ({ ...ENGLISH, ...(body as object) }) });
    await user.click(await screen.findByRole("button", { name: "Change English" }));
    const d = await screen.findByRole("dialog", { name: "Change English" });
    const name = within(d).getByLabelText(/^Subject name/);
    await user.clear(name);
    await user.type(name, "English Language");
    await user.click(within(d).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/subjects/english", body: { name: "English Language", code: "ENG", category: "academic" } });
  });

  it("will not save an empty name", async () => {
    const { calls, user } = openPage([ENGLISH]);
    await user.click(await screen.findByRole("button", { name: "Change English" }));
    const d = await screen.findByRole("dialog");
    await user.clear(within(d).getByLabelText(/^Subject name/));
    expect(within(d).getByText("Enter the subject name")).toBeInTheDocument();
    // 2026-12-24: Save is not switched off; pressed with no name it sends nothing.
    expect(within(d).getByRole("button", { name: "Save" })).toBeEnabled();
    await user.click(within(d).getByRole("button", { name: "Save" }));
    expect(writes(calls)).toHaveLength(0);
  });

  it("archives after a question, and says why when a class still studies it", async () => {
    const { calls, user } = openPage([MATHS], { "PATCH /subjects/maths": server(409, "Mathematics is taught in 2 sections this year. Take it out of them first.", "SUBJECT_IN_USE") });
    await user.click(await screen.findByRole("button", { name: "Archive Mathematics" }));
    const d = await screen.findByRole("dialog", { name: "Archive Mathematics?" });
    await user.click(within(d).getByRole("button", { name: "Archive" }));
    expect(await within(d).findByText("Mathematics is taught in 2 sections this year. Take it out of them first.")).toBeInTheDocument();
    expect(writes(calls)[0]).toMatchObject({ path: "/subjects/maths", body: { isActive: false } });
  });

  it("keeps the archived ones apart, and brings one back with one click", async () => {
    const archived = { ...ART, isActive: false };
    const { calls, user } = openPage([MATHS, archived], { "PATCH /subjects/art": () => ({ ...archived, isActive: true }) });
    await screen.findByRole("cell", { name: "Mathematics" });
    expect(screen.queryByRole("cell", { name: "Art & Craft" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Archived (1)" }));
    expect(screen.getByRole("cell", { name: "Art & Craft" })).toBeInTheDocument();
    expect(screen.queryByRole("cell", { name: "Mathematics" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bring back Art & Craft" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/subjects/art", body: { isActive: true } });
  });

  it("reads the list once for both tabs", async () => {
    const { calls, user } = openPage([MATHS, { ...ART, isActive: false }]);
    await screen.findByRole("cell", { name: "Mathematics" });
    await user.click(screen.getByRole("tab", { name: /Archived/ }));
    await user.click(screen.getByRole("tab", { name: "In use" }));
    expect(calls.filter((c) => c.method === "GET" && c.path === "/subjects")).toHaveLength(1);
  });
});
