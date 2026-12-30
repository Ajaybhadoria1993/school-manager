import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { fakeApi } from "../../../test/fakeApi";
import { signInAs, signOut } from "../../../test/session";
import ExamTimetablePage from "../ExamTimetable";

/**
 * The reception's Exam timetable (2026-12-07): choose a class, see its exams day by day; nothing to change, no marks. Same day, the owner: "proper
 * time table ka view rakho, aur page par aaun to pehli class selected ho, abhi blank aata hai": it opens on the first class, each exam a date sheet.
 */

const STRUCTURE = {
  academicYear: { id: "y", name: "2026-2027" },
  classes: [
    { id: "c5", name: "Class 5", order: 5, departmentId: null, capacity: 60, sections: [{ id: "c5a", classId: "c5", name: "A" }, { id: "c5b", classId: "c5", name: "B" }] },
    { id: "c6", name: "Class 6", order: 6, departmentId: null, capacity: 30, sections: [{ id: "c6a", classId: "c6", name: "A" }] },
  ],
  departments: [],
  totals: { departments: 0, classes: 2, sections: 3, seats: 90 },
};

const MATHS = { id: "maths", name: "Mathematics" };
const PAPER = { id: "p1", subject: MATHS, date: "2026-09-15", startTime: "09:00", endTime: "10:00", durationMinutes: 60, topic: "Fractions", maxMarks: 50, reportTime: "08:30", held: true, canWrite: true, marked: 2, children: 2, holiday: null };
const HINDI = { ...PAPER, id: "p2", subject: { id: "hindi", name: "Hindi" }, date: "2026-09-16", topic: null, maxMarks: 25, held: false, marked: 0 };
const EXAMS = {
  label: "Class 5A",
  items: [
    { id: "e1", name: "Half-Yearly Exam", type: "half_yearly", typeLabel: "Half-yearly exam", full: true, startDate: "2026-09-14", endDate: "2026-09-30", schoolHours: { start: "08:00", end: "12:30" }, note: null, status: "running", reportBefore: 30, paperCount: 2, classCount: 1, papers: [PAPER, HINDI] },
    { id: "e2", name: "Annual Exam", type: "annual", typeLabel: "Annual exam", full: true, startDate: "2027-03-01", endDate: "2027-03-10", schoolHours: null, note: null, status: "upcoming", paperCount: 0, classCount: 1, papers: [] },
  ],
  week: { from: "2026-09-14", to: "2026-09-20", days: [] },
};

function openPage() {
  signInAs("receptionist", ["timetable.edit"]);
  const calls = fakeApi({
    "GET /academics/structure": () => STRUCTURE,
    "GET /exams/class": (_body, query) => ({ ...EXAMS, label: query.get("classId") === "c6" ? "Class 6" : "Class 5A" }),
  });
  const router = createMemoryRouter([{ path: "/school/exam-timetable", element: <ExamTimetablePage /> }], { initialEntries: ["/school/exam-timetable"] });
  render(
    <Provider store={store}>
      <RouterProvider router={router} />
    </Provider>
  );
  return { calls, user: userEvent.setup() };
}

afterEach(() => {
  cleanup();
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  signOut();
  vi.unstubAllGlobals();
});

describe("Exam timetable: choose a class, look at its exams", () => {
  it("opens on the first class at once (no empty page), each exam a date sheet: No., Day, Date, Subject, Marks, the one time on top", async () => {
    const { calls } = openPage();
    const sheet = await screen.findByRole("table", { name: "Exams of Class 5A" });
    expect(screen.getByRole("button", { name: /class 5a/i })).toBeInTheDocument();
    expect(screen.queryByText("Choose a class to see its exams.")).toBeNull();
    expect(calls.filter((c) => c.path === "/exams/class").map((c) => c.query)).toEqual(["?classId=c5&sectionId=c5a"]);

    expect(within(sheet).getAllByRole("columnheader").map((h) => h.textContent)).toEqual(["No.", "Day", "Date", "Subject", "Marks"]);
    const rows = within(sheet).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell").map((c) => c.textContent))).toEqual([
      ["1", "Tuesday", "15.09.2026", "MathematicsSyllabus", "50"],
      ["2", "Wednesday", "16.09.2026", "Hindi", "25"],
    ]);
    const exam = screen.getByRole("region", { name: "Half-Yearly Exam" });
    expect(within(exam).getByText("Time: 9:00 AM to 10:00 AM · Come by 8:30 AM")).toBeInTheDocument();
    expect(within(exam).getByText("Come 30 minutes before the exam")).toBeInTheDocument();
    // An exam whose papers are not set yet says so.
    expect(within(screen.getByRole("region", { name: "Annual Exam" })).getByText("Timetable not made yet")).toBeInTheDocument();
  });

  it("another class is read when chosen; the only button on the sheet is Syllabus (no marks for the desk)", async () => {
    const { calls, user } = openPage();
    await screen.findByRole("table", { name: "Exams of Class 5A" });
    await user.click(screen.getByRole("button", { name: /class 5a/i }));
    await user.click(await screen.findByRole("option", { name: "Class 6" }));
    const sheet = await screen.findByRole("table", { name: "Exams of Class 6" });
    expect(calls.filter((c) => c.path === "/exams/class").map((c) => c.query)).toEqual(["?classId=c5&sectionId=c5a", "?classId=c6&sectionId=c6a"]);
    const buttons = within(screen.getByRole("region", { name: "Half-Yearly Exam" })).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Syllabus"]);
    await user.click(buttons[0]);
    expect(await screen.findByRole("dialog", { name: "Syllabus: Mathematics" })).toHaveTextContent("Fractions");
    expect(within(sheet).getByText("Mathematics")).toBeInTheDocument();
  });
});
