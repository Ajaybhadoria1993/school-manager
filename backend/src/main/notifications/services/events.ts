import type { Types } from "mongoose";
import { clock12 } from "../../exams/services/text";
import { Audience, type UnitRef } from "./audience";
import { NotificationService, type Message } from "./notification.service";

/**
 * What each happening says, and to whom (docs/notifications.md). Every function here returns at once: the people are looked up and told
 * after the action's answer has gone (NotificationService.later). The people who run the school hear of everything; the one who did it
 * hears nothing of it.
 */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-11-04" -> "4 Nov". */
export const shortDay = (day: string) => `${Number(day.slice(8, 10))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
/** "8 Nov", or "8 Nov to 10 Nov". */
export const dayRange = (from: string, to: string) => (to && to !== from ? `${shortDay(from)} to ${shortDay(to)}` : shortDay(from));
const joined = (...parts: (string | null | undefined)[]) => parts.filter((p) => p && p.trim() !== "").join(" · ");

/** A class's (or section's) work page, on one of its tabs; `date`: the day it is about, which the app opens. */
export function classWorkLink(unit: UnitRef, tab?: "attendance" | "diary" | "tests" | "exams", date?: string) {
  const query = [unit.sectionId ? `section=${unit.sectionId}` : null, tab ? `tab=${tab}` : null, date ? `date=${date}` : null].filter(Boolean).join("&");
  return `/class-work/${unit.classId}${query ? `?${query}` : ""}`;
}
/** A teacher's CW & Homework on a day. */
export const diaryLink = (date: string) => `/class-diary?date=${date}`;
/** A person's home on a day (2026-12-30): a teacher's shows the periods of that day, and the app opens My periods on it. */
const homeOn = (date: string) => `/dashboard?date=${date}`;
/** The same page for a note about one of its children: `student` says which, and the app opens that child's feedback. */
const childNoteLink = (unit: UnitRef, studentId: string) => {
  const page = classWorkLink(unit);
  return `${page}${page.includes("?") ? "&" : "?"}student=${studentId}`;
};
/** The school's page of a class. */
const schoolClassLink = (unit: UnitRef) => `/school-class/${unit.classId}`;
const childLink = (childId: string) => `/my-children/${childId}`;

/** The same words for the class's own teacher (when somebody else does it) and for the school (2026-12-09: a teacher's class test is told to both). */
async function staffOf(tenantId: string, unit: UnitRef, words: Omit<Message, "to" | "childId">): Promise<Message[]> {
  return [
    { ...words, to: await Audience.classTeachersOf(tenantId, unit) },
    { ...words, to: "admins" },
  ];
}

type Unit = UnitRef & { label: string };
type UnitWithYear = Unit & { yearId: Types.ObjectId };
type NamedClass = { id: string; name: string };

/** What an exam is, in words for the bell: its name, days and the school's hours (already worded: "School 8:00 AM to 12:30 PM"). */
export interface ExamFacts {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  hours: string | null;
}

const joinNames = (names: string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);

/** "Mathematics 15 Mar · English 17 Mar", the first four, then "and 2 more". */
function papersLine(papers: { subjectName: string; date: string }[]): string {
  const shown = papers.slice(0, 4).map((p) => `${p.subjectName} ${shortDay(p.date)}`);
  return joined(...shown, papers.length > 4 ? `and ${papers.length - 4} more` : null);
}

/** The children (with their parents) and the teachers of these classes this year. */
async function audienceOf(tenantId: string, yearId: Types.ObjectId, classes: NamedClass[]) {
  if (classes.length === 0) return { children: [] as Awaited<ReturnType<typeof Audience.childrenOfClasses>>, teachers: new Map<string, UnitRef[]>() };
  const ids = classes.map((c) => c.id);
  const [children, teachers] = await Promise.all([Audience.childrenOfClasses(tenantId, yearId, ids), Audience.teachersOfClasses(tenantId, yearId, ids)]);
  return { children, teachers };
}

/** One message for each teacher, naming their classes among these ones (in the school's order) and opening the first one's exams. */
function teacherMessages(teachers: Map<string, UnitRef[]>, classes: NamedClass[], words: (classNames: string) => Omit<Message, "to" | "childId" | "link">): Message[] {
  return [...teachers.entries()].map(([login, units]) => {
    const names = classes.filter((c) => units.some((u) => u.classId === c.id)).map((c) => c.name);
    return { ...words(joinNames(names)), to: [login], link: classWorkLink(units[0], "exams") };
  });
}

/** Scheduled or changed: the school first (it opens the exam's page), then everyone else (their home). */
async function examForEveryone(tenantId: string, kind: "exam.scheduled" | "exam.changed", title: string, exam: ExamFacts): Promise<Message[]> {
  const body = joined(dayRange(exam.startDate, exam.endDate), exam.hours);
  return [
    { kind, title, body, link: `/school/exams/${exam.id}`, to: "admins" },
    { kind, title, body, link: "/dashboard", to: await Audience.everyone(tenantId) },
  ];
}

/** One message per child for that child's parents. */
function toParents(children: { id: string; parents: string[] }[], words: (childId: string) => Omit<Message, "to" | "childId" | "link">): Message[] {
  return children.filter((c) => c.parents.length > 0).map((c) => ({ ...words(c.id), to: c.parents, childId: c.id, link: childLink(c.id) }));
}

// ---- Leave ---------------------------------------------------------------------------------------------------------------------------

/** The school's Leave page (2026-12-30: one page), open on the teachers' or the staff's requests; the children's are its first tab. */
const leavePage = (kind: "teacher" | "staff") => (kind === "teacher" ? "/leaves?tab=teachers" : "/leaves?tab=staff");

/** One leave nobody answered, as its reminder says it: whose, and the rest (their class or role, the days, the reason). */
interface WaitingLeave {
  name: string;
  line: string[];
}
/** "Leave tomorrow, not answered: Meena Singh" with its days and reason, or "3 teacher leaves tomorrow are not answered" with the names. */
function waitingWords(leaves: WaitingLeave[], whose: "student" | "teacher" | "staff", when: "today" | "tomorrow"): { title: string; body: string } {
  if (leaves.length === 1) return { title: `Leave ${when}, not answered: ${leaves[0].name}`, body: joined(...leaves[0].line) };
  const names = leaves.map((l) => l.name);
  return { title: `${leaves.length} ${whose} leaves ${when} are not answered`, body: joinNames(names.length > 9 ? [...names.slice(0, 8), `${names.length - 8} more`] : names) };
}

interface LeaveFacts {
  student: { id: string; name: string };
  label: string;
  fromDate: string;
  toDate: string;
  reason: string;
  note?: string | null;
}

export const Notify = {
  /** The super admin answered the school's request for a new attendance QR. */
  qrRequestDecided(tenantId: string, approved: boolean) {
    NotificationService.later(tenantId, null, async () => [
      {
        to: "admins",
        kind: "attendance.qr",
        title: approved ? "New attendance QR code is ready" : "New attendance QR code was not approved",
        body: approved ? "The old printed QR code no longer works. Print the new one and put it up." : "Your old QR code keeps working.",
        link: "/attendance/qr",
      },
    ]);
  },

  /** A parent asked for leave: the class teacher (who answers it), the school, and the staff who may answer it. */
  leaveApplied(tenantId: string, actorId: string, leave: LeaveFacts, unit: UnitRef | null) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "leave.applied" as const, title: `Leave request: ${leave.student.name}`, body: joined(leave.label, dayRange(leave.fromDate, leave.toDate), leave.reason), link: "/leaves" };
      return [{ ...words, to: unit ? await Audience.classTeachersOf(tenantId, unit) : [] }, { ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "leaves.decide") }];
    });
  },

  /** A parent took back a leave still waiting. */
  leaveCancelled(tenantId: string, actorId: string, leave: LeaveFacts, unit: UnitRef | null) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "leave.cancelled" as const, title: `Leave taken back: ${leave.student.name}`, body: joined(leave.label, dayRange(leave.fromDate, leave.toDate)), link: "/leaves" };
      return [{ ...words, to: unit ? await Audience.classTeachersOf(tenantId, unit) : [] }, { ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "leaves.decide") }];
    });
  },

  /** Children's leaves nobody answered, about to begin: the school and the staff who may answer hear of all, each class teacher of their own classes'. */
  leavesWaiting(tenantId: string, when: "today" | "tomorrow", leaves: (WaitingLeave & { unit: UnitRef | null })[]) {
    if (leaves.length === 0) return;
    NotificationService.later(tenantId, null, async () => {
      const words = (some: WaitingLeave[]) => ({ kind: "leave.waiting" as const, ...waitingWords(some, "student", when), link: "/leaves" });
      const ofTeacher = new Map<string, WaitingLeave[]>();
      for (const leave of leaves) {
        for (const login of leave.unit ? await Audience.classTeachersOf(tenantId, leave.unit) : []) ofTeacher.set(login, [...(ofTeacher.get(login) ?? []), leave]);
      }
      // A class teacher who may answer every class's is told of all, so these come first.
      return [
        { ...words(leaves), to: "admins" },
        { ...words(leaves), to: await Audience.staffAllowed(tenantId, "leaves.decide") },
        ...[...ofTeacher].map(([login, some]): Message => ({ ...words(some), to: [login] })),
      ];
    });
  },

  /** A leave was answered: the child's parents, then the class teacher and the school (whoever of them did not answer it). */
  leaveDecided(tenantId: string, actorId: string, leave: LeaveFacts, unit: UnitRef | null, status: "approved" | "declined", decider: string) {
    NotificationService.later(tenantId, actorId, async () => {
      const parents = await Audience.parentsOf(tenantId, [leave.student.id]);
      const range = dayRange(leave.fromDate, leave.toDate);
      const staff = { kind: "leave.decided" as const, title: `${decider} ${status} ${leave.student.name}'s leave`, body: joined(leave.label, range), link: "/leaves" };
      return [
        ...toParents([{ id: leave.student.id, parents: parents.get(leave.student.id) ?? [] }], () => ({
          kind: "leave.decided",
          title: `Leave ${status}: ${leave.student.name}`,
          body: joined(range, `by ${decider}`, leave.note),
        })),
        { ...staff, to: unit ? await Audience.classTeachersOf(tenantId, unit) : [] },
        { ...staff, to: "admins" },
        { ...staff, to: await Audience.staffAllowed(tenantId, "leaves.decide") },
      ];
    });
  },

  // ---- Attendance --------------------------------------------------------------------------------------------------------------------

  /**
   * A day's attendance was saved: the class teacher and the school get the counts; a parent hears when their child was marked absent,
   * late or half day (only when that mark is new, so saving the day again says nothing more).
   */
  attendanceSaved(
    tenantId: string,
    actorId: string,
    facts: { unit: Unit; date: string; counts: { present: number; absent: number; late: number; half_day: number; leave: number }; by: string; marked: { id: string; name: string; status: "absent" | "late" | "half_day"; periods?: number; reason?: string | null }[] }
  ) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, date, counts } = facts;
      const parents = await Audience.parentsOf(tenantId, facts.marked.map((m) => m.id));
      const nameOf = new Map(facts.marked.map((m) => [m.id, m]));
      const staff = {
        kind: "attendance.saved" as const,
        title: `Attendance of ${unit.label}`,
        body: joined(shortDay(date), `${counts.present} present, ${counts.absent} absent, ${counts.late} late, ${counts.half_day ? `${counts.half_day} half day, ` : ""}${counts.leave} on leave`, `by ${facts.by}`),
        link: classWorkLink(unit, "attendance"),
      };
      return [
        ...toParents(
          facts.marked.map((m) => ({ id: m.id, parents: parents.get(m.id) ?? [] })),
          (id) => {
            const child = nameOf.get(id)!;
            const title = child.status === "absent" ? `${child.name} was absent` : child.status === "late" ? `${child.name} came late` : `${child.name} left early (half day)`;
            const periods = child.periods ? `there for ${child.periods} ${child.periods === 1 ? "period" : "periods"}` : null;
            return { kind: "attendance.saved", title, body: joined(shortDay(date), unit.label, periods, child.reason) };
          }
        ),
        { ...staff, to: await Audience.classTeachersOf(tenantId, unit) },
        { ...staff, to: "admins" },
      ];
    });
  },

  /** The school marked ONE child absent (a cell of the attendance register): that child's parents hear of it, once. The staff are not told. */
  studentMarkedAbsent(tenantId: string, actorId: string, facts: { unit: Unit; date: string; child: { id: string; name: string } }) {
    NotificationService.later(tenantId, actorId, async () => {
      const parents = await Audience.parentsOf(tenantId, [facts.child.id]);
      return toParents([{ id: facts.child.id, parents: parents.get(facts.child.id) ?? [] }], () => ({ kind: "attendance.saved", title: `${facts.child.name} was absent`, body: joined(shortDay(facts.date), facts.unit.label) }));
    });
  },

  // ---- Diary and tests ---------------------------------------------------------------------------------------------------------------

  /** A subject's diary of a day was written or changed: the class's parents (the homework first), its class teacher and the school. */
  diarySaved(tenantId: string, actorId: string, facts: { unit: UnitWithYear; date: string; subjectName: string; taught: string; homework: string; homeworkPhoto: boolean; chapter: string | null; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName } = facts;
      const children = await Audience.parentsOfUnit(tenantId, unit);
      // Homework given only as a photo is still homework.
      const forParents =
        facts.homework || facts.homeworkPhoto
          ? { title: `Homework in ${subjectName}`, body: facts.homework || "See the photo" }
          : { title: `Taught in ${subjectName} today`, body: joined(facts.chapter, facts.taught) || "See the photo" };
      const forSchool = { kind: "diary.saved" as const, title: `${subjectName} diary of ${unit.label}`, body: joined(shortDay(facts.date), `by ${facts.by}`), link: classWorkLink(unit, "diary", facts.date) };
      return [
        ...toParents(children, () => ({ kind: "diary.saved", ...forParents })),
        // The class teacher follows their class: told when somebody else writes its diary (the writer is never told).
        { ...forSchool, to: await Audience.classTeachersOf(tenantId, unit) },
        { ...forSchool, to: "admins" },
      ];
    });
  },

  /** One teacher asked by the school for a day's diary (Teacher Daily Report > Remind): the same line as the daily one; a day gone by is named. It opens that day. */
  diaryAsked(tenantId: string, actorId: string, login: string, ask: { title: string; body: string; link: string }) {
    NotificationService.later(tenantId, actorId, async () => [{ kind: "diary.reminder" as const, ...ask, to: [login] }]);
  },

  /** Today's diary still to be written: each teacher hears their own classes and subjects, and opens that day of theirs (also when pressed days later). */
  diaryReminder(tenantId: string, date: string, teachers: { teacherId: string; classes: { unit: Unit; subjects: string[] }[] }[]) {
    if (teachers.length === 0) return;
    NotificationService.later(tenantId, null, () =>
      Promise.all(
        teachers.map(async (t) => ({
          kind: "diary.reminder" as const,
          title: "Write today's diary",
          body: t.classes.map((c) => `${c.unit.label}: ${c.subjects.join(", ")}`).join("; "),
          link: diaryLink(date),
          to: await Audience.teacherLogins(tenantId, [t.teacherId]),
        }))
      )
    );
  },

  /** Chapters past their planned day: each teacher hears of theirs (as the subject's teacher or the class teacher), the school of all. */
  syllabusBehind(tenantId: string, chapters: { line: string; teacherIds: string[]; unit: UnitRef }[]) {
    if (chapters.length === 0) return;
    NotificationService.later(tenantId, null, async () => {
      const words = (mine: { line: string; unit: UnitRef }[]) => ({
        kind: "syllabus.behind" as const,
        title: mine.length === 1 ? "A chapter is behind schedule" : `${mine.length} chapters are behind schedule`,
        body: mine.map((c) => c.line).join("; "),
        // The Diary of the first of them: its subject cards say which chapters are late.
        link: classWorkLink(mine[0].unit, "diary"),
      });
      const teacherIds = [...new Set(chapters.flatMap((c) => c.teacherIds))];
      const forTeachers = await Promise.all(
        teacherIds.map(async (id) => ({ ...words(chapters.filter((c) => c.teacherIds.includes(id))), to: await Audience.teacherLogins(tenantId, [id]) }))
      );
      return [...forTeachers, { ...words(chapters), to: "admins" as const }];
    });
  },

  /** A test was set: the class's parents and the school. */
  testAdded(tenantId: string, actorId: string, facts: { unit: UnitWithYear; subjectName: string; date: string; topic: string; maxMarks: number; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName } = facts;
      const children = await Audience.parentsOfUnit(tenantId, unit);
      return [
        ...toParents(children, () => ({ kind: "test.added", title: `${subjectName} test on ${shortDay(facts.date)}`, body: joined(facts.topic, `out of ${facts.maxMarks}`) })),
        ...(await staffOf(tenantId, unit, { kind: "test.added", title: `${subjectName} test for ${unit.label}`, body: joined(shortDay(facts.date), facts.topic, `by ${facts.by}`), link: classWorkLink(unit, "tests") })),
      ];
    });
  },

  /** A test's day, topic or marks changed: the class's parents, its class teacher and the school. */
  testChanged(tenantId: string, actorId: string, facts: { unit: UnitWithYear; subjectName: string; date: string; topic: string; maxMarks: number; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName } = facts;
      const children = await Audience.parentsOfUnit(tenantId, unit);
      return [
        ...toParents(children, () => ({ kind: "test.changed", title: `${subjectName} test is now on ${shortDay(facts.date)}`, body: joined(facts.topic, `out of ${facts.maxMarks}`) })),
        ...(await staffOf(tenantId, unit, { kind: "test.changed", title: `${subjectName} test for ${unit.label} is changed`, body: joined(shortDay(facts.date), facts.topic, `out of ${facts.maxMarks}`, `by ${facts.by}`), link: classWorkLink(unit, "tests") })),
      ];
    });
  },

  /** An exam paper was put on the day of a class test: the subject's teacher is asked to move theirs. */
  testClash(tenantId: string, actorId: string, facts: { unit: UnitWithYear; subjectName: string; date: string; examName: string; teacherIds: (Types.ObjectId | string)[] }) {
    NotificationService.later(tenantId, actorId, async () => [
      {
        kind: "test.clash",
        to: await Audience.teacherLogins(tenantId, facts.teacherIds),
        title: `Change the day of your ${facts.subjectName} test for ${facts.unit.label}`,
        body: `${shortDay(facts.date)} has the ${facts.examName}`,
        link: classWorkLink(facts.unit, "tests"),
      },
    ]);
  },

  /** A holiday, or a day without classes, was put on the day of a class test: the subject's teacher is asked to move it. */
  testsOnDayOff(tenantId: string, actorId: string, find: () => Promise<{ unit: UnitWithYear; subjectName: string; date: string; why: string; teacherIds: (Types.ObjectId | string)[] }[]>) {
    NotificationService.later(tenantId, actorId, async () =>
      Promise.all(
        (await find()).map(async (f) => ({
          kind: "test.holiday" as const,
          to: await Audience.teacherLogins(tenantId, f.teacherIds),
          title: `Change the day of your ${f.subjectName} test for ${f.unit.label}`,
          body: `${shortDay(f.date)} is now a holiday (${f.why})`,
          link: classWorkLink(f.unit, "tests"),
        }))
      )
    );
  },

  /** A test was taken off: the class's parents and the school. */
  testRemoved(tenantId: string, actorId: string, facts: { unit: UnitWithYear; subjectName: string; date: string; topic: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName } = facts;
      const children = await Audience.parentsOfUnit(tenantId, unit);
      return [
        ...toParents(children, () => ({ kind: "test.removed", title: `${subjectName} test on ${shortDay(facts.date)} is taken off`, body: facts.topic })),
        ...(await staffOf(tenantId, unit, { kind: "test.removed", title: `${subjectName} test of ${unit.label} taken off`, body: joined(shortDay(facts.date), facts.topic), link: classWorkLink(unit, "tests") })),
      ];
    });
  },

  /** Marks were entered: the parents of the children whose marks are new or changed, and the school. */
  marksSaved(
    tenantId: string,
    actorId: string,
    facts: { unit: Unit; subjectName: string; date: string; topic: string; maxMarks: number; average: number | null; by: string; changed: { id: string; name: string; marks: number | null; absent: boolean }[] }
  ) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName } = facts;
      const parents = await Audience.parentsOf(tenantId, facts.changed.map((c) => c.id));
      const byId = new Map(facts.changed.map((c) => [c.id, c]));
      return [
        ...toParents(
          facts.changed.map((c) => ({ id: c.id, parents: parents.get(c.id) ?? [] })),
          (id) => {
            const c = byId.get(id)!;
            return {
              kind: "marks.saved",
              title: c.absent ? `${c.name} was absent for the ${subjectName} test` : `${c.name}: ${c.marks} / ${facts.maxMarks} in ${subjectName}`,
              body: joined(facts.topic, shortDay(facts.date)),
            };
          }
        ),
        ...(await staffOf(tenantId, unit, {
          kind: "marks.saved",
          title: `Marks of ${subjectName}: ${facts.topic}`,
          body: joined(unit.label, facts.average === null ? null : `average ${facts.average}%`, `by ${facts.by}`),
          link: classWorkLink(unit, "tests"),
        })),
      ];
    });
  },

  // ---- Exams (2026-11-06) ------------------------------------------------------------------------------------------------------------

  /** An exam was scheduled: everyone of the school (the school, then the rest) hears the days and the school's hours. */
  examScheduled(tenantId: string, actorId: string, exam: ExamFacts) {
    NotificationService.later(tenantId, actorId, async () => examForEveryone(tenantId, "exam.scheduled", `${exam.name} is scheduled`, exam));
  },

  /** An exam's name, days or school hours changed: everyone of the school hears what it is now. */
  examChanged(tenantId: string, actorId: string, exam: ExamFacts) {
    NotificationService.later(tenantId, actorId, async () => examForEveryone(tenantId, "exam.changed", `${exam.name} changed`, exam));
  },

  /** An exam was taken off (with its papers): everyone of the school. */
  examRemoved(tenantId: string, actorId: string, exam: ExamFacts) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "exam.removed" as const, title: `${exam.name} is taken off`, body: dayRange(exam.startDate, exam.endDate) };
      return [
        { ...words, link: "/school/exams", to: "admins" },
        { ...words, link: "/dashboard", to: await Audience.everyone(tenantId) },
      ];
    });
  },

  /** A timetable was added for some classes: the parents of their children, the teachers of those classes and the school. */
  examTimetable(tenantId: string, actorId: string, facts: { exam: { id: string; name: string }; yearId: Types.ObjectId; classes: NamedClass[]; papers: { subjectName: string; date: string }[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { exam, classes } = facts;
      const body = papersLine(facts.papers);
      const { children, teachers } = await audienceOf(tenantId, facts.yearId, classes);
      const classOfChild = new Map(children.map((c) => [c.id, classes.find((k) => k.id === c.classId)?.name ?? "Class"]));
      return [
        ...toParents(children, (id) => ({ kind: "exam.timetable", title: `${exam.name}: ${classOfChild.get(id)} timetable`, body })),
        ...teacherMessages(teachers, classes, (names) => ({ kind: "exam.timetable", title: `${exam.name}: ${names} timetable`, body })),
        {
          kind: "exam.timetable",
          title: `${exam.name}: timetable added`,
          body: `${facts.papers.length} ${facts.papers.length === 1 ? "paper" : "papers"} for ${joinNames(classes.map((c) => c.name))}`,
          link: `/school/exams/${exam.id}`,
          to: "admins",
        },
      ];
    });
  },

  /** The time of an exam was set for some classes that have papers to come: one message each, not one a paper. */
  examTime(tenantId: string, actorId: string, facts: { exam: { id: string; name: string }; yearId: Types.ObjectId; classes: NamedClass[]; time: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { exam, classes, time } = facts;
      const { children, teachers } = await audienceOf(tenantId, facts.yearId, classes);
      const words = { kind: "exam.timetable" as const, body: `The exam is now ${time}` };
      return [
        ...toParents(children, (id) => ({ ...words, title: `${exam.name}: ${children.find((c) => c.id === id)?.name ?? "Your child"}'s exam time` })),
        ...teacherMessages(teachers, classes, (names) => ({ ...words, title: `${exam.name}: ${names} exam time` })),
        { ...words, title: `${exam.name}: exam time changed`, body: joined(time, joinNames(classes.map((c) => c.name))), link: `/school/exams/${exam.id}`, to: "admins" },
      ];
    });
  },

  /**
   * A paper was changed (its day, time, subject, topic, marks or classes): the parents and teachers of the classes it is still for hear
   * what it is now; the classes taken off it hear that it is taken off.
   */
  examPaperChanged(
    tenantId: string,
    actorId: string,
    facts: { exam: { id: string; name: string }; yearId: Types.ObjectId; subjectName: string; when: string; day: string; now: NamedClass[]; taken: NamedClass[] }
  ) {
    NotificationService.later(tenantId, actorId, async () => {
      const { exam, subjectName } = facts;
      const [kept, gone] = await Promise.all([audienceOf(tenantId, facts.yearId, facts.now), audienceOf(tenantId, facts.yearId, facts.taken)]);
      const changed = { kind: "exam.paper_changed" as const, body: joined(exam.name, facts.when) };
      const removed = { kind: "exam.paper_removed" as const, body: exam.name };
      const nameOf = (list: { id: string; name: string }[], id: string) => list.find((c) => c.id === id)?.name ?? "Your child";
      return [
        ...toParents(kept.children, (id) => ({ ...changed, title: `${subjectName} paper changed: ${nameOf(kept.children, id)}` })),
        ...teacherMessages(kept.teachers, facts.now, (names) => ({ ...changed, title: `${subjectName} paper changed: ${names}` })),
        ...toParents(gone.children, (id) => ({ ...removed, title: `${subjectName} paper on ${shortDay(facts.day)} is taken off: ${nameOf(gone.children, id)}` })),
        ...teacherMessages(gone.teachers, facts.taken, (names) => ({ ...removed, title: `${subjectName} paper on ${shortDay(facts.day)} is taken off: ${names}` })),
        {
          kind: "exam.paper_changed",
          title: `${subjectName} paper of ${exam.name} changed`,
          body: joined(facts.when, joinNames([...facts.now, ...facts.taken].map((c) => c.name))),
          link: `/school/exams/${exam.id}`,
          to: "admins",
        },
      ];
    });
  },

  /** A paper was taken away: the parents and teachers of its classes, and the school. */
  examPaperRemoved(tenantId: string, actorId: string, facts: { exam: { id: string; name: string }; yearId: Types.ObjectId; subjectName: string; day: string; classes: NamedClass[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { exam, subjectName, day } = facts;
      const { children, teachers } = await audienceOf(tenantId, facts.yearId, facts.classes);
      const words = { kind: "exam.paper_removed" as const, body: exam.name };
      return [
        ...toParents(children, (id) => ({ ...words, title: `${subjectName} paper on ${shortDay(day)} is taken off: ${children.find((c) => c.id === id)?.name ?? "Your child"}` })),
        ...teacherMessages(teachers, facts.classes, (names) => ({ ...words, title: `${subjectName} paper on ${shortDay(day)} is taken off: ${names}` })),
        { ...words, title: `${subjectName} paper of ${exam.name} taken away`, body: joined(shortDay(day), joinNames(facts.classes.map((c) => c.name))), link: `/school/exams/${exam.id}`, to: "admins" },
      ];
    });
  },

  /**
   * The class teacher published a class's results (2026-12-31): the school, and the staff it lets work on the exams, check them and send them to the parent app. It
   * opens that class's Result.
   */
  examReadyToSend(tenantId: string, actorId: string, facts: { unit: Unit; exam: { id: string; name: string }; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, exam } = facts;
      const words = {
        kind: "exam.marks" as const,
        title: `Results of ${unit.label} are published: ${exam.name}`,
        body: joined("Check them and send to the parent app", `by ${facts.by}`),
        link: `/school/results?exam=${exam.id}&class=${unit.classId}${unit.sectionId ? `&section=${unit.sectionId}` : ""}`,
      };
      return [{ ...words, to: "admins" as const }, { ...words, to: await Audience.staffAllowed(tenantId, "exams.manage") }];
    });
  },

  /** A teacher changed marks after the results were sent (2027-01-01), so those children's results were taken back from their parents: the school checks and sends them again. */
  resultsTakenBack(tenantId: string, actorId: string, facts: { unit: Unit; exam: { id: string; name: string }; subjectName: string; children: string[]; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, exam, children } = facts;
      const words = {
        kind: "exam.marks" as const,
        title: `Check and send again: ${children.length === 1 ? children[0] : `${children.length} children`} of ${unit.label}`,
        body: joined(`${facts.subjectName} marks changed`, exam.name, `by ${facts.by}`),
        link: `/school/results?exam=${exam.id}&class=${unit.classId}${unit.sectionId ? `&section=${unit.sectionId}` : ""}`,
      };
      return [{ ...words, to: "admins" as const }, { ...words, to: await Audience.staffAllowed(tenantId, "exams.manage") }];
    });
  },

  /** Marks of a paper were entered: the parents of the children whose result is new or changed; the class teacher and the school get the average. */
  examMarksSaved(
    tenantId: string,
    actorId: string,
    facts: {
      unit: Unit;
      examName: string;
      subjectName: string;
      date: string;
      maxMarks: number;
      average: number | null;
      by: string;
      changed: { id: string; name: string; marks: number | null; absent: boolean; grade?: string | null; /** Each line's grade, for a subject given as grades line by line. */ lines?: string | null }[];
      /** False until the class's report cards are published (2026-12-17): then the parents hear nothing of marks, the class teacher and the school still do. */
      toParents?: boolean;
      /** Set once the school sends results child by child (2026-12-22): only the parents of these children hear a mark. */
      onlyChildren?: string[];
    }
  ) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, subjectName, examName } = facts;
      const heard = facts.changed.map((c) => c.id).filter((id) => !facts.onlyChildren || facts.onlyChildren.includes(id));
      const parents = facts.toParents === false ? new Map<string, string[]>() : await Audience.parentsOf(tenantId, heard);
      const byId = new Map(facts.changed.map((c) => [c.id, c]));
      const staff = {
        kind: "exam.marks" as const,
        title: `Marks of ${subjectName}: ${examName}`,
        body: joined(unit.label, facts.average === null ? null : `average ${facts.average}%`, `by ${facts.by}`),
        link: classWorkLink(unit, "exams"),
      };
      return [
        ...toParents(
          facts.changed.map((c) => ({ id: c.id, parents: parents.get(c.id) ?? [] })),
          (id) => {
            const c = byId.get(id)!;
            return {
              kind: "exam.marks",
              // A grade is told as the grade the teacher gave, not the number it counts as.
              title: c.absent ? `${c.name} was absent for the ${subjectName} paper` : c.lines ? `${c.name}: ${c.lines} in ${subjectName}` : c.grade ? `${c.name}: grade ${c.grade} in ${subjectName}` : `${c.name}: ${c.marks} / ${facts.maxMarks} in ${subjectName}`,
              body: joined(examName, shortDay(facts.date)),
            };
          }
        ),
        { ...staff, to: await Audience.classTeachersOf(tenantId, unit) },
        { ...staff, to: "admins" },
      ];
    });
  },

  /**
   * A class's report cards were published (2026-12-17, the owner: "class teacher publish karega tab parent ko dikhega"): each child's parents hear that the
   * results are out and open the child's page; the school hears who published (the one who did it hears nothing).
   */
  examPublished(tenantId: string, actorId: string, facts: { unit: Unit; examName: string; by: string; children: { id: string; name: string }[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const { unit, examName } = facts;
      const parents = await Audience.parentsOf(tenantId, facts.children.map((c) => c.id));
      const nameOf = new Map(facts.children.map((c) => [c.id, c.name]));
      return [
        ...toParents(
          facts.children.map((c) => ({ id: c.id, parents: parents.get(c.id) ?? [] })),
          (id) => ({ kind: "exam.marks", title: `${nameOf.get(id)}: ${examName} results are out`, body: "Open the report card" })
        ),
        { kind: "exam.marks", title: `Report cards published: ${examName}`, body: joined(unit.label, `by ${facts.by}`), link: "/documents?kind=report-cards", to: "admins" },
      ];
    });
  },

  /**
   * Exam duty (2026-11-27, the user: "jaise hi teacher assign karun, teacher ko pata chal jaaye ki mujhe is room mein duty hai"): each teacher put on
   * duty in a room hears the room, the exam, its days and who else is there; one taken off hears it is off; when the room's last run is renamed its
   * teachers hear where they are now. The bell opens their home, which has the days and times.
   */
  examDuty(
    tenantId: string,
    actorId: string,
    facts: { change: "added" | "removed" | "moved"; teacherIds: string[]; room: string; examName: string; startDate: string; endDate: string; /** Each teacher's name, for "with ...". */ names?: Map<string, string>; /** The room before it was renamed. */ was?: string }
  ) {
    if (facts.teacherIds.length === 0) return;
    NotificationService.later(tenantId, actorId, async () => {
      const messages: Message[] = [];
      for (const id of facts.teacherIds) {
        const to = await Audience.teacherLogins(tenantId, [id]);
        const others = [...(facts.names?.entries() ?? [])].filter(([other]) => other !== id).map(([, name]) => name);
        const words =
          facts.change === "added"
            ? { title: `Exam duty: ${facts.room}`, body: joined(facts.examName, dayRange(facts.startDate, facts.endDate), others.length > 0 ? `with ${joinNames(others)}` : null) }
            : facts.change === "moved"
              ? { title: `Exam duty moved to ${facts.room}`, body: joined(facts.examName, facts.was ? `was ${facts.was}` : null) }
              : { title: `Exam duty taken off: ${facts.room}`, body: facts.examName };
        messages.push({ kind: "exam.duty", ...words, link: "/my-exams?tab=rooms", to });
      }
      return messages;
    });
  },

  /** Teachers were named backup teachers of a subject of a class: they hear it (a backup manages when the main teacher does not come). */
  backupTeachersAdded(tenantId: string, actorId: string, facts: { unit: Unit; subjectName: string; teacherIds: string[] }) {
    NotificationService.later(tenantId, actorId, async () => [
      { kind: "subject.assigned" as const, title: `You are the backup teacher of ${facts.subjectName} in ${facts.unit.label}`, link: "/dashboard", to: await Audience.teacherLogins(tenantId, facts.teacherIds) },
    ]);
  },

  // ---- A teacher's attendance (2026-11-06) ---------------------------------------------------------------------------------------------

  /** The school marked or corrected a teacher's day: the teacher (if they have a login) is told what it is now, by whom, and why. */
  teacherAttendanceChanged(tenantId: string, actorId: string, facts: { teacherId: string; date: string; status: "present" | "absent" | "leave" | "half_day"; note: string | null; by: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const word = { present: "Present", absent: "Absent", leave: "Leave", half_day: "Half day" }[facts.status];
      return [{ kind: "teacher.attendance" as const, title: `Your attendance of ${shortDay(facts.date)} is marked ${word}`, body: joined(facts.note, `by ${facts.by}`), link: "/dashboard", to: await Audience.teacherLogins(tenantId, [facts.teacherId]) }];
    });
  },

  // ---- Who came and when (2026-12-05) ------------------------------------------------------------------------------------------------

  /** A teacher or a staff member marked themselves present, or scanned on the way out: the school's bell says who and when. */
  personMoved(tenantId: string, actorId: string, facts: { move: "came" | "left" | "undid"; name: string; roleLabel: string; time: string; lateByMinutes: number; link: string; note?: string }) {
    const [hours, minutes] = facts.time.split(":").map(Number);
    const late = facts.move === "came" && facts.lateByMinutes > 0 ? `late by ${facts.lateByMinutes} min` : null;
    // Taking back a present mark made by mistake (2026-12-08): the school sees who, which mark, and why.
    const title = facts.move === "undid" ? `${facts.name} took back the present of ${clock12(hours * 60 + minutes)}` : `${facts.name} ${facts.move} at ${clock12(hours * 60 + minutes)}`;
    NotificationService.later(tenantId, actorId, async () => [
      { kind: `person.${facts.move}` as const, title, body: joined(facts.roleLabel, late, facts.note ?? null), link: facts.link, to: "admins" as const },
    ]);
  },

  /** A class's timetable was saved for the first time: its class teacher and subject teachers can open it now. */
  timetablePublished(tenantId: string, actorId: string, unit: UnitWithYear) {
    NotificationService.later(tenantId, actorId, async () => {
      const teachers = await Audience.teachersOfClasses(tenantId, unit.yearId, [unit.classId]);
      const to = [...teachers.entries()].filter(([, units]) => units.some((u) => u.sectionId === unit.sectionId)).map(([login]) => login);
      return [{ kind: "timetable.published" as const, title: `Time table of ${unit.label} is ready`, link: classWorkLink(unit), to }];
    });
  },

  /** A parent gave a paper of their child from the parent app (2026-12-27): the people who run the school, and the staff who may edit students. */
  parentDocument(tenantId: string, actorId: string, facts: { student: { id: string; name: string }; document: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "student.parent_document" as const, title: `Document from a parent: ${facts.student.name}`, body: `${facts.document} was uploaded by the parent.`, link: `/school/students/${facts.student.id}` };
      return [{ ...words, to: "admins" as const }, { ...words, to: await Audience.staffAllowed(tenantId, "students.edit") }];
    });
  },

  /** A child was handed over at the gate (2026-12-27): the child's parent hears who took them and when; it opens the app's Pickup page. */
  pickupDone(tenantId: string, actorId: string, facts: { student: { id: string; name: string }; by: string; at: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const parents = await Audience.parentsOf(tenantId, [facts.student.id]);
      return toParents([{ id: facts.student.id, parents: parents.get(facts.student.id) ?? [] }], () => ({ kind: "pickup.released", title: `Picked up: ${facts.student.name}`, body: `By ${facts.by} at ${facts.at}.` }));
    });
  },

  /** A person of the school gave, changed or took away a paper of a child (2026-12-27): the child's parent hears it, and it opens the child's Documents. */
  schoolDocument(tenantId: string, actorId: string, facts: { student: { id: string; name: string }; document: string; change: "added" | "changed" | "removed" }) {
    NotificationService.later(tenantId, actorId, async () => {
      const parents = await Audience.parentsOf(tenantId, [facts.student.id]);
      const done = { added: "was uploaded by the school", changed: "was changed by the school", removed: "was removed by the school" }[facts.change];
      return toParents([{ id: facts.student.id, parents: parents.get(facts.student.id) ?? [] }], () => ({ kind: "student.document", title: `Documents: ${facts.student.name}`, body: `${facts.document} ${done}.` }));
    });
  },

  /**
   * Feedback about a child: the child's class teacher and the school hear it (never the parent, never the class's other teachers), and the subject
   * teachers the school sent its note to (`alsoTeacherIds`, 2026-12-30).
   */
  studentFeedback(tenantId: string, actorId: string, facts: { studentId: string; studentName: string; writer: string; text: string; unit: UnitRef; alsoTeacherIds?: string[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const title = `${facts.writer} wrote feedback about ${facts.studentName}`;
      const teachers = [...(await Audience.classTeachersOf(tenantId, facts.unit)), ...(await Audience.teacherLogins(tenantId, facts.alsoTeacherIds ?? []))];
      return [
        { kind: "student.feedback" as const, title, body: facts.text, link: childNoteLink(facts.unit, facts.studentId), to: teachers },
        { kind: "student.feedback" as const, title, body: facts.text, link: `/school/students/${facts.studentId}`, to: "admins" as const },
      ];
    });
  },

  /** An answer under a note about a child (2026-12-30): the others on it hear it: the class teacher, the note's writer and the teachers it went to, and the school. */
  feedbackReply(tenantId: string, actorId: string, facts: { studentId: string; studentName: string; writer: string; text: string; unit: UnitRef; teacherIds: string[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const title = `${facts.writer} replied about ${facts.studentName}`;
      const teachers = [...(await Audience.classTeachersOf(tenantId, facts.unit)), ...(await Audience.teacherLogins(tenantId, facts.teacherIds))];
      return [
        { kind: "student.feedback" as const, title, body: facts.text, link: childNoteLink(facts.unit, facts.studentId), to: teachers },
        { kind: "student.feedback" as const, title, body: facts.text, link: `/school/students/${facts.studentId}`, to: "admins" as const },
      ];
    });
  },

  // ---- Transport ----------------------------------------------------------------------------------------------------------------------

  /** A vehicle went over its speed limit: the people who run the school hear which, how fast and who drives it. */
  vehicleSpeeding(tenantId: string, find: () => Promise<{ number: string; speedKmph: number; limitKmph: number; drivers: string[] }>) {
    NotificationService.later(tenantId, null, async () => {
      const { number, speedKmph, limitKmph, drivers } = await find();
      return [{ kind: "transport.speeding" as const, title: `${number} is going too fast: ${speedKmph} km/h`, body: joined(`Limit ${limitKmph} km/h`, drivers.length > 0 ? `Driver ${joinNames(drivers)}` : null), link: "/transport/tracking", to: "admins" as const }];
    });
  },

  /** A driver paused the running trip (a puncture, a breakdown): the school hears which vehicle, who and why. */
  tripPaused(tenantId: string, actorId: string, facts: { number: string; reason: string }) {
    NotificationService.later(tenantId, actorId, async () => [{ kind: "transport.trip_paused" as const, title: `${facts.number}: trip paused`, body: joined(facts.reason), link: "/transport/tracking", to: "admins" as const }]);
  },

  tripResumed(tenantId: string, actorId: string, facts: { number: string; minutes: number }) {
    NotificationService.later(tenantId, actorId, async () => [{ kind: "transport.trip_resumed" as const, title: `${facts.number}: trip resumed`, body: `Stopped for ${facts.minutes} min`, link: "/transport/tracking", to: "admins" as const }]);
  },

  /** Today's ride went to another driver: that driver and the school. */
  rideGiven(tenantId: string, actorId: string, facts: { number: string; from: string; to: string; toLogin: string | null; reason: string }) {
    NotificationService.later(tenantId, actorId, async () => [
      { kind: "transport.handover" as const, title: `Today's ride is yours: ${facts.number}`, body: joined(`From ${facts.from}`, facts.reason), link: "/dashboard", to: facts.toLogin ? [facts.toLogin] : [] },
      { kind: "transport.handover" as const, title: `${facts.number}: today's ride given to ${facts.to}`, body: joined(`By ${facts.from}`, facts.reason), link: "/transport/tracking", to: "admins" as const },
    ]);
  },

  rideTakenBack(tenantId: string, actorId: string, facts: { number: string; by: string; holderLogin: string | null }) {
    NotificationService.later(tenantId, actorId, async () => [
      { kind: "transport.handover" as const, title: `${facts.by} took back today's ride: ${facts.number}`, link: "/dashboard", to: facts.holderLogin ? [facts.holderLogin] : [] },
      { kind: "transport.handover" as const, title: `${facts.number}: ${facts.by} took today's ride back`, link: "/transport/tracking", to: "admins" as const },
    ]);
  },

  // ---- The calendar ------------------------------------------------------------------------------------------------------------------

  /** A holiday or an event was put on, changed or taken off the calendar: everyone of the school. */
  calendar(tenantId: string, actorId: string, change: "added" | "changed" | "removed", event: { title: string; kind: "holiday" | "event"; startDate: string; endDate: string; note: string | null }) {
    NotificationService.later(tenantId, actorId, async () => {
      const what = event.kind === "holiday" ? "Holiday" : "Event";
      const title = change === "added" ? `${what}: ${event.title}` : change === "changed" ? `${what} changed: ${event.title}` : `Taken off the calendar: ${event.title}`;
      return [{ kind: `calendar.${change}`, title, body: joined(dayRange(event.startDate, event.endDate), change === "removed" ? null : event.note), link: "/calendar", to: await Audience.everyone(tenantId) }];
    });
  },

  // ---- The timetable's days (2026-11-22) ---------------------------------------------------------------------------------------------------

  /**
   * A special day (a PTM, a half day) was set, changed or taken off: for the whole school everyone hears it; for some classes the parents of their
   * children, their teachers and the school. `hours` is the day in words ("09:00 to 12:00"), null when there are no classes that day.
   */
  specialDay(tenantId: string, actorId: string, change: "added" | "changed" | "removed", facts: { title: string; /** The first day. */ date: string; when: string; hours: string | null; more: string[]; classes: NamedClass[] | null; yearId: Types.ObjectId }) {
    NotificationService.later(tenantId, actorId, async () => {
      // `when` is "on 28 Nov" or "from 3 Dec to 6 Dec".
      const title = change === "added" ? `${facts.title} ${facts.when}` : change === "changed" ? `${facts.title} ${facts.when} is changed` : `${facts.title} ${facts.when} is taken off`;
      // The program, the money and the note go with the hours (2026-12-04): a family reads the day in one message.
      const hours = change === "removed" ? null : joined(facts.hours ?? "No classes", ...facts.more);
      const kind = "timetable.special_day" as const;
      if (!facts.classes) return [{ kind, title, body: joined(hours, "Whole school"), link: homeOn(facts.date), to: await Audience.everyone(tenantId) }];
      const { classes } = facts;
      const { children, teachers } = await audienceOf(tenantId, facts.yearId, classes);
      const classOfChild = new Map(children.map((c) => [c.id, classes.find((k) => k.id === c.classId)?.name ?? "Class"]));
      return [
        ...toParents(children, (id) => ({ kind, title, body: joined(hours, classOfChild.get(id)) })),
        ...[...teachers.entries()].map(([login, units]): Message => ({
          kind,
          title,
          body: joined(hours, joinNames(classes.filter((c) => units.some((u) => u.classId === c.id)).map((c) => c.name))),
          link: classWorkLink(units[0], undefined, facts.date),
          to: [login],
        })),
        { kind, title, body: joined(hours, joinNames(classes.map((c) => c.name))), link: "/school/timings", to: "admins" },
      ];
    });
  },

  /** A teacher was put in for an absent teacher's lesson on a day, or taken off it: that teacher hears it. */
  substitute(tenantId: string, actorId: string, change: "added" | "removed", facts: { teacherId: string; date: string; today: boolean; label: string; period: number; hours: string; subjectName: string; absentName: string; /** The teacher who was away has come (2026-11-24). */ back?: boolean }) {
    NotificationService.later(tenantId, actorId, async () => {
      const when = facts.today ? "today" : `on ${shortDay(facts.date)}`;
      const title = change === "added" ? `Arrangement ${when}: ${facts.label}, Period ${facts.period}` : `Arrangement taken off ${when}: ${facts.label}, Period ${facts.period}`;
      return [{ kind: "timetable.substitute" as const, title, body: joined(facts.hours, facts.subjectName, facts.back ? `${facts.absentName} is back` : `in place of ${facts.absentName}`), link: homeOn(facts.date), to: await Audience.teacherLogins(tenantId, [facts.teacherId]) }];
    });
  },

  /**
   * The teacher who was away came while the substitute was taking a period and took the rest of it (2026-11-24, user: "dikhe bhi ki kis teacher ne kitne min class li"):
   * the substitute hears who took over and how long they had the class.
   */
  substituteHandedBack(tenantId: string, actorId: string, facts: { teacherId: string; label: string; period: number; absentName: string; tookMinutes: number; ofMinutes: number }) {
    NotificationService.later(tenantId, actorId, async () => [
      {
        kind: "timetable.substitute" as const,
        title: `${facts.absentName} took over ${facts.label}, Period ${facts.period}`,
        body: joined(`You had the class for ${facts.tookMinutes} of ${facts.ofMinutes} min`),
        link: "/dashboard",
        to: await Audience.teacherLogins(tenantId, [facts.teacherId]),
      },
    ]);
  },

  /**
   * A teacher was given the student attendance of a class on a day its class teacher is away (2026-11-24), or had it taken off: that teacher hears it.
   * The bell opens the class's Attendance tab (a cover can take that day's attendance there and nothing else of the class).
   */
  attendanceCover(tenantId: string, actorId: string, change: "added" | "removed", facts: { teacherId: string; date: string; /** The last day, when it runs on through a leave (2026-11-24: "jab tak leave par hai"). */ till: string | null; today: boolean; unit: Unit; /** The class teacher; null for a class that has none. */ absentName: string | null; /** The class teacher has come (2026-11-24). */ back?: boolean }) {
    NotificationService.later(tenantId, actorId, async () => {
      const when = facts.till ? `from ${shortDay(facts.date)} to ${shortDay(facts.till)}` : facts.today ? "today" : `on ${shortDay(facts.date)}`;
      const title = change === "added" ? `You take the attendance of ${facts.unit.label} ${when}` : `Attendance of ${facts.unit.label} taken off ${when}`;
      return [
        {
          kind: "timetable.substitute" as const,
          title,
          body: joined(facts.absentName === null ? "given by the school" : facts.back ? `${facts.absentName}, the class teacher, is back` : `in place of ${facts.absentName}, the class teacher`),
          link: change === "added" ? classWorkLink(facts.unit, "attendance") : "/dashboard",
          to: await Audience.teacherLogins(tenantId, [facts.teacherId]),
        },
      ];
    });
  },

  /**
   * The class teacher or the school handed a class's attendance to a teacher, or took it back (2026-12-18, owner: "notification chalana chahiye"):
   * the other of the two hears it. `byName` is the class teacher who did it (the people who run the school are told); null: the school did it (the
   * class teacher is told, when the class has one). The teacher chosen has their own message (`attendanceCover`).
   */
  attendanceHanded(tenantId: string, actorId: string, change: "added" | "removed", facts: { byName: string | null; classTeacherId: string | null; teacherName: string; date: string; till: string | null; today: boolean; unit: Unit }) {
    NotificationService.later(tenantId, actorId, async () => {
      if (facts.byName === null && facts.classTeacherId === null) return [];
      const who = facts.byName ?? "The school";
      const { classId, sectionId, label } = facts.unit;
      return [
        {
          kind: "timetable.substitute" as const,
          title: change === "added" ? `${who} gave the attendance of ${label} to ${facts.teacherName}` : `${who} took back the attendance of ${label} from ${facts.teacherName}`,
          body: facts.till ? `${shortDay(facts.date)} to ${shortDay(facts.till)}` : facts.today ? "today" : `on ${shortDay(facts.date)}`,
          link: facts.byName === null ? classWorkLink(facts.unit, "attendance") : `/attendance/students?class=${classId}${sectionId ? `&section=${sectionId}` : ""}&date=${facts.date}`,
          to: facts.byName === null ? await Audience.teacherLogins(tenantId, [facts.classTeacherId]) : ("admins" as const),
        },
      ];
    });
  },

  /**
   * A teacher of a class will not be there, or will after all (leave asked, answered or taken back; marked absent): the class teacher and
   * the helper of each class they take hear it (2026-12-03). The days and the classes, never the reason.
   */
  teacherAway(tenantId: string, actorId: string, facts: { teacherId: string; title: string; when: string }) {
    NotificationService.later(tenantId, actorId, async () =>
      (await Audience.headsOfClassesOf(tenantId, facts.teacherId)).map((head) => ({
        kind: "class.teacher_away" as const,
        title: facts.title,
        body: joined(facts.when, head.labels.join(", ")),
        link: "/class-timetable?view=class",
        to: [head.login],
      }))
    );
  },

  // ---- Promotion to the next year (2026-12-29) ------------------------------------------------------------------------------------------

  /** A promotion list was sent: the school admin and the staff who may approve it hear it. */
  promotionSent(tenantId: string, actorId: string, facts: { by: string; year: string; students: number }) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = {
        kind: "school.activity" as const,
        title: `${facts.by} sent a promotion list for approval`,
        body: joined(facts.year, facts.students === 1 ? "1 student" : `${facts.students} students`),
        link: "/school/promotion",
      };
      return [{ ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "promotion.approve") }];
    });
  },

  /** The list was approved, or sent back with a word: whoever made and sent it hears it first, then the people who run the school. */
  promotionDecided(tenantId: string, actorId: string, facts: { by: string; year: string; approved: boolean; note: string | null; preparedBy: string[] }) {
    NotificationService.later(tenantId, actorId, async () => {
      const [kind, link] = ["school.activity" as const, "/school/promotion"];
      return [
        { kind, link, title: `${facts.by} ${facts.approved ? "approved your promotion list" : "sent your promotion list back"}`, body: joined(facts.year, facts.note), to: facts.preparedBy },
        { kind, link, title: `${facts.by} ${facts.approved ? "approved" : "sent back"} a promotion list`, body: joined(facts.year, facts.note), to: "admins" },
      ];
    });
  },

  /** The new year runs, most often by itself in the night: how many students moved up, and how many nobody has promoted yet. */
  yearStarted(tenantId: string, facts: { year: string; promotion: boolean; movedUp: number; stay: number; left: number; waiting: number }) {
    NotificationService.later(tenantId, null, async () => {
      const count = (n: number, words: string) => (n > 0 ? `${n} ${words}` : null);
      const words = {
        kind: "school.activity" as const,
        title: `${facts.year} has started`,
        body: facts.promotion
          ? joined(count(facts.movedUp, "moved up"), count(facts.stay, "staying in the same class"), count(facts.left, "left the school"), count(facts.waiting, "not promoted yet")) || null
          : "Every student is still in last year's class",
        link: facts.promotion ? "/school/promotion" : "/school/students",
      };
      return [{ ...words, to: "admins" }, ...(facts.promotion ? [{ ...words, to: await Audience.staffAllowed(tenantId, "promotion.manage") }] : [])];
    });
  },

  /**
   * The new year has the fees of the year before (2026-12-30): the people who run the school and whoever sets the fees hear it before the
   * parents are reminded of them. A student's bus fee and own fees came too (`feesToConfirm`).
   */
  feesCameAlong(tenantId: string, facts: { year: string; from: string }) {
    NotificationService.later(tenantId, null, async () => {
      const words = {
        kind: "school.activity" as const,
        title: `Fees for ${facts.year} are carried over from ${facts.from}`,
        body: "If anything has changed, update it before parents get their first fee reminder. Students' bus fees are carried over too.",
        link: "/fees/structure",
      };
      return [{ ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "fees.manage") }];
    });
  },

  /** Students whose own fees, concession or payment days came into the session: whoever may confirm them is asked (`FeeConfirmService.tell`). */
  feesToConfirm(tenantId: string, facts: { year: string; students: number; to: string[] }) {
    NotificationService.later(tenantId, null, async () => [
      {
        kind: "school.activity" as const,
        title: facts.students === 1 ? `1 student's special fees need your OK for ${facts.year}` : `${facts.students} students' special fees need your OK for ${facts.year}`,
        body: "Their own fees, concession or payment days are carried over from last session. Choose who keeps them.",
        link: "/fees/confirm",
        to: facts.to,
      },
    ]);
  },

  // ---- The leave of the teachers and the staff (2026-11-24) -----------------------------------------------------------------------------

  /** A teacher or staff member applied for leave: the people who run the school and the staff who may answer it hear it (the page has the application, with its reason). */
  staffLeaveApplied(tenantId: string, actorId: string, facts: { kind: "teacher" | "staff"; personName: string; roleLabel: string; when: string; reason: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "staff_leave.applied" as const, title: `Leave request: ${facts.personName}`, body: joined(facts.roleLabel, facts.when, facts.reason), link: leavePage(facts.kind) };
      return [{ ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "staffleaves.decide") }];
    });
  },

  /** Leaves of the teachers, or of the staff, nobody answered, about to begin: whoever may answer them hears it, but never of their own (another answers that). */
  staffLeavesWaiting(tenantId: string, kind: "teacher" | "staff", when: "today" | "tomorrow", leaves: (WaitingLeave & { userId: string })[]) {
    if (leaves.length === 0) return;
    const words = (some: WaitingLeave[]) => ({ kind: "staff_leave.waiting" as const, ...waitingWords(some, kind, when), link: leavePage(kind) });
    // A single one: its own person is left out as the one who did it. Among several, they hear of the others.
    NotificationService.later(tenantId, leaves.length === 1 ? leaves[0].userId : null, async () => {
      const allowed = await Audience.staffAllowed(tenantId, "staffleaves.decide");
      const answerers = new Set([...allowed, ...(await Audience.runnersAmong(leaves.map((l) => l.userId)))]);
      const own = leaves.length === 1 ? [] : leaves.filter((l) => answerers.has(l.userId));
      return [...own.map((l): Message => ({ ...words(leaves.filter((o) => o !== l)), to: [l.userId] })), { ...words(leaves), to: "admins" }, { ...words(leaves), to: allowed }];
    });
  },

  /** The school answered an application: the person who applied hears it, with the school's note. */
  staffLeaveDecided(tenantId: string, actorId: string, facts: { userId: string; status: "approved" | "declined"; when: string; decider: string; note: string | null }) {
    NotificationService.later(tenantId, actorId, async () => [
      { kind: "staff_leave.decided" as const, title: `${facts.decider} ${facts.status} your leave`, body: joined(facts.when, facts.note), link: "/my-leave", to: [facts.userId] },
    ]);
  },

  /** A person took back a leave the school had approved: the people who run the school and the staff who may answer leave hear it (a waiting one is only taken off their list). */
  staffLeaveCancelled(tenantId: string, actorId: string, facts: { kind: "teacher" | "staff"; personName: string; roleLabel: string; when: string }) {
    NotificationService.later(tenantId, actorId, async () => {
      const words = { kind: "staff_leave.cancelled" as const, title: `Leave taken back: ${facts.personName}`, body: joined(facts.roleLabel, facts.when), link: leavePage(facts.kind) };
      return [{ ...words, to: "admins" }, { ...words, to: await Audience.staffAllowed(tenantId, "staffleaves.decide") }];
    });
  },

  /** The school made a joining letter for a person with a login: they read and download it under My letters. */
  letterSent(tenantId: string, actorId: string, facts: { userId: string; schoolName: string }) {
    NotificationService.later(tenantId, actorId, async () => [{ kind: "letter.sent" as const, title: "Your joining letter is ready", body: facts.schoolName, link: "/my-letters", to: [facts.userId] }]);
  },

  /** The teacher a substitute was put in for is back (their leave was taken back): that substitute hears the periods are not theirs any more. */
  substituteReleased(tenantId: string, actorId: string, facts: { teacherId: string; absentName: string; days: string[] }) {
    NotificationService.later(tenantId, actorId, async () => [
      {
        kind: "timetable.substitute" as const,
        title: `Arrangement taken off: ${facts.absentName} is back`,
        body: joined(facts.days.map(shortDay).join(", ")),
        link: homeOn(facts.days[0]),
        to: await Audience.teacherLogins(tenantId, [facts.teacherId]),
      },
    ]);
  },

  // ---- A teacher's classes -----------------------------------------------------------------------------------------------------------

  /** The class teacher of a class or section changed: the new one, the one before, and the school. */
  classTeacherChanged(tenantId: string, actorId: string, unit: Unit, now: { id: string; name: string } | null, before: string | null) {
    if ((now?.id ?? null) === before) return;
    NotificationService.later(tenantId, actorId, async () => {
      const [mine, theirs] = await Promise.all([Audience.teacherLogins(tenantId, [now?.id]), Audience.teacherLogins(tenantId, [before])]);
      return [
        { kind: "class.assigned", title: `You are the class teacher of ${unit.label}`, link: classWorkLink(unit), to: mine },
        { kind: "class.assigned", title: `You are no longer the class teacher of ${unit.label}`, link: "/dashboard", to: theirs },
        { kind: "class.assigned", title: now ? `${now.name} is the class teacher of ${unit.label}` : `${unit.label} has no class teacher now`, link: schoolClassLink(unit), to: "admins" },
      ];
    });
  },

  /** The teacher of a subject of a class or section changed: the new one, the one before, and the school. */
  subjectTeacherChanged(tenantId: string, actorId: string, facts: { unit: Unit; subjectName: string; now: { id: string; name: string } | null; before: string | null }) {
    const { unit, subjectName, now, before } = facts;
    if ((now?.id ?? null) === before) return;
    NotificationService.later(tenantId, actorId, async () => {
      const [mine, theirs] = await Promise.all([Audience.teacherLogins(tenantId, [now?.id]), Audience.teacherLogins(tenantId, [before])]);
      return [
        { kind: "subject.assigned", title: `You teach ${subjectName} in ${unit.label}`, link: classWorkLink(unit, "diary"), to: mine },
        { kind: "subject.assigned", title: `You no longer teach ${subjectName} in ${unit.label}`, link: "/dashboard", to: theirs },
        { kind: "subject.assigned", title: now ? `${now.name} teaches ${subjectName} in ${unit.label}` : `${subjectName} of ${unit.label} has no teacher now`, link: schoolClassLink(unit), to: "admins" },
      ];
    });
  },
};
