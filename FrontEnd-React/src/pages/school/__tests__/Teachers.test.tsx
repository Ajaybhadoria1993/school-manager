import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { yearViewChanged } from "../../../redux/slices/yearViewSlice";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import { DEV, ENGLISH, MATHS, MEENA } from "../../../test/timetableFixtures";
import { signInAs, signOut } from "../../../test/session";
import type { Teacher } from "../../../types";
import TeachersPage from "../Teachers";

function openPage(teachers: Teacher[], extra: Record<string, Handler> = {}) {
  const calls = fakeApi({
    "GET /staff/teachers": (_body, query) => ({ items: teachers.filter((t) => (query.get("status") === "inactive" ? !t.isActive : t.isActive) && (!query.get("search") || t.name.toLowerCase().includes(query.get("search")!.toLowerCase()))) }),
    "GET /subjects": () => ({ items: [MATHS, ENGLISH] }),
    ...extra,
  });
  const router = createMemoryRouter(
    [
      { path: "/school/teachers", element: <TeachersPage /> },
      { path: "/letters", element: <p>Letters page</p> },
      { path: "/school/teachers/new", element: <p>Add a teacher page</p> },
      { path: "/school/teachers/import", element: <p>Bulk upload page</p> },
      { path: "/school/teachers/fields", element: <p>Teacher fields page</p> },
      { path: "/school/teachers/:id", element: <p>One teacher</p> },
      { path: "/school/teachers/:id/edit", element: <p>Change a teacher</p> },
      { path: "/school/timetable/teacher/:teacherId", element: <p>The week</p> },
    ],
    { initialEntries: ["/school/teachers"] }
  );
  render(
    <Provider store={store}>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </Provider>
  );
  return { calls, user: userEvent.setup(), router };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

const writes = (calls: Call[]) => calls.filter((c) => c.method !== "GET");
const lists = (calls: Call[]) => calls.filter((c) => c.method === "GET" && c.path === "/staff/teachers");
const server = (status: number, message: string, code?: string, details?: object[]) => () =>
  new Response(JSON.stringify({ success: false, message, code, details }), { status, headers: { "Content-Type": "application/json" } });
const pick = async (user: ReturnType<typeof userEvent.setup>, id: string, option: string) => {
  await user.click(document.getElementById(id) as HTMLElement);
  await user.click(await screen.findByRole("option", { name: option }));
};

const WITH_LOGIN: Teacher = { ...MEENA, login: { username: "meena.singh", email: null, isActive: true, pending: false } };

describe("Teachers: the list", () => {
  it("shows each teacher with their code and mobile, what they can teach, what they were given and the days they do not come", async () => {
    openPage([MEENA, DEV]);
    const meena = (await screen.findByText("Meena Singh")).closest("tr")!;
    expect(meena).toHaveTextContent("T-1 · 9876543210");
    expect(meena).toHaveTextContent("Mathematics");
    expect(meena).toHaveTextContent("2 classes · 12 periods a week");
    expect(meena).toHaveTextContent("Comes every day");
    const dev = screen.getByText("Dev Patel").closest("tr")!;
    expect(dev).toHaveTextContent("No code or mobile");
    expect(dev).toHaveTextContent("Not said");
    expect(dev).toHaveTextContent("Nothing yet");
    expect(within(dev).getByText("Mon")).toBeInTheDocument();
    expect(within(meena).getByRole("link", { name: "Meena Singh's week" })).toHaveAttribute("href", "/school/timetable/teacher/meena");
  });

  it("says who can sign in: the username, or that there is no login yet", async () => {
    openPage([WITH_LOGIN, DEV]);
    const meena = (await screen.findByText("Meena Singh")).closest("tr")!;
    expect(meena).toHaveTextContent("meena.singh");
    expect(screen.getByText("Dev Patel").closest("tr")).toHaveTextContent("No login");
  });

  it("opens a teacher's page from the name, and the change form from Change", async () => {
    const { user, router } = openPage([MEENA]);
    expect(await screen.findByRole("link", { name: "Meena Singh" })).toHaveAttribute("href", "/school/teachers/meena");
    expect(screen.getByRole("link", { name: "Change Meena Singh" })).toHaveAttribute("href", "/school/teachers/meena/edit");
    await user.click(screen.getByRole("link", { name: "Meena Singh" }));
    expect(router.state.location.pathname).toBe("/school/teachers/meena");
  });

  it("warns when what a teacher was given is over their weekly limit", async () => {
    openPage([{ ...MEENA, maxPeriodsPerWeek: 10 }]);
    expect((await screen.findByText("Meena Singh")).closest("tr")).toHaveTextContent("Over their 10");
  });

  it("asks for the teachers by the typed words once the typing stops, and by the tab", async () => {
    const { calls, user } = openPage([MEENA, DEV]);
    await screen.findByText("Meena Singh");
    expect(lists(calls).map((c) => c.query)).toEqual(["?status=active"]);
    await user.type(screen.getByLabelText("Search teachers"), "dev");
    await waitFor(() => expect(lists(calls).at(-1)!.query).toBe("?status=active&search=dev"));
    expect(lists(calls).filter((c) => c.query.includes("search"))).toHaveLength(1);
    expect(await screen.findByText("Dev Patel")).toBeInTheDocument();
    expect(screen.queryByText("Meena Singh")).not.toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Left" }));
    await waitFor(() => expect(lists(calls).at(-1)!.query).toBe("?status=inactive&search=dev"));
  });

  it("is friendly when there is nobody yet, and when nobody matches", async () => {
    const { user } = openPage([]);
    expect(await screen.findByText("No teachers yet")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search teachers"), "zzz");
    expect(await screen.findByText("No teacher matches.")).toBeInTheDocument();
  });

  it("goes to the Add teacher page from the header button and from the empty page", async () => {
    const { user, router } = openPage([]);
    await screen.findByText("No teachers yet");
    const links = screen.getAllByRole("link", { name: "Add teacher" });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute("href", "/school/teachers/new");
    await user.click(links[0]);
    expect(router.state.location.pathname).toBe("/school/teachers/new");
  });

  it("goes to Bulk upload from the header button and from the empty page (2026-11-07)", async () => {
    const { user, router } = openPage([]);
    await screen.findByText("No teachers yet");
    const links = screen.getAllByRole("link", { name: "Bulk upload" });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute("href", "/school/teachers/import");
    await user.click(links[0]);
    expect(router.state.location.pathname).toBe("/school/teachers/import");
  });

  it("has Bulk upload in the header when there are teachers, before Add teacher", async () => {
    openPage([MEENA]);
    await screen.findByText("Meena Singh");
    const links = screen.getAllByRole("link", { name: "Bulk upload" });
    expect(links).toHaveLength(1);
    expect(links[0].nextElementSibling).toBe(screen.getByRole("link", { name: "Add teacher" }));
  });

  it("offers Export, before Bulk upload: it opens the Export page with the tab and the search shown (2026-11-13)", async () => {
    const left = { ...MEENA, id: "gone", name: "Old Teacher", isActive: false };
    const { calls, user, router } = openPage([MEENA, left]);
    await screen.findByText("Meena Singh");
    const exportLink = screen.getByRole("link", { name: "Export" });
    expect(exportLink.nextElementSibling).toBe(screen.getByRole("link", { name: "Bulk upload" }));
    expect(exportLink).toHaveAttribute("href", "/school/teachers/export?status=active");

    // The Left tab and a search: the Export page is for those.
    await user.click(screen.getByRole("tab", { name: "Left" }));
    await screen.findByText("Old Teacher");
    await user.type(screen.getByLabelText("Search teachers"), "old");
    await waitFor(() => expect(lists(calls).at(-1)?.query).toContain("search=old"));
    const next = screen.getByRole("link", { name: "Export" });
    expect(Object.fromEntries(new URL(next.getAttribute("href")!, "http://x").searchParams)).toEqual({ status: "inactive", q: "old" });
    await user.click(next);
    expect(router.state.location.pathname).toBe("/school/teachers/export");
  });

  it("has a Fields button, first in the header: the school's fields for its teachers", async () => {
    const { user, router } = openPage([MEENA]);
    await screen.findByText("Meena Singh");
    const fields = screen.getByRole("link", { name: "Fields" });
    expect(fields).toHaveAttribute("href", "/school/teachers/fields");
    expect(fields.nextElementSibling).toBe(screen.getByRole("link", { name: "Export" }));
    await user.click(fields);
    expect(router.state.location.pathname).toBe("/school/teachers/fields");
  });

  it("still opens Export while the school has no teacher: the file is tried with a sample row (2026-11-13)", async () => {
    openPage([]);
    await screen.findByText("No teachers yet");
    expect(screen.getByRole("link", { name: "Export" })).toHaveAttribute("href", "/school/teachers/export?status=active");
  });

  it("brings back a teacher who had left", async () => {
    const left = { ...MEENA, isActive: false, load: { sections: 0, periodsAllotted: 0 }, login: { username: "meena.singh", email: null, isActive: false, pending: false } };
    const { calls, user } = openPage([left], { "PATCH /staff/teachers/meena": () => ({ ...left, isActive: true }) });
    await user.click(await screen.findByRole("tab", { name: "Left" }));
    expect((await screen.findByText("Meena Singh")).closest("tr")).toHaveTextContent("meena.singh");
    await user.click(await screen.findByRole("button", { name: "Bring back Meena Singh" }));
    const ask = await screen.findByRole("dialog", { name: "Bring Meena Singh back?" });
    await user.click(within(ask).getByRole("checkbox"));
    await user.click(within(ask).getByRole("button", { name: "Bring back" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/teachers/meena", body: { isActive: true } });
  });
});

describe("Teachers: one who leaves", () => {
  it("a teacher with no classes is marked as left after a question that says the login closes", async () => {
    const { calls, user } = openPage([{ ...DEV, login: { username: "dev.patel", email: null, isActive: true, pending: false } }], { "PATCH /staff/teachers/dev": () => ({ ...DEV, isActive: false }) });
    await user.click(await screen.findByRole("button", { name: "Dev Patel has left" }));
    const d = await screen.findByRole("dialog", { name: "Dev Patel has left?" });
    expect(d).toHaveTextContent("cannot sign in");
    await user.click(within(d).getByRole("button", { name: "Yes, they have left" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ path: "/staff/teachers/dev", body: { isActive: false } });
  });

  it("a teacher with classes is led to give them to another teacher; the other teacher is picked and everything goes in one request", async () => {
    const { calls, user } = openPage([MEENA, DEV], { "POST /timetable/teachers/meena/replace": () => ({ allotments: 2, lessons: 1 }) });
    await user.click(await screen.findByRole("button", { name: "Give Meena Singh's classes to another teacher" }));
    const d = await screen.findByRole("dialog");
    expect(d).toHaveTextContent("Meena Singh teaches 2 classes (12 periods a week)");
    // 2026-12-24: not switched off; pressed before a teacher is chosen it says so and sends nothing.
    expect(within(d).getByRole("button", { name: "Give them over" })).toBeEnabled();
    await user.click(within(d).getByRole("button", { name: "Give them over" }));
    expect(await within(d).findByRole("alert")).toHaveTextContent("Choose the teacher who takes the classes");
    expect(writes(calls)).toHaveLength(0);
    await pick(user, "replace-with", "Dev Patel");
    await user.click(within(d).getByRole("button", { name: "Give them over" }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/timetable/teachers/meena/replace", body: { withTeacherId: "dev", deactivate: true } });
  });

  it("says where the other teacher is busy when it cannot be done, and leaves the dialog open", async () => {
    const { user } = openPage([MEENA, DEV], { "POST /timetable/teachers/meena/replace": server(409, "Class 5 - A: Dev Patel is teaching Class 5 - C (English) at the same time", "TIMETABLE_CLASHES") });
    await user.click(await screen.findByRole("button", { name: "Give Meena Singh's classes to another teacher" }));
    await pick(user, "replace-with", "Dev Patel");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Give them over" }));
    expect(await screen.findByText("Class 5 - A: Dev Patel is teaching Class 5 - C (English) at the same time")).toBeInTheDocument();
  });
});

describe("Teachers: leaving is never stopped by classes (2026-11-29)", () => {
  const open = async (extra: Record<string, Handler> = {}) => {
    signInAs("school_admin");
    const page = openPage([MEENA, DEV], extra);
    await page.user.click(await screen.findByRole("button", { name: "Meena Singh has left" }));
    return { ...page, dialog: await screen.findByRole("dialog", { name: "Meena Singh has left?" }) };
  };
  const yes = "Yes, they have left";

  it("leaving without giving the classes to anyone is one request, and then offers the experience letter", async () => {
    const { calls, user, router, dialog } = await open({ "PATCH /staff/teachers/meena": () => ({ ...MEENA, isActive: false }) });
    expect(dialog).toHaveTextContent("Meena Singh teaches 2 classes (12 periods a week)");
    expect(within(dialog).getByRole("button", { name: /Give their classes to/ })).toHaveTextContent("Nobody for now");
    expect(dialog).toHaveTextContent("stay without a teacher");
    await user.click(within(dialog).getByRole("button", { name: yes }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "PATCH", path: "/staff/teachers/meena", body: { isActive: false } });
    const done = await screen.findByRole("dialog", { name: "Meena Singh is marked as left" });
    await user.click(within(done).getByRole("button", { name: "Make experience letter" }));
    expect(router.state.location.pathname + router.state.location.search).toBe("/letters?experience=meena");
  });

  it("gives the classes to the teacher chosen, and they leave, in one request", async () => {
    const { calls, user, dialog } = await open({ "POST /timetable/teachers/meena/replace": () => ({ allotments: 2, lessons: 1 }) });
    await pick(user, "leave-handover", "Dev Patel");
    expect(dialog).not.toHaveTextContent("stay without a teacher");
    await user.click(within(dialog).getByRole("button", { name: yes }));
    await waitFor(() => expect(writes(calls)).toHaveLength(1));
    expect(writes(calls)[0]).toMatchObject({ method: "POST", path: "/timetable/teachers/meena/replace", body: { withTeacherId: "dev", deactivate: true } });
    const done = await screen.findByRole("dialog", { name: "Meena Singh is marked as left" });
    await user.click(within(done).getByRole("button", { name: "Done" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("says where the chosen teacher is busy, and leaving without giving them still works", async () => {
    const { calls, user, dialog } = await open({
      "POST /timetable/teachers/meena/replace": server(409, "Class 5 - A: Dev Patel is teaching Class 5 - C (English) at the same time", "TIMETABLE_CLASHES"),
      "PATCH /staff/teachers/meena": () => ({ ...MEENA, isActive: false, emptiedPeriods: 2 }),
    });
    await pick(user, "leave-handover", "Dev Patel");
    await user.click(within(dialog).getByRole("button", { name: yes }));
    expect(await within(dialog).findByText("Class 5 - A: Dev Patel is teaching Class 5 - C (English) at the same time")).toBeInTheDocument();
    await pick(user, "leave-handover", "Nobody for now");
    await user.click(within(dialog).getByRole("button", { name: yes }));
    const done = await screen.findByRole("dialog", { name: "Meena Singh is marked as left" });
    expect(done).toHaveTextContent("2 periods of the timetable were emptied");
    expect(writes(calls).map((c) => c.method)).toEqual(["POST", "PATCH"]);
  });

  it("asks someone who may not change timetables or make letters only the question, and closes", async () => {
    signInAs("receptionist", ["teachers.view", "teachers.edit"]);
    const { user } = openPage([MEENA, DEV], { "PATCH /staff/teachers/meena": () => ({ ...MEENA, isActive: false }) });
    await user.click(await screen.findByRole("button", { name: "Meena Singh has left" }));
    const d = await screen.findByRole("dialog", { name: "Meena Singh has left?" });
    expect(within(d).queryByRole("button", { name: /Give their classes to/ })).not.toBeInTheDocument();
    await user.click(within(d).getByRole("button", { name: yes }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("Teachers while a year that is over is open (read only)", () => {
  afterEach(() => {
    store.dispatch(yearViewChanged(null));
  });

  it("lists the teachers and their week; nothing to add, upload, change, give away or mark as left", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage([MEENA]);
    expect(await screen.findByText(MEENA.name)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `${MEENA.name}'s week` })).toBeInTheDocument();
    for (const name of ["Add teacher", "Bulk upload", "Fields"]) expect(screen.queryByRole("link", { name })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: `Change ${MEENA.name}` })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /classes to another teacher|has left/ })).not.toBeInTheDocument();
  });

  it("an empty list offers nothing to add", async () => {
    store.dispatch(yearViewChanged("y26"));
    openPage([]);
    await screen.findByText("No teachers yet");
    expect(screen.queryByRole("link", { name: "Add teacher" })).not.toBeInTheDocument();
  });
});
