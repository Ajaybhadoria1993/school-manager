import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { RouterProvider, createMemoryRouter } from "react-router";
import { ToastProvider } from "../../../components/ui/toast-context";
import { allApiSlices } from "../../../redux/api/apiRoot";
import store from "../../../redux/store";
import { sessionStarted, signedOut } from "../../../redux/slices/authSlice";
import type { AcademicYear, Promotion, PromotionStatus, UserRole } from "../../../types";
import { fakeApi, type Call, type Handler } from "../../../test/fakeApi";
import PromotionPage from "../Promotion";

const year = (id: string, name: string, status: AcademicYear["status"]): AcademicYear => ({ id, name, startDate: "2026-04-01", endDate: "2027-03-31", status, activatedAt: null });
const YEARS = [year("y3", "2027-2028", "pending"), year("y2", "2026-2027", "active")];

const place = (classId: string, className: string, sectionName: string | null) => ({ classId, className, sectionId: sectionName ? `${classId}-${sectionName}` : null, sectionName, sectionCount: classId === "c5" ? 2 : sectionName ? 1 : 0 });
const base = (status: PromotionStatus): Promotion => ({
  id: "p1",
  status,
  fromYear: { id: "y2", name: "2026-2027" },
  toYear: { id: "y3", name: "2027-2028" },
  summary: { total: 3, promote: 2, retain: 0, leave: 1 },
  createdBy: { name: "Dev Patel", role: "principal" },
  createdAt: "2026-10-26T10:00:00.000Z",
  submitted: status === "draft" ? null : { by: { name: "Dev Patel", role: "principal" }, at: "2026-10-26T11:00:00.000Z" },
  decision: null,
  appliedAt: null,
  entries: [
    { studentId: "s1", name: "Asha Verma", admissionNumber: "ADM-2026-0001", from: place("c5", "Class 5", "A"), outcome: "promote", to: place("c6", "Class 6", "A") },
    { studentId: "s2", name: "Bina Rao", admissionNumber: "ADM-2026-0002", from: place("c5", "Class 5", "B"), outcome: "promote", to: place("c6", "Class 6", "A") },
    { studentId: "s3", name: "Chitra Joshi", admissionNumber: "ADM-2026-0003", from: place("c6", "Class 6", "A"), outcome: "leave", to: null },
  ],
  targets: [
    { classId: "c5", className: "Class 5", rank: 5, sections: [{ id: "c5-A", name: "A", capacity: 40 }, { id: "c5-B", name: "B", capacity: 40 }] },
    { classId: "c6", className: "Class 6", rank: 6, sections: [{ id: "c6-A", name: "A", capacity: 40 }], last: true },
  ],
});

function openPage(promotion: Promotion | null, role: UserRole = "school_admin", extra: Record<string, Handler> = {}, years: AcademicYear[] = YEARS) {
  store.dispatch(sessionStarted({ user: { id: "u1", name: "Meena Singh", email: "m@school.example", username: null, role, tenantId: "t1", emailVerifiedAt: null }, tenant: null }));
  const calls = fakeApi({ "GET /academics/academic-years": () => years, "GET /students/promotions": () => promotion, "GET /students/promotions/pending": () => ({ year: null, items: [] }), ...extra });
  const router = createMemoryRouter([{ path: "/school/promotion", element: <PromotionPage /> }, { path: "/school/academic-years", element: <p>The years</p> }], { initialEntries: ["/school/promotion"] });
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
  store.dispatch(signedOut());
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
  vi.unstubAllGlobals();
});

const posts = (calls: Call[], path: string) => calls.filter((c) => c.method === "POST" && c.path === path);
const patches = (calls: Call[]) => calls.filter((c) => c.method === "PATCH");
const outcome = (name: string, label: "Promote" | "Stay" | "Pending" | "Leave") => screen.getByRole("button", { name: `${name}: ${label}` });
const pickIn = async (user: ReturnType<typeof userEvent.setup>, id: string, option: string) => {
  await user.click(document.getElementById(id)!);
  await user.click(await screen.findByRole("option", { name: option }));
};
const rejectedBody = (message: string, code: string) => () => new Response(JSON.stringify({ success: false, message, code }), { status: 409, headers: { "Content-Type": "application/json" } });

describe("Promotion: before the list", () => {
  it("with no next year yet, offers the list all the same: the next year is made with it", async () => {
    let years = [YEARS[1]];
    let list: Promotion | null = null;
    const { calls, user } = openPage(null, "principal", {
      "GET /academics/academic-years": () => years,
      "GET /students/promotions": () => list,
      "POST /students/promotions": () => {
        years = YEARS;
        list = base("draft");
        return list;
      },
    });
    await user.click(await screen.findByRole("button", { name: "Make the promotion list" }));
    await waitFor(() => expect(posts(calls, "/students/promotions")).toHaveLength(1));
    expect(posts(calls, "/students/promotions")[0].body).toEqual({});
    expect(await screen.findByRole("region", { name: "Class 5" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Make the next year" })).not.toBeInTheDocument();
  });

  it("with a next year and no list, offers to make it, with a suggestion for every student", async () => {
    const { calls, user } = openPage(null, "principal", { "POST /students/promotions": () => base("draft") });
    await user.click(await screen.findByRole("button", { name: "Make the promotion list" }));
    await waitFor(() => expect(posts(calls, "/students/promotions")).toHaveLength(1));
    expect(posts(calls, "/students/promotions")[0].body).toEqual({});
  });
});

describe("Promotion: the draft list", () => {
  it("shows each class with its students, what happens to each, and where they go", async () => {
    openPage(base("draft"));
    expect(await screen.findByRole("heading", { name: "Promote 2026-2027 to 2027-2028", level: 1 })).toBeInTheDocument();
    const five = await screen.findByRole("region", { name: "Class 5" });
    expect(five).toHaveTextContent("2 students");
    const row = within(five).getByText("Asha Verma").closest("tr")!;
    expect(row).toHaveTextContent("A");
    expect(row).toHaveTextContent("Class 6");
    expect(outcome("Asha Verma", "Promote")).toHaveAttribute("aria-pressed", "true");
    const six = screen.getByRole("region", { name: "Class 6" });
    expect(within(six).getByText("Chitra Joshi").closest("tr")).toHaveTextContent("Leaves the school");
    expect(outcome("Chitra Joshi", "Leave")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/2 go on · 0 stay · 1 leaving/)).toBeInTheDocument();
  });

  it("changes are saved by Save changes, as one request with only what changed; the list cannot be sent before", async () => {
    let now = base("draft");
    const { calls, user } = openPage(now, "receptionist", {
      "GET /students/promotions": () => now,
      "PATCH /students/promotions/p1": () => {
        now = { ...now, entries: now.entries.map((e) => (e.studentId === "s1" ? { ...e, outcome: "leave" as const, to: null } : e.studentId === "s3" ? { ...e, outcome: "retain" as const, to: place("c6", "Class 6", "A") } : e)) };
        return now;
      },
    });
    await screen.findByRole("region", { name: "Class 5" });
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await user.click(outcome("Chitra Joshi", "Stay"));
    await user.click(outcome("Asha Verma", "Leave"));
    expect(screen.getByRole("button", { name: "Save changes (2)" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Send for approval" })).toBeDisabled();
    expect(patches(calls)).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Save changes (2)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ entries: [{ studentId: "s3", outcome: "retain" }, { studentId: "s1", outcome: "leave" }] });
    await waitFor(() => expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "Send for approval" })).toBeEnabled();
  });

  it("putting a change back as it was is no change", async () => {
    const { user } = openPage(base("draft"));
    await screen.findByRole("region", { name: "Class 5" });
    await user.click(outcome("Asha Verma", "Leave"));
    expect(screen.getByRole("button", { name: "Save changes (1)" })).toBeEnabled();
    await user.click(outcome("Asha Verma", "Promote"));
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("a class can be sent to another class as a whole (one choice, every student of it)", async () => {
    const p = base("draft");
    const { calls, user } = openPage({ ...p, targets: [...p.targets, { classId: "c7", className: "Class 7", rank: 7, sections: [], last: true }] });
    await screen.findByRole("region", { name: "Class 5" });
    await pickIn(user, "goes-to-c5", "Class 7");
    // Class 6 is left out: asked first.
    await user.click(await screen.findByRole("button", { name: "Send them to Class 7" }));
    await user.click(await screen.findByRole("button", { name: "Save changes (2)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({
      entries: [
        { studentId: "s1", outcome: "promote", classId: "c7" },
        { studentId: "s2", outcome: "promote", classId: "c7" },
      ],
    });
  });

  it("sending a class to itself is asked about first, and is Stay (2026-12-29)", async () => {
    const { calls, user } = openPage(base("draft"));
    await screen.findByRole("region", { name: "Class 5" });
    await pickIn(user, "goes-to-c5", "Class 5");
    const dialog = await screen.findByRole("dialog", { name: "Keep all of Class 5 in the same class?" });
    await user.click(within(dialog).getByRole("button", { name: "All stay" }));
    await user.click(await screen.findByRole("button", { name: "Save changes (2)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ entries: [{ studentId: "s1", outcome: "retain" }, { studentId: "s2", outcome: "retain" }] });
  });

  it("a whole class can stay, or nobody of it continues", async () => {
    const { calls, user } = openPage(base("draft"));
    const five = await screen.findByRole("region", { name: "Class 5" });
    await user.click(within(five).getByRole("button", { name: "All stay in Class 5" }));
    await user.click(screen.getByRole("button", { name: "Save changes (2)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ entries: [{ studentId: "s1", outcome: "retain" }, { studentId: "s2", outcome: "retain" }] });
  });

  it("Discard puts everything back as saved", async () => {
    const { user } = openPage(base("draft"));
    await screen.findByRole("region", { name: "Class 5" });
    await user.click(outcome("Asha Verma", "Leave"));
    await user.click(screen.getByRole("button", { name: "Discard changes" }));
    expect(outcome("Asha Verma", "Promote")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("Send for approval is one request, and a refusal is said", async () => {
    const { calls, user } = openPage(base("draft"), "receptionist", { "POST /students/promotions/p1/submit": rejectedBody("2 students have no class or section in 2027-2028 yet: Asha Verma.", "PROMOTION_INCOMPLETE") });
    await user.click(await screen.findByRole("button", { name: "Send for approval" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/submit")).toHaveLength(1));
    expect(await screen.findByText(/2 students have no class or section/)).toBeInTheDocument();
  });

  it("shows why a list was sent back, from the admin", async () => {
    openPage({ ...base("draft"), decision: { outcome: "rejected", by: { name: "Meena Singh", role: "school_admin" }, at: "2026-10-27T09:00:00.000Z", note: "Keep Bina in Class 5" } }, "principal");
    expect(await screen.findByText(/Sent back by Meena Singh/)).toBeInTheDocument();
    expect(screen.getByText(/Keep Bina in Class 5/)).toBeInTheDocument();
  });

  it("cancelling the list asks first", async () => {
    const { calls, user } = openPage(base("draft"));
    await user.click(await screen.findByRole("button", { name: "Cancel the list" }));
    const dialog = await screen.findByRole("dialog", { name: "Cancel this promotion list?" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(posts(calls, "/students/promotions/p1/cancel")).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Cancel the list" }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Cancel the list" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/cancel")).toHaveLength(1));
  });
});

describe("Promotion: the school admin's approval", () => {
  it("the school admin promotes a draft in one step: no sending it to themselves", async () => {
    const { calls, user } = openPage(base("draft"), "school_admin", { "POST /students/promotions/p1/approve": () => base("approved") });
    await user.click(await screen.findByRole("button", { name: "Promote" }));
    expect(screen.queryByRole("button", { name: "Send for approval" })).not.toBeInTheDocument();
    const dialog = await screen.findByRole("dialog", { name: "Promote the students?" });
    expect(dialog).toHaveTextContent("1 Apr 2026");
    await user.click(within(dialog).getByRole("button", { name: "Promote" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/approve")).toHaveLength(1));
  });

  it("one who only prepares sees that the list waits and cannot approve", async () => {
    openPage(base("submitted"), "receptionist");
    expect(await screen.findByText(/Waiting for the school admin to approve/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send back" })).not.toBeInTheDocument();
    // The students cannot be changed now.
    expect(screen.queryByRole("button", { name: "Asha Verma: Leave" })).not.toBeInTheDocument();
  });

  it("the principal, who has full access, does not approve; the school admin does (2026-12-22)", async () => {
    openPage(base("submitted"), "principal");
    expect(await screen.findByText("Waiting for the school admin to approve. Nothing can be changed until they decide.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("the school admin approves after a question", async () => {
    const { calls, user } = openPage(base("submitted"), "school_admin", { "POST /students/promotions/p1/approve": () => base("approved") });
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog", { name: "Approve the promotion?" });
    expect(dialog).toHaveTextContent("a place in 2027-2028");
    await user.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/approve")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/p1/approve")[0].body).toEqual({});
  });

  it("says which class gets more seats: seats do not stop it (2026-12-29)", async () => {
    const p = base("submitted");
    const { user } = openPage({ ...p, targets: [p.targets[0], { ...p.targets[1], sections: [{ id: "c6-A", name: "A", capacity: 1 }] }] });
    await user.click(await screen.findByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("dialog", { name: "Approve the promotion?" })).toHaveTextContent("Class 6 from 1 to 2");
  });

  it("sending back carries the admin's note", async () => {
    const { calls, user } = openPage(base("submitted"), "school_admin", { "POST /students/promotions/p1/reject": () => base("draft") });
    await user.click(await screen.findByRole("button", { name: "Send back" }));
    const dialog = await screen.findByRole("dialog", { name: "Send the list back?" });
    await user.type(within(dialog).getByRole("textbox", { name: /Note/ }), "Keep Bina in Class 5");
    await user.click(within(dialog).getByRole("button", { name: "Send back" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/reject")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/p1/reject")[0].body).toEqual({ note: "Keep Bina in Class 5" });
  });

  it("an approved list says when the students move up", async () => {
    openPage({ ...base("approved"), decision: { outcome: "approved", by: { name: "Meena Singh", role: "school_admin" }, at: "2026-10-27T09:00:00.000Z", note: null } });
    expect(await screen.findByText(/Approved by Meena Singh/)).toBeInTheDocument();
    expect(screen.getByText(/move to their new classes on 1 Apr 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Asha Verma: Leave" })).not.toBeInTheDocument();
  });
});

const withResults = (): Promotion => {
  const p = base("draft");
  return {
    ...p,
    exams: [{ id: "ex1", name: "Annual Exam" }],
    resultExam: null,
    passPercent: 33,
    entries: p.entries.map((e) => ({ ...e, result: null })),
  };
};
const checked = (): Promotion => {
  const p = withResults();
  const result = (percent: number, failed: string[] = [], incomplete = false) => ({ percent, failed, incomplete, from: "exam" as const });
  return {
    ...p,
    resultExam: { id: "ex1", name: "Annual Exam" },
    summary: { total: 3, promote: 1, retain: 1, pending: 0, leave: 1 },
    entries: [
      { ...p.entries[0], result: result(85) },
      { ...p.entries[1], outcome: "retain", to: place("c5", "Class 5", "B"), result: result(58, ["Mathematics"]) },
      { ...p.entries[2], result: result(40, [], true) },
    ],
  };
};
const percentBox = (name: string) => screen.getByRole("spinbutton", { name: `${name}: percent` });

describe("Promotion: results", () => {
  it("reads them from the exam chosen with the pass percent, and shows each percent and the subjects failed", async () => {
    let now = withResults();
    const { calls, user } = openPage(now, "school_admin", {
      "GET /students/promotions": () => now,
      "POST /students/promotions/p1/results": () => (now = checked()),
    });
    await screen.findByRole("region", { name: "Class 5" });
    expect(screen.getByRole("button", { name: "Check results" })).toBeDisabled();
    await pickIn(user, "result-exam", "Annual Exam");
    const pass = screen.getByRole("spinbutton", { name: "Pass %" });
    expect(pass).toHaveValue(33);
    await user.clear(pass);
    await user.type(pass, "40");
    await user.click(screen.getByRole("button", { name: "Check results" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/results")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/p1/results")[0].body).toEqual({ examId: "ex1", passPercent: 40 });

    await waitFor(() => expect(percentBox("Asha Verma")).toHaveValue(85));
    const bina = percentBox("Bina Rao").closest("tr")!;
    expect(bina).toHaveTextContent("Fail: Mathematics");
    expect(outcome("Bina Rao", "Stay")).toHaveAttribute("aria-pressed", "true");
    expect(percentBox("Chitra Joshi").closest("tr")).toHaveTextContent("Marks incomplete");
  });

  it("a failed student can still be sent on", async () => {
    const { calls, user } = openPage(checked());
    await screen.findByRole("region", { name: "Class 5" });
    await user.click(outcome("Bina Rao", "Promote"));
    await user.click(screen.getByRole("button", { name: "Save changes (1)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ entries: [{ studentId: "s2", outcome: "promote" }] });
  });

  it("a percent typed by hand decides: under the pass percent stays, else goes on (the last class leaves)", async () => {
    const { calls, user } = openPage(withResults());
    await screen.findByRole("region", { name: "Class 5" });
    await user.type(percentBox("Asha Verma"), "20");
    expect(outcome("Asha Verma", "Stay")).toHaveAttribute("aria-pressed", "true");
    await user.type(percentBox("Bina Rao"), "75");
    expect(outcome("Bina Rao", "Promote")).toHaveAttribute("aria-pressed", "true");
    await user.type(percentBox("Chitra Joshi"), "75");
    expect(outcome("Chitra Joshi", "Leave")).toHaveAttribute("aria-pressed", "true");
    // Unsaved words are not lost to a reading of the exam: it waits for Save.
    expect(screen.getByRole("button", { name: "Check results" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Save changes (3)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({
      entries: [
        { studentId: "s1", outcome: "retain", percent: 20 },
        { studentId: "s2", outcome: "promote", percent: 75 },
        { studentId: "s3", outcome: "leave", percent: 75 },
      ],
    });
  });

  it("a student, or a whole class, can wait for the result", async () => {
    const { calls, user } = openPage(withResults());
    const five = await screen.findByRole("region", { name: "Class 5" });
    await user.click(within(five).getByRole("button", { name: "All result pending" }));
    expect(outcome("Asha Verma", "Pending")).toHaveAttribute("aria-pressed", "true");
    expect(percentBox("Asha Verma").closest("tr")).toHaveTextContent("Stays in Class 5 until the result");
    expect(screen.getByText(/2 result pending/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save changes (2)" }));
    await waitFor(() => expect(patches(calls)).toHaveLength(1));
    expect(patches(calls)[0].body).toEqual({ entries: [{ studentId: "s1", outcome: "pending" }, { studentId: "s2", outcome: "pending" }] });
  });
});

const waitingList = (items: unknown[]) => ({ year: { id: "y3", name: "2027-2028" }, items });
const WAITING = { batchId: "p1", studentId: "s1", name: "Asha Verma", admissionNumber: "ADM-2026-0001", classId: "c10", className: "Class 10", sectionName: "A", nextClassName: "Class 11", choices: [], percent: null };
const SECOND = { ...WAITING, studentId: "s2", name: "Bina Rao", admissionNumber: "ADM-2026-0002" };

describe("Promotion: who is not promoted yet when the new year has started", () => {
  const card = () => screen.findByRole("region", { name: "Not promoted yet" });

  it("lists who waits class by class, and the school admin promotes one with the percent", async () => {
    let items = [WAITING];
    const { calls, user } = openPage(null, "school_admin", {
      "GET /students/promotions/pending": () => waitingList(items),
      "POST /students/promotions/p1/pending/s1": () => {
        items = [];
        return waitingList([]);
      },
    });
    const box = await card();
    expect(within(box).getByRole("group", { name: "Class 10" })).toHaveTextContent("Asha Verma");
    await user.type(within(box).getByRole("spinbutton", { name: "Asha Verma: percent" }), "72");
    await user.click(within(box).getByRole("button", { name: "Asha Verma: Promote" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/pending/s1")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/p1/pending/s1")[0].body).toEqual({ passed: true, percent: 72 });
    await waitFor(() => expect(screen.queryByRole("region", { name: "Not promoted yet" })).not.toBeInTheDocument());
    // The answer is the new list: it is not read again.
    expect(calls.filter((c) => c.path === "/students/promotions/pending")).toHaveLength(1);
  });

  it("a whole class goes up with one button, asked about first", async () => {
    const { calls, user } = openPage(null, "school_admin", {
      "GET /students/promotions/pending": () => waitingList([WAITING, SECOND]),
      "POST /students/promotions/pending/promote": () => waitingList([]),
    });
    await user.click(within(await card()).getByRole("button", { name: "Promote all of Class 10" }));
    await user.click(within(await screen.findByRole("dialog", { name: "Promote all of Class 10?" })).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts(calls, "/students/promotions/pending/promote")).toHaveLength(0);
    await user.click(within(await card()).getByRole("button", { name: "Promote all of Class 10" }));
    await user.click(await screen.findByRole("button", { name: "Promote 2 students" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/pending/promote")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/pending/promote")[0].body).toEqual({ classId: "c10" });
  });

  it("with streams above, the class is chosen first, for one or for all", async () => {
    const choices = [{ classId: "c11s", className: "Class 11 Science" }, { classId: "c11c", className: "Class 11 Commerce" }];
    const { calls, user } = openPage(null, "school_admin", {
      "GET /students/promotions/pending": () => waitingList([{ ...WAITING, choices }]),
      "POST /students/promotions/p1/pending/s1": () => waitingList([{ ...WAITING, choices }]),
      "POST /students/promotions/pending/promote": () => waitingList([]),
    });
    const box = await card();
    expect(within(box).getByRole("button", { name: "Asha Verma: Promote" })).toBeDisabled();
    expect(within(box).getByRole("button", { name: "Promote all of Class 10" })).toBeDisabled();
    expect(within(box).getByRole("button", { name: "Asha Verma: Stay" })).toBeEnabled();
    await pickIn(user, "moves-to-s1", "Class 11 Commerce");
    await user.click(within(box).getByRole("button", { name: "Asha Verma: Promote" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/p1/pending/s1")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/p1/pending/s1")[0].body).toEqual({ passed: true, classId: "c11c" });
    await pickIn(user, "all-move-to-c10", "Class 11 Science");
    await user.click(within(box).getByRole("button", { name: "Promote all of Class 10" }));
    expect(await screen.findByRole("dialog", { name: "Promote all of Class 10?" })).toHaveTextContent("moves to Class 11 Science now");
    await user.click(screen.getByRole("button", { name: "Promote 1 student" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/pending/promote")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/pending/promote")[0].body).toEqual({ classId: "c10", toClassId: "c11s" });
  });

  it("the last class is not sent up: who passed leaves, asked about first", async () => {
    const { calls, user } = openPage(null, "school_admin", {
      "GET /students/promotions/pending": () => waitingList([{ ...WAITING, nextClassName: null }]),
      "POST /students/promotions/pending/promote": () => waitingList([]),
    });
    const box = await card();
    expect(within(box).queryByRole("button", { name: /Promote all/ })).not.toBeInTheDocument();
    expect(within(box).getByRole("button", { name: "Asha Verma: Passed" })).toBeEnabled();
    await user.click(within(box).getByRole("button", { name: "All of Class 10 passed" }));
    const dialog = await screen.findByRole("dialog", { name: "All of Class 10 passed?" });
    expect(posts(calls, "/students/promotions/pending/promote")).toHaveLength(0);
    await user.click(within(dialog).getByRole("button", { name: "All passed" }));
    await waitFor(() => expect(posts(calls, "/students/promotions/pending/promote")).toHaveLength(1));
    expect(posts(calls, "/students/promotions/pending/promote")[0].body).toEqual({ classId: "c10", passedOut: true });
  });

  it("one who only prepares sees who waits but cannot promote them", async () => {
    openPage(null, "receptionist", { "GET /students/promotions/pending": () => waitingList([WAITING]) });
    expect(within(await card()).queryByRole("button")).not.toBeInTheDocument();
  });
});
