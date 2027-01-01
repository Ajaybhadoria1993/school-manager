import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi, type Handler } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import type { ClassResult, Exam, ReportCard, ReportState } from "../../../types";
import MyResultPage from "../MyResultPage";

/**
 * The class teacher's report cards (2026-12-17, the owner: "saare teachers ke marks aa jaye to class teacher ke paas Preview ka button aaye, school ke
 * format mein; class teacher publish kare tabhi parent ko apne bache ke marks dikhe"): on My class, a bar under the exam says which subjects still wait,
 * then offers Preview and Publish; a published class can be taken back.
 */

const exam: Exam = {
  id: "e1",
  name: "Half-Yearly Exam",
  type: "half_yearly",
  typeLabel: "Half-yearly exam",
  full: true,
  startDate: "2027-02-15",
  endDate: "2027-02-26",
  schoolHours: null,
  scope: "school",
  note: null,
  reportBefore: null,
  status: "running",
  paperCount: 1,
  classCount: 1,
};

const READY: ReportState = { ready: true, waiting: [], canPublish: true, published: null };
const WAITING: ReportState = { ready: false, waiting: [{ subject: "Mathematics", left: 2 }, { subject: "English", left: 1 }], canPublish: true, published: null };
const PUBLISHED: ReportState = { ready: true, waiting: [], canPublish: true, published: { at: "2026-12-17T08:30:00.000Z", by: "Meena Singh" } };

const classOf = (report: ReportState): ClassResult & { report: ReportState } => ({
  classId: "c5",
  sectionId: null,
  label: "Class 5",
  report,
  papers: [{ id: "p1", subject: { id: "s-English", name: "English" }, date: "2027-02-15", held: true, maxMarks: 50, marked: 2 }],
  students: [
    { id: "a", name: "Asha Verma", admissionNumber: "A1", rollNumber: 1, results: [{ marks: 40, absent: false, outOf: 50 }], total: 40, outOf: 50, percent: 80 },
    { id: "k", name: "Kabir Rao", admissionNumber: "A2", rollNumber: 2, results: [{ marks: 30, absent: false, outOf: 50 }], total: 30, outOf: 50, percent: 60 },
  ],
});

const SCHOOL = { name: "Sunrise Public School", address: null, phone: null, email: null, board: "CBSE", affiliationNumber: null, logoUrl: "" };
const card = (id: string, name: string): ReportCard => ({
  school: SCHOOL,
  year: { name: "2026-2027" },
  exam: { id: "e1", name: "Half-Yearly Exam", kind: "half_yearly", startDate: "2027-02-15", endDate: "2027-02-26" },
  student: { id, name, admissionNumber: "A1", rollNumber: 1, className: "Class 5", sectionName: null, sectionCount: 0, dateOfBirth: null, gender: null, fatherName: null, motherName: null, photo: null },
  subjects: [{ subject: "English", marks: 40, outOf: 50, absent: false, percent: 80, grade: "B1", passed: true }],
  totals: { marks: 40, outOf: 50, percent: 80, grade: "B1", result: "pass" },
  attendance: { present: 80, absent: 10, late: 5, half_day: 0, leave: 5, days: 100, percent: 85 },
  classTeacher: "Meena Singh",
  passPercent: 33,
  gradeBands: [{ min: 0, grade: "E" }],
  remark: null,
  principalName: null,
  generatedOn: "2026-12-17",
});

function openPage(initial: ReportState, extra: Record<string, Handler> = {}) {
  signInAs("teacher", ["exams.view", "exams.marks"]);
  // The state the server holds: publishing and taking back change it, and the page reads it again.
  let report = initial;
  const calls = fakeApi({
    "GET /exams/teacher": () => ({ items: [exam], exam: null }),
    "GET /exams/teacher/results": () => ({ exam: { id: "e1", name: exam.name }, sheets: [], heldClasses: 1 }),
    "GET /exams/teacher/class-results": () => ({ exam: { id: "e1", name: exam.name }, classes: [classOf(report)] }),
    "GET /exams/e1/class-report-cards": () => ({ report, canRemark: report.canPublish && !report.published, items: [card("a", "Asha Verma"), card("k", "Kabir Rao")] }),
    "POST /exams/e1/publish": () => (report = { ...READY, published: { at: "2026-12-17T09:00:00.000Z", by: "Meena Singh" } }),
    "POST /exams/e1/unpublish": () => (report = READY),
    ...extra,
  });
  const router = createMemoryRouter([{ path: "/my-results", element: <MyResultPage /> }], { initialEntries: ["/my-results"] });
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
  vi.unstubAllGlobals();
  signOut();
  for (const slice of allApiSlices) store.dispatch(slice.util.resetApiState());
});

const bar = () => screen.findByRole("group", { name: "Report cards of Class 5" });

describe("the report cards bar on My class", () => {
  it("says which subjects still wait for marks, with no Preview and no Publish yet", async () => {
    openPage(WAITING);
    const b = await bar();
    expect(b).toHaveTextContent("Marks still to come: Mathematics (2 left), English (1 left)");
    expect(within(b).queryByRole("button", { name: /preview|publish/i })).not.toBeInTheDocument();
    // The filled marksheets show what is entered so far, so they can be looked at while marks are still coming.
    expect(within(b).getByRole("button", { name: /marksheets/i })).toBeInTheDocument();
  });

  it("offers Preview and Publish once every mark is in, and Preview shows every child's card in the school's format", async () => {
    const { user, calls } = openPage(READY);
    const b = await bar();
    expect(b).toHaveTextContent("All marks are in");
    expect(within(b).getByRole("button", { name: "Publish" })).toBeInTheDocument();
    // The cards are read only when Preview is pressed.
    expect(calls.some((c) => c.path.includes("class-report-cards"))).toBe(false);
    await user.click(within(b).getByRole("button", { name: "Preview report cards" }));
    const dialog = await screen.findByRole("dialog", { name: "Report cards · Class 5" });
    expect(await within(dialog).findByRole("article", { name: "Report card of Asha Verma" })).toBeInTheDocument();
    expect(within(dialog).getByRole("article", { name: "Report card of Kabir Rao" })).toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes("class-report-cards")).map((c) => c.query)).toEqual(["?classId=c5&sectionId=none"]);
  });

  it("publishes after asking, and then says who published it and offers Take back", async () => {
    const { user, calls } = openPage(READY);
    const b = await bar();
    await user.click(within(b).getByRole("button", { name: "Publish" }));
    const ask = await screen.findByRole("dialog", { name: "Publish the report cards of Class 5?" });
    expect(calls.some((c) => c.method === "POST")).toBe(false);
    await user.click(within(ask).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Published")).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/exams/e1/publish", body: { classId: "c5", sectionId: null } });
    const after = await bar();
    expect(after).toHaveTextContent("by Meena Singh");
    expect(within(after).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
    expect(within(after).getByRole("button", { name: "Take back" })).toBeInTheDocument();
  });

  it("takes a published class back after asking, and Publish is offered again", async () => {
    const { user, calls } = openPage(PUBLISHED);
    const b = await bar();
    await user.click(within(b).getByRole("button", { name: "Take back" }));
    const ask = await screen.findByRole("dialog", { name: "Take back the report cards of Class 5?" });
    await user.click(within(ask).getByRole("button", { name: "Take back" }));
    expect(await within(await bar()).findByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(calls.find((c) => c.method === "POST")).toMatchObject({ path: "/exams/e1/unpublish", body: { classId: "c5", sectionId: null } });
  });

  it("still says what is missing when a published class is no longer complete, and keeps Take back", async () => {
    // A child joined after publishing: the parents still see the class, and the teacher is told the new child has no marks.
    openPage({ ...PUBLISHED, ready: false, waiting: [{ subject: "English", left: 1 }] });
    const b = await bar();
    expect(b).toHaveTextContent("Published");
    expect(b).toHaveTextContent("Marks still to come: English (1 left)");
    expect(within(b).getByRole("button", { name: "Take back" })).toBeInTheDocument();
  });

  it("lets a helper teacher preview but not publish or take back", async () => {
    openPage({ ...READY, canPublish: false });
    const b = await bar();
    expect(within(b).getByRole("button", { name: "Preview report cards" })).toBeInTheDocument();
    expect(within(b).queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });

  it("shows the server's reason in the window when publishing is refused, and stays unpublished", async () => {
    const refused = new Response(JSON.stringify({ success: false, message: "These marks are still to come: English (1 child).", code: "MARKS_NOT_IN" }), { status: 409, headers: { "Content-Type": "application/json" } });
    const { user } = openPage(READY, { "POST /exams/e1/publish": () => refused });
    const b = await bar();
    await user.click(within(b).getByRole("button", { name: "Publish" }));
    const ask = await screen.findByRole("dialog", { name: "Publish the report cards of Class 5?" });
    await user.click(within(ask).getByRole("button", { name: "Publish" }));
    expect(await within(ask).findByText("These marks are still to come: English (1 child).")).toBeInTheDocument();
    expect(screen.queryByText("Published")).not.toBeInTheDocument();
  });
});

describe("the class teacher's remark in the preview", () => {
  const echo: Record<string, Handler> = { "PUT /exams/e1/remarks": (b) => ({ remark: (b as { remark: string }).remark || null }) };

  async function openPreview(initial: ReportState, extra: Record<string, Handler> = {}) {
    const page = openPage(initial, { ...echo, ...extra });
    await page.user.click(within(await bar()).getByRole("button", { name: "Preview report cards" }));
    const dialog = await screen.findByRole("dialog", { name: "Report cards · Class 5" });
    await within(dialog).findByRole("article", { name: "Report card of Asha Verma" });
    return { ...page, dialog };
  }

  it("is written under each child's card, saved for that child, and shows on the card with no second read of the cards", async () => {
    const { user, calls, dialog } = await openPreview(READY);
    const boxes = within(dialog).getAllByRole("textbox", { name: "Class teacher's remark" });
    expect(boxes).toHaveLength(2);
    // Nothing to save until something is written.
    expect(within(dialog).getAllByRole("button", { name: "Save remark" })[0]).toBeDisabled();
    await user.type(boxes[0], "Worked hard this term");
    await user.click(within(dialog).getAllByRole("button", { name: "Save remark" })[0]);
    const asha = within(dialog).getByRole("article", { name: "Report card of Asha Verma" });
    expect(await within(asha).findByText(/Worked hard this term/)).toBeInTheDocument();
    expect(calls.find((c) => c.method === "PUT")).toMatchObject({ path: "/exams/e1/remarks", body: { classId: "c5", sectionId: null, studentId: "a", remark: "Worked hard this term" } });
    // Kabir's card has no remark, and the cards were read once.
    expect(within(within(dialog).getByRole("article", { name: "Report card of Kabir Rao" })).queryByText(/Class teacher's remark:/)).not.toBeInTheDocument();
    expect(calls.filter((c) => c.path.includes("class-report-cards"))).toHaveLength(1);
  });

  it("shows the remark already there, and takes it away when it is written empty", async () => {
    const withRemark = { ...card("a", "Asha Verma"), remark: "Old line" };
    const { user, calls, dialog } = await openPreview(READY, { "GET /exams/e1/class-report-cards": () => ({ report: READY, canRemark: true, items: [withRemark, card("k", "Kabir Rao")] }) });
    const box = within(dialog).getAllByRole("textbox", { name: "Class teacher's remark" })[0];
    expect(box).toHaveValue("Old line");
    await user.clear(box);
    await user.click(within(dialog).getAllByRole("button", { name: "Save remark" })[0]);
    await waitFor(() => expect(calls.find((c) => c.method === "PUT")?.body).toMatchObject({ studentId: "a", remark: "" }));
    await waitFor(() => expect(within(within(dialog).getByRole("article", { name: "Report card of Asha Verma" })).queryByText(/Old line/)).not.toBeInTheDocument());
  });

  it("is not offered to a helper teacher, who only reads", async () => {
    const { dialog } = await openPreview({ ...READY, canPublish: false });
    expect(within(dialog).queryByRole("textbox", { name: "Class teacher's remark" })).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: "Save remark" })).not.toBeInTheDocument();
  });

  it("shows the server's reason next to the box when saving is refused, and keeps what was typed", async () => {
    const refused = new Response(JSON.stringify({ success: false, message: "Only the class teacher writes the remark.", code: "NOT_CLASS_TEACHER" }), { status: 403, headers: { "Content-Type": "application/json" } });
    const { user, dialog } = await openPreview(READY, { "PUT /exams/e1/remarks": () => refused });
    const box = within(dialog).getAllByRole("textbox", { name: "Class teacher's remark" })[0];
    await user.type(box, "Nice");
    await user.click(within(dialog).getAllByRole("button", { name: "Save remark" })[0]);
    expect(await within(dialog).findByText("Only the class teacher writes the remark.")).toBeInTheDocument();
    expect(box).toHaveValue("Nice");
  });
});
