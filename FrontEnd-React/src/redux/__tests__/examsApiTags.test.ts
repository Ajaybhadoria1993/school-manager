import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { waitFor } from "@testing-library/react";
import store from "../store";
import { allApiSlices } from "../api/apiRoot";
import { examsApi } from "../api/examsApi";
import { clearTokens, setTokens } from "../../utils/auth";
import { fakeApi, type Call } from "../../test/fakeApi";

/**
 * A change to an exam is read again by every screen that shows it (code review, 2026-12-17). A teacher's Exams page and their duties (the exam's days,
 * its papers' times, the room and who is on duty) and a class's list (the chapters) were left on what they had read before, until the cache ran out.
 */

const READS = {
  teacher: "/exams/teacher",
  duties: "/exams/my-duties",
  rooms: "/exams/e1/rooms",
  classExams: "/exams/class",
  results: "/exams/teacher/class-results",
} as const;

/** Reads the screens keep open, so a change they depend on makes them ask again. */
const open = () => {
  const subscribed = [
    examsApi.endpoints.getTeacherExams.initiate(undefined),
    examsApi.endpoints.getMyExamDuties.initiate(),
    examsApi.endpoints.getExamRooms.initiate("e1"),
    examsApi.endpoints.getClassExams.initiate({ classId: "c1", sectionId: null }),
    examsApi.endpoints.getTeacherClassResults.initiate("e1"),
  ].map((start) => store.dispatch(start as never) as unknown as { unsubscribe: () => void });
  return () => subscribed.forEach((s) => s.unsubscribe());
};

const timesAsked = (calls: Call[], path: string) => calls.filter((c) => c.method === "GET" && c.path === path).length;

const HANDLERS = Object.fromEntries(
  [
    ...Object.values(READS).map((p) => `GET ${p}`),
    "POST /exams",
    "PATCH /exams/e1",
    "POST /exams/e1/papers",
    "PATCH /exams/e1/papers/p1",
    "POST /exams/e1/papers/p1/deactivate",
    "POST /exams/e1/papers/p1/reactivate",
    "POST /exams/e1/rooms",
    "PATCH /exams/e1/rooms/r1",
    "DELETE /exams/e1/rooms/r1",
    "PUT /exams/e1/duties",
    "PUT /exams/e1/roll-numbers",
    "PUT /exams/papers/p1/chapters",
    "POST /exams/e1/publish",
    "POST /exams/e1/unpublish",
  ].map((key) => [key, () => ({ items: [] })])
);

/** Each change, and the reads that must be asked again after it. */
const CHANGES: readonly (readonly [string, () => unknown, readonly (keyof typeof READS)[]])[] = [
  ["a new exam", () => examsApi.endpoints.createExam.initiate({ name: "Unit 1" } as never), ["teacher"]],
  ["an exam changed", () => examsApi.endpoints.updateExam.initiate({ id: "e1", name: "Unit 2" }), ["teacher", "duties"]],
  ["papers added", () => examsApi.endpoints.addPapers.initiate({ examId: "e1", classIds: ["c1"], papers: [] }), ["teacher", "duties"]],
  ["a paper changed", () => examsApi.endpoints.updatePaper.initiate({ examId: "e1", paperId: "p1", startTime: "10:00" }), ["teacher", "duties"]],
  ["a paper taken off", () => examsApi.endpoints.setPaperActive.initiate({ examId: "e1", paperId: "p1", active: false }), ["teacher", "duties"]],
  ["a paper brought back", () => examsApi.endpoints.setPaperActive.initiate({ examId: "e1", paperId: "p1", active: true }), ["teacher", "duties", "classExams"]],
  ["a room added", () => examsApi.endpoints.addExamRoom.initiate({ examId: "e1", room: "R1", classId: "c1", sectionId: null, fromRoll: 1, toRoll: 5 }), ["teacher", "duties"]],
  ["a room changed", () => examsApi.endpoints.updateExamRoom.initiate({ examId: "e1", roomId: "r1", room: "R2", classId: "c1", sectionId: null, fromRoll: 1, toRoll: 5 }), ["teacher", "duties"]],
  ["a room taken away", () => examsApi.endpoints.deleteExamRoom.initiate({ examId: "e1", roomId: "r1" }), ["teacher", "duties"]],
  ["a duty given", () => examsApi.endpoints.saveExamDuty.initiate({ examId: "e1", room: "R1", teacherIds: ["t1"] }), ["teacher", "duties", "rooms"]],
  ["roll numbers saved", () => examsApi.endpoints.saveRollNumbers.initiate({ examId: "e1", rows: [{ studentId: "s1", rollNumber: 1 }] }), ["teacher", "duties", "rooms"]],
  // The class teacher's marksheet shows where a class's report cards stand (2026-12-17).
  ["report cards published", () => examsApi.endpoints.setReportsPublished.initiate({ examId: "e1", classId: "c1", sectionId: null, published: true }), ["results"]],
  ["report cards taken back", () => examsApi.endpoints.setReportsPublished.initiate({ examId: "e1", classId: "c1", sectionId: null, published: false }), ["results"]],
  ["chapters written", () => examsApi.endpoints.writeExamChapters.initiate({ paperId: "p1", classId: "c1", text: "Ch 1" }), ["teacher", "classExams"]],
];

const forgetEverything = () => {
  for (const api of allApiSlices) store.dispatch(api.util.resetApiState());
};
beforeEach(() => {
  setTokens("token-1", "refresh-1");
  forgetEverything();
});
afterEach(() => {
  vi.unstubAllGlobals();
  clearTokens();
  forgetEverything();
});

describe("what a change to an exam makes the screens read again", () => {
  it.each(CHANGES)("%s", async (_name, start, again) => {
    const calls = fakeApi(HANDLERS);
    const close = open();
    await waitFor(() => expect(Object.values(READS).every((p) => timesAsked(calls, p) === 1)).toBe(true));
    await store.dispatch(start() as never);
    for (const read of again) await waitFor(() => expect(timesAsked(calls, READS[read]), READS[read]).toBe(2));
    close();
  });
});
