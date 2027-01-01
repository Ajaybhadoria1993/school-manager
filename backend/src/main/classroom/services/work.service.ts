import { Types } from "mongoose";
import { changeableUntil } from "../../requests/constants";
import { logByChild, logOf, pushLog, resultText } from "../../exams/models/markLog";
import { ChangeRequestService, type ChangeTarget } from "../../requests/services/changeRequest.service";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { AcademicYearService, calendarDayOf } from "../../academics/services/academicYear.service";
import { ParentService } from "../../parents/services/parent.service";
import { todayInIndia } from "../../students/schemas/students.schemas";
import { placesOf } from "../../students/services/shared";
import { Subject } from "../../subjects/models/Subject";
import { onPaper, takersOf, type Takers } from "../../subjects/services/choices";
import { activeUnits, resolveUnit, shownName } from "../../timetable/services/unit";
import { Allotment } from "../../subjects/models/Allotment";
import { Notify } from "../../notifications/services/events";
import { User } from "../../users/models/User";
import { ClassTest, DiaryEntry, Syllabus, type IClassTest } from "../models/ClassWork";
import { DiaryFile, DIARY_PARTS, type DiaryPart } from "../models/DiaryFile";
import { DIARY_FILE_NOT_FOUND, diaryFileName, diaryFilesOf, diaryFileType, diaryKey, MAX_FILES_PER_PART, TOO_MANY } from "./diaryFiles";
import { CHAPTER_NOT_FOUND, chapterDto, chapterText, numberedChapter, syllabusProgress } from "./chapters";
import type { AddTestInput, SaveDiaryInput, SaveMarksInput, UnitDayQuery, UnitQuery, UpdateTestInput } from "../schemas/classroom.schemas";
import { readDay } from "../../timetable/services/arrangement.service";
import { accessTo, classTeacherUnits, NOT_THEIR_SUBJECT, ownSubjects, teacherOfUser, TEST_TEACHER_ONLY, timetableTeaching, unitFilter, worksOnAllClasses } from "./access";
import { DIARY_SAVED_MEANWHILE, HOMEWORK_CLOSED, diaryOpenOn, diaryToday, entryDto, halfGiven, halfUntil, homeworkState } from "./diaryRules";
import { examsOnDay } from "../../exams/services/onDay";
import { DAY_PASSED, dayOffNames, dayPassed, daysOffBetween } from "../../exams/services/holidays";
import { shortDay } from "../../exams/services/text";
import { eventsBetween } from "./testDays";
import { MARKS_SAVED_MEANWHILE, TEST_LOCKED } from "./testRules";
import { SpecialDayService } from "../../timetable/services/specialDay.service";
import { childrenOf } from "./children";
import { fromDay, toDay } from "./calendar.service";
import type { Caller } from "./leave.service";
import { deleteFileRecords, fileBytes, withKeptFiles } from "../../storage/storedFiles";

const TEST_NOT_FOUND = () => ApiError.notFound("Test not found", "TEST_NOT_FOUND");

async function subjectNames(tenantId: string, ids: (Types.ObjectId | string)[]) {
  const subjects = await Subject.find({ tenantId: new Types.ObjectId(tenantId), _id: { $in: ids.map((id) => new Types.ObjectId(String(id))) } }).select("name").lean();
  return new Map(subjects.map((s) => [s._id.toString(), s.name]));
}

const percentOf = (marks: number | null, max: number) => (marks === null ? null : Math.round((marks / max) * 100));
const averageOf = (values: (number | null)[]) => {
  const real = values.filter((v): v is number => v !== null);
  return real.length === 0 ? null : Math.round(real.reduce((a, b) => a + b, 0) / real.length);
};
const isEntered = (m: { marks: number | null; absent: boolean }) => m.absent || m.marks !== null;
type TestMark = IClassTest["marks"][number];
/** Until when `userId` may still change this mark on their own (they entered it, within 15 minutes), or null. */
const markUntil = (m: TestMark, userId: string) => changeableUntil({ createdAt: m.givenAt, uploadedBy: m.givenBy }, userId);

/** The tests still to be held, each with why its day is no longer a school day (a holiday declared since). */
async function offOfTests(tenantId: string, tests: IClassTest[]): Promise<Map<string, string>> {
  const today = todayInIndia();
  const coming = tests.filter((t) => toDay(t.date) >= today && !t.marks.some(isEntered));
  const names = await dayOffNames(tenantId, coming.map((t) => ({ date: toDay(t.date), classIds: [t.classId.toString()] })));
  return new Map(coming.flatMap((t, i) => (names[i] ? [[t._id.toString(), names[i]] as const] : [])));
}

/** `marked` counts the children of `here` (those in the class now); `hasMarks` also the marks of one who has left, which hold the test. */
function testDto(t: IClassTest, names: Map<string, string>, canWrite: boolean, off: Map<string, string> = new Map(), here?: Set<string>) {
  const entered = t.marks.filter(isEntered);
  return {
    id: t._id.toString(),
    subjectId: t.subjectId.toString(),
    subjectName: names.get(t.subjectId.toString()) ?? "A subject",
    date: toDay(t.date),
    topic: t.topic,
    maxMarks: t.maxMarks,
    marked: here ? entered.filter((m) => here.has(m.studentId.toString())).length : entered.length,
    hasMarks: entered.length > 0,
    average: averageOf(entered.filter((m) => !m.absent).map((m) => percentOf(m.marks, t.maxMarks))),
    holiday: off.get(t._id.toString()) ?? null,
    canWrite,
    /** Whether its day, topic and size may still change: not once marks are in or its day has passed. */
    detailsOpen: entered.length === 0 && !dayPassed(toDay(t.date)),
  };
}

/** The children of a unit who are on a test: they take its subject, or were given marks in it (subjects/services/choices.ts). */
const onTest = (takers: Takers, t: IClassTest, childIds: Iterable<string>) => {
  const rowOf = new Map(t.marks.filter(isEntered).map((m) => [m.studentId.toString(), m]));
  return new Set([...childIds].filter((id) => onPaper(takers, id, t.subjectId.toString(), rowOf.get(id))));
};

/** Whether the teacher whose login this is was marked absent, or is on leave, on the day (the school's own staff are never away). */
async function ownAwayOn(tenantId: string, caller: Caller, yearId: Types.ObjectId, date: string): Promise<"absent" | "leave" | null> {
  if (caller.role !== "teacher") return null;
  const teacher = await teacherOfUser(tenantId, caller.userId);
  if (!teacher) return null;
  const day = await readDay(tenantId, date, yearId);
  const mark = day.mark.get(teacher._id.toString());
  if (mark === "absent" || mark === "leave") return mark;
  return mark !== "present" && day.leave.has(teacher._id.toString()) ? "leave" : null;
}

/** The files sent with a diary save (middleware/uploadDiary.ts). */
export type DiaryUploads = Partial<Record<`${DiaryPart}Files`, { buffer: Buffer; originalname: string }[]>>;

/** The diary and the tests of a class (docs/parent-teacher-flow.md, phases 4 and 5). */
export class WorkService {
  // ---- Diary -------------------------------------------------------------------------------------------------------------------------
  static async diaryDay(tenantId: string, caller: Caller, query: UnitDayQuery) {
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    const access = await accessTo(tenantId, caller, unit, [], query.date);
    // Of this session only: a class without sections is the same record every year, so a day of March would show last session's class.
    const ofDay = { ...unitFilter(tenantId, unit), academicYearId: unit.yearId, date: fromDay(query.date) };
    const [entries, files, names, plans, openFor] = await Promise.all([
      DiaryEntry.find(ofDay).lean(),
      diaryFilesOf(ofDay, caller.userId),
      subjectNames(tenantId, access.allotments.map((a) => a.subjectId)),
      Syllabus.find({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId }).lean(),
      diaryOpenOn(tenantId, query.date),
    ]);
    const open = openFor(unit.classId);
    const bySubject = new Map(entries.map((e) => [e.subjectId.toString(), e]));
    const chaptersOf = new Map(plans.map((p) => [p.subjectId.toString(), p.chapters]));
    const subjects = access.allotments
      .map((a) => {
        const e = bySubject.get(a.subjectId.toString());
        return {
          subjectId: a.subjectId.toString(),
          subjectName: names.get(a.subjectId.toString()) ?? "A subject",
          canWrite: access.subjects.has(a.subjectId.toString()),
          chapters: (chaptersOf.get(a.subjectId.toString()) ?? []).map(chapterDto),
          entry: e ? entryDto(e, files.get(diaryKey(e)) ?? [], caller.userId) : null,
          ...homeworkState(open),
        };
      })
      .sort((x, y) => x.subjectName.localeCompare(y.subjectName));
    return { classId: unit.classId, sectionId: unit.sectionId, label: await shownName(tenantId, unit), date: query.date, subjects };
  }

  static async saveDiary(tenantId: string, caller: Caller, input: SaveDiaryInput, uploads: DiaryUploads = {}) {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    const access = await accessTo(tenantId, caller, unit, [], input.date);
    if (!access.subjects.has(input.subjectId)) throw NOT_THEIR_SUBJECT();
    if (input.date > diaryToday()) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "The diary is written on the day or after it" }]);
    // A day of the school year the class is in: 2020 or next year is a wrong date, not a day of this class (QA 2026-12-12).
    const year = await AcademicYear.findOne({ _id: unit.yearId, tenantId: new Types.ObjectId(tenantId) }).select("startDate endDate").lean();
    if (year && (input.date < calendarDayOf(year.startDate) || input.date > calendarDayOf(year.endDate))) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "That day is not in the school year" }]);
    }
    // A teacher who was absent, or on leave, that day does not write that day's class work (QA 2026-12-12).
    const away = await ownAwayOn(tenantId, caller, unit.yearId, input.date);
    if (away) throw ApiError.badRequest(`You were ${away === "leave" ? "on leave" : "absent"} on this day, so you cannot write its class work or homework.`, "TEACHER_AWAY");
    const subjectId = new Types.ObjectId(input.subjectId);
    const plan = await Syllabus.findOne({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId, subjectId }).lean();
    // Checked before anything is written (no transactions).
    if (input.chapterId && !numberedChapter(plan?.chapters, input.chapterId)) throw CHAPTER_NOT_FOUND();
    const place = { ...unitFilter(tenantId, unit), date: fromDay(input.date), subjectId };
    // Only this subject's own photos of this day can be taken off.
    const earlier = await DiaryFile.find(place).select("part createdAt uploadedBy").lean();
    const removed = earlier.filter((f) => input.removeFileIds.includes(f._id.toString()));
    const added = DIARY_PARTS.flatMap((part) =>
      (uploads[`${part}Files`] ?? []).map((f) => ({ part, data: f.buffer, size: f.buffer.length, contentType: diaryFileType(f.buffer), fileName: diaryFileName(f.originalname) }))
    );
    const left = [...earlier.filter((f) => !removed.includes(f)), ...added];
    if (DIARY_PARTS.some((part) => left.filter((f) => f.part === part).length > MAX_FILES_PER_PART)) throw TOO_MANY();
    if (!input.taught && !input.homework && !input.chapterId && left.length === 0) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "taught", message: "Write what was taught or the homework" }]);
    }
    // The rule is the server's (services/diaryRules.ts): what is given is its giver's for 15 minutes, then a request; class work any time, the
    // homework (its words and photos) only until the next school day begins.
    const written = await DiaryEntry.findOne(place).lean();
    const open = (await diaryOpenOn(tenantId, input.date))(unit.classId);
    const homeworkChanged = input.homework !== (written?.homework ?? "") || [...added, ...removed].some((f) => f.part === "homework");
    if (!open && homeworkChanged) throw HOMEWORK_CLOSED();
    const wasChapter = written?.chapterId?.toString() ?? null;
    const nextChapter = input.chapterId === undefined ? wasChapter : input.chapterId || null;
    /** What was given and is different now; filling what was empty is not a change. */
    const changed = {
      taught: !!written && ((written.taught !== "" && written.taught !== input.taught) || (wasChapter !== null && nextChapter !== wasChapter)),
      homework: !!written && written.homework !== "" && written.homework !== input.homework,
    };
    const halves = (["taught", "homework"] as const).filter((half) => changed[half] && !halfUntil(written!, half, caller.userId));
    const lockedPhotos = removed.filter((f) => !changeableUntil(f, caller.userId));
    const locked: ChangeTarget[] = [
      ...halves.map((half) => ({ kind: "diary_entry" as const, targetId: written!._id.toString(), part: half })),
      ...lockedPhotos.map((f) => ({ kind: "diary_photo" as const, targetId: f._id.toString(), part: "photo" })),
    ];
    const lockedName = halves.length === 0 ? "This photo" : halves.length === 2 ? "This class work and homework" : halves[0] === "taught" ? "This class work" : "This homework";
    const now = new Date();
    const me = new Types.ObjectId(caller.userId);
    const after = { taught: input.taught, homework: input.homework, chapterId: nextChapter ? new Types.ObjectId(nextChapter) : null };
    /** When each half was given and by whom: new for a half that was empty, the writer's for one changed, nothing for one emptied. */
    const givenOf = (half: "taught" | "homework"): [Date | null, Types.ObjectId | null] => {
      const at = half === "taught" ? written?.taughtAt : written?.homeworkAt;
      const by = half === "taught" ? written?.taughtBy : written?.homeworkBy;
      if (!halfGiven(after, half)) return [null, null];
      if (!halfGiven(written, half) || (written![half] === "" && after[half] !== "")) return [now, me];
      return [at ?? null, changed[half] ? me : (by ?? null)];
    };
    const [taughtAt, taughtBy] = givenOf("taught");
    const [homeworkAt, homeworkBy] = givenOf("homework");
    const user = await User.findById(caller.userId).select("name").lean();
    // The new photos are stored first, so a storage failure changes nothing; they are taken out again if the diary is not written.
    const before = await withKeptFiles("diary", tenantId, added, async (kept) => {
      // After the giver's 15 minutes (docs/requests.md) a change takes the school admin or a request the admin accepted, one per half and per photo.
      await ChangeRequestService.unlockAll(tenantId, caller, locked, lockedName);
      const entry = await DiaryEntry.findOneAndUpdate(
        // Only onto what this save was checked against (two saves at once cannot both go in).
        { ...place, updatedAt: written ? { $eq: written.updatedAt } : { $exists: false } },
        {
          ...(changed.taught || changed.homework || (written && removed.length > 0) ? { $inc: { editCount: 1 } } : {}),
          $set: {
            academicYearId: unit.yearId,
            taught: input.taught,
            homework: input.homework,
            taughtAt,
            taughtBy,
            homeworkAt,
            homeworkBy,
            writtenBy: { name: user?.name ?? "The school", role: caller.role },
            ...(input.chapterId === undefined ? {} : { chapterId: input.chapterId ? new Types.ObjectId(input.chapterId) : null }),
          },
        },
        { upsert: true, new: false }
      )
        .lean()
        // Another save came in between: the entry is no longer the one this save was checked against.
        .catch((e: { code?: number }) => {
          throw e.code === 11000 ? DIARY_SAVED_MEANWHILE() : e;
        });
      if (kept.length > 0) await DiaryFile.insertMany(kept.map((f) => ({ ...place, ...f, academicYearId: unit.yearId, uploadedBy: me })));
      return entry;
    });
    if (removed.length > 0) await deleteFileRecords(DiaryFile, { ...place, _id: { $in: removed.map((f) => f._id) } });
    const earlierChapter = before?.chapterId?.toString() ?? null;
    const chapterId = input.chapterId === undefined ? earlierChapter : input.chapterId;
    const chapter = numberedChapter(plan?.chapters, chapterId);
    if (plan && chapter && input.chapterId && input.chapterDone !== undefined) {
      await Syllabus.updateOne(
        { _id: plan._id, tenantId: plan.tenantId, "chapters._id": chapter.chapter._id },
        { $set: { "chapters.$.completedOn": input.chapterDone ? (chapter.chapter.completedOn ?? fromDay(input.date)) : null } }
      );
    }
    // Saved again with the same words: the parents are not told twice.
    if (!before || before.taught !== input.taught || before.homework !== input.homework || earlierChapter !== chapterId || added.length > 0 || removed.length > 0) {
      const subjectName = (await subjectNames(tenantId, [input.subjectId])).get(input.subjectId) ?? "A subject";
      Notify.diarySaved(tenantId, caller.userId, {
        unit,
        date: input.date,
        subjectName,
        taught: input.taught,
        homework: input.homework,
        homeworkPhoto: left.some((f) => f.part === "homework"),
        chapter: chapter ? chapterText(chapter) : null,
        by: user?.name ?? "The school",
      });
    }
    return WorkService.diaryDay(tenantId, caller, { classId: unit.classId, sectionId: unit.sectionId ?? "none", date: input.date });
  }

  // ---- Tests -------------------------------------------------------------------------------------------------------------------------
  /** The class's tests: the coming ones first (soonest first), then the ones held (latest first). */
  static async tests(tenantId: string, caller: Caller, query: UnitQuery) {
    const unit = await resolveUnit(tenantId, query.classId, query.sectionId === "none" ? null : query.sectionId);
    await accessTo(tenantId, caller, unit);
    const tests = await ClassTest.find({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId }).lean();
    const names = await subjectNames(tenantId, tests.map((t) => t.subjectId));
    const today = todayInIndia();
    const own = await ownSubjects(tenantId, caller, unit);
    const [off, children] = await Promise.all([offOfTests(tenantId, tests), childrenOf(tenantId, unit)]);
    const here = children.map((c) => c.id);
    const takers = await takersOf(new Types.ObjectId(tenantId), unit.yearId, here);
    const items = tests.map((t) => testDto(t, names, own.has(t.subjectId.toString()), off, onTest(takers, t, here)));
    const coming = items.filter((t) => t.date >= today && !t.hasMarks).sort((a, b) => a.date.localeCompare(b.date));
    const held = items.filter((t) => !coming.includes(t)).sort((a, b) => b.date.localeCompare(a.date));
    return { label: await shownName(tenantId, unit), items: [...coming, ...held] };
  }

  /**
   * Every class test the caller may see (2026-12-09, the Class tests tab of the Result pages): the school's all of them; a teacher's those of the
   * classes they hold or teach in, each saying whether they write its marks (only the teacher of the subject sets a test and enters its marks: the class
   * teacher and the school read it). `classes` are the classes and subjects a teacher may set a test for; the school sets none. Coming tests first
   * (soonest first), then the held (latest first).
   */
  static async allTests(tenantId: string, caller: Caller) {
    const school = new Types.ObjectId(tenantId);
    const yearId = await AcademicYearService.activeYearId(tenantId);
    const none = { items: [], classes: [] };
    if (!yearId) return none;
    const keyOf = (u: { classId: Types.ObjectId | string; sectionId: Types.ObjectId | string | null }) => `${u.classId}:${u.sectionId ?? ""}`;
    const [units, allotments, tests] = await Promise.all([
      activeUnits(tenantId),
      Allotment.find({ tenantId: school, academicYearId: yearId }).select("classId sectionId subjectId teacherId").lean(),
      ClassTest.find({ tenantId: school, academicYearId: yearId }).lean(),
    ]);
    // What each class (section) has and what the caller may write there.
    const allotted = new Map<string, Set<string>>();
    for (const a of allotments) allotted.set(keyOf(a), (allotted.get(keyOf(a)) ?? new Set()).add(a.subjectId.toString()));
    let sees = allotted;
    let writes = new Map<string, Set<string>>();
    if (!worksOnAllClasses(caller)) {
      const teacher = caller.role === "teacher" ? await teacherOfUser(tenantId, caller.userId) : null;
      if (!teacher) return none;
      const heads = new Set((await classTeacherUnits(tenantId, teacher._id)).map(keyOf));
      const own = new Map<string, Set<string>>();
      for (const a of allotments) if (a.teacherId?.equals(teacher._id)) own.set(keyOf(a), (own.get(keyOf(a)) ?? new Set()).add(a.subjectId.toString()));
      // And the subjects the published timetable puts them on (access.ts timetableTeaching).
      for (const t of await timetableTeaching(tenantId, teacher._id)) own.set(keyOf(t), (own.get(keyOf(t)) ?? new Set()).add(t.subjectId.toString()));
      writes = own;
      // Given "every class's class tests": they see all of them, and still write only their own.
      if (!worksOnAllClasses(caller, "classtests.view")) {
        sees = new Map();
        for (const key of new Set([...heads, ...own.keys()])) sees.set(key, heads.has(key) ? (allotted.get(key) ?? new Set()) : (own.get(key) ?? new Set()));
      }
    }
    const unitOf = new Map(units.map((u) => [keyOf(u), u]));
    const shown = tests.filter((t) => sees.has(keyOf(t)) && unitOf.has(keyOf(t)));
    const names = await subjectNames(tenantId, [...shown.map((t) => t.subjectId), ...[...writes.values()].flatMap((set) => [...set])]);
    const childrenIn = new Map<string, Set<string>>();
    for (const key of new Set(shown.map(keyOf))) childrenIn.set(key, new Set((await childrenOf(tenantId, unitOf.get(key)!)).map((c) => c.id)));
    const off = await offOfTests(tenantId, shown);
    const today = todayInIndia();
    const takers = await takersOf(school, yearId, [...childrenIn.values()].flatMap((ids) => [...ids]));
    const items = shown.map((t) => {
      const key = keyOf(t);
      const on = onTest(takers, t, childrenIn.get(key) ?? []);
      return { ...testDto(t, names, writes.get(key)?.has(t.subjectId.toString()) ?? false, off, on), classId: t.classId.toString(), sectionId: t.sectionId?.toString() ?? null, label: unitOf.get(key)!.label, by: t.createdBy.name, children: on.size };
    });
    const coming = items.filter((t) => t.date >= today && !t.hasMarks).sort((a, b) => a.date.localeCompare(b.date));
    const held = items.filter((t) => !coming.includes(t)).sort((a, b) => b.date.localeCompare(a.date));
    const classes = worksOnAllClasses(caller)
      ? []
      : units
          .filter((u) => (writes.get(keyOf(u))?.size ?? 0) > 0)
          .map((u) => ({
            classId: u.classId,
            sectionId: u.sectionId,
            label: u.label,
            subjects: [...writes.get(keyOf(u))!].map((id) => ({ id, name: names.get(id) ?? "A subject" })).sort((a, b) => a.name.localeCompare(b.name)),
          }));
    return { items: [...coming, ...held], classes };
  }

  static async addTest(tenantId: string, caller: Caller, input: AddTestInput) {
    const unit = await resolveUnit(tenantId, input.classId, input.sectionId ?? null);
    await accessTo(tenantId, caller, unit);
    if (!(await ownSubjects(tenantId, caller, unit)).has(input.subjectId)) throw TEST_TEACHER_ONLY();
    await WorkService.checkTestDay(tenantId, unit, input.subjectId, input.date);
    const user = await User.findById(caller.userId).select("name").lean();
    const made = await ClassTest.create({
      ...unitFilter(tenantId, unit),
      academicYearId: unit.yearId,
      subjectId: new Types.ObjectId(input.subjectId),
      date: fromDay(input.date),
      topic: input.topic,
      maxMarks: input.maxMarks,
      createdBy: { name: user?.name ?? "The school", role: caller.role },
    }).catch(async (e: { code?: number }) => {
      throw e.code === 11000 ? await WorkService.testExists(tenantId, input.subjectId, input.date) : e;
    });
    const names = await subjectNames(tenantId, [made.subjectId]);
    const dto = testDto(made.toObject(), names, true);
    Notify.testAdded(tenantId, caller.userId, { unit, subjectName: dto.subjectName, date: dto.date, topic: dto.topic, maxMarks: dto.maxMarks, by: user?.name ?? "The school" });
    return dto;
  }

  private static async testExists(tenantId: string, subjectId: string, date: string) {
    const name = (await subjectNames(tenantId, [subjectId])).get(subjectId) ?? "This subject";
    return ApiError.conflict(`${name} already has a test on ${shortDay(date)}: change that one instead.`, "TEST_EXISTS");
  }

  /**
   * The day a test can be put on (2026-12-13), when it is set and when it is moved: a day of the running school year that has not passed, not a day off (a
   * Sunday, a holiday, a special day without classes for this class), not a day the class writes a full exam, and no other test of the
   * subject there.
   */
  private static async checkTestDay(tenantId: string, unit: Awaited<ReturnType<typeof resolveUnit>>, subjectId: string, date: string, self?: Types.ObjectId) {
    const year = await AcademicYear.findOne({ _id: unit.yearId, tenantId: new Types.ObjectId(tenantId) }).select("startDate endDate").lean();
    if (year && (date < calendarDayOf(year.startDate) || date > calendarDayOf(year.endDate))) {
      throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: "That day is not in the school year" }]);
    }
    if (dayPassed(date)) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "date", message: DAY_PASSED }]);
    const off = (await daysOffBetween(tenantId, date, date))(date, unit.classId);
    if (off) throw ApiError.conflict(`${off.message}: choose another day for the test.`, "NOT_A_SCHOOL_DAY");
    // An event (the calendar's, or a function of the school) for this class or for everyone (2026-12-18, the owner: "holidays, event mein koi test nahi").
    const event = (await eventsBetween(tenantId, date, date))(date, unit.classId);
    if (event) throw ApiError.conflict(`${shortDay(date)} has ${event.title}: choose another day for the test.`, "EVENT_DAY");
    // A class that writes a full exam that day has no lesson for a test (the exam gives way to nothing; exams/services/onDay.ts).
    const writing = (await examsOnDay(tenantId, unit.yearId, date)).classes.get(unit.classId);
    if (writing) throw ApiError.conflict(`${await shownName(tenantId, unit)} writes ${writing.names.join(" and ")} that day. Choose another day for the test.`, "EXAM_DAY");
    const there = await ClassTest.exists({ ...unitFilter(tenantId, unit), academicYearId: unit.yearId, subjectId: new Types.ObjectId(subjectId), date: fromDay(date), ...(self ? { _id: { $ne: self } } : {}) });
    if (there) throw await WorkService.testExists(tenantId, subjectId, date);
  }

  /** The subject's teacher moves a test, or changes its topic or what it is out of. Marks already in hold the day and the top steady. */
  static async updateTest(tenantId: string, caller: Caller, id: string, input: UpdateTestInput) {
    const { test, unit, canWrite } = await WorkService.testWithAccess(tenantId, caller, id);
    if (!canWrite) throw TEST_TEACHER_ONLY();
    const was = toDay(test.date);
    // Its day, topic and size change until it is held (2026-12-18): not once marks are in or its day has passed.
    if (test.marks.some(isEntered) || dayPassed(was)) throw TEST_LOCKED();
    const next = { date: input.date ?? was, topic: input.topic ?? test.topic, maxMarks: input.maxMarks ?? test.maxMarks };
    // Only a move is checked: a test whose day was declared a holiday afterwards can still have its topic changed.
    if (next.date !== was) await WorkService.checkTestDay(tenantId, unit, test.subjectId.toString(), next.date, test._id);
    if (next.date !== was || next.topic !== test.topic || next.maxMarks !== test.maxMarks) {
      await ClassTest.updateOne({ _id: test._id, tenantId: new Types.ObjectId(tenantId) }, { $set: { date: fromDay(next.date), topic: next.topic, maxMarks: next.maxMarks } }).catch(async (e: { code?: number }) => {
        throw e.code === 11000 ? await WorkService.testExists(tenantId, test.subjectId.toString(), next.date) : e;
      });
      const subjectName = (await subjectNames(tenantId, [test.subjectId])).get(test.subjectId.toString()) ?? "A subject";
      const user = await User.findById(caller.userId).select("name").lean();
      Notify.testChanged(tenantId, caller.userId, { unit, subjectName, ...next, by: user?.name ?? "The school" });
    }
    const saved = await ClassTest.findOne({ _id: test._id, tenantId: new Types.ObjectId(tenantId) }).lean();
    if (!saved) throw TEST_NOT_FOUND();
    return testDto(saved, await subjectNames(tenantId, [saved.subjectId]), true, await offOfTests(tenantId, [saved]));
  }

  private static async testWithAccess(tenantId: string, caller: Caller, id: string, reading = false, trusted = false) {
    const test = await ClassTest.findOne({ _id: id, tenantId: new Types.ObjectId(tenantId) }).lean();
    if (!test) throw TEST_NOT_FOUND();
    const unit = await resolveUnit(tenantId, test.classId.toString(), test.sectionId?.toString() ?? null);
    if (trusted) return { test, unit, canWrite: true };
    if (!(reading && worksOnAllClasses(caller, "classtests.view"))) await accessTo(tenantId, caller, unit);
    return { test, unit, canWrite: (await ownSubjects(tenantId, caller, unit)).has(test.subjectId.toString()) };
  }

  /** One test with each child of the class and their marks (empty until entered). */
  static async test(tenantId: string, caller: Caller, id: string, trusted = false) {
    const { test, unit, canWrite } = await WorkService.testWithAccess(tenantId, caller, id, true, trusted);
    const [children, names, off] = await Promise.all([childrenOf(tenantId, unit), subjectNames(tenantId, [test.subjectId]), offOfTests(tenantId, [test])]);
    const marks = new Map(test.marks.map((m) => [m.studentId.toString(), m]));
    const takers = await takersOf(new Types.ObjectId(tenantId), unit.yearId, children.map((c) => c.id));
    const on = onTest(takers, test, children.map((c) => c.id));
    const decides = await ChangeRequestService.mayDecide(tenantId, caller);
    const logs = logByChild(test.markLog);
    /** A child's mark that is in: whether it is locked for the caller, or until when it is theirs to change. */
    const lockOf = (id: string) => {
      const m = marks.get(id);
      const until = m && !decides ? markUntil(m, caller.userId) : null;
      return { locked: !decides && !!m && isEntered(m) && !until, ...(until ? { changeableUntil: until.toISOString() } : {}), history: logs.get(id) ?? [] };
    };
    return {
      ...testDto(test, names, canWrite, off, on),
      /** May write marks here: the subject's teacher; the school admin (whoever answers requests) once marks are in, to put them right. */
      canMark: canWrite || (decides && test.marks.some(isEntered)),
      classId: unit.classId,
      label: await shownName(tenantId, unit),
      /** Who set the test: the subject's teacher, as the list says it. */
      by: test.createdBy.name,
      students: children.filter((c) => on.has(c.id)).map((c) => ({ ...c, marks: marks.get(c.id)?.marks ?? null, absent: marks.get(c.id)?.absent ?? false, ...lockOf(c.id) })),
    };
  }

  /** Everything checked before a test's marks are written. A change request is checked with it when it is sent; `trusted`: one the school accepted. */
  static async prepareMarks(tenantId: string, caller: Caller, id: string, input: SaveMarksInput, trusted = false) {
    const { test, unit, canWrite } = await WorkService.testWithAccess(tenantId, caller, id, false, trusted);
    // The school admin puts marks that are in right (2026-12-29); entering them is the teacher's.
    if (!canWrite && !(test.marks.some(isEntered) && (await ChangeRequestService.mayDecide(tenantId, caller)))) throw TEST_TEACHER_ONLY();
    if (toDay(test.date) > todayInIndia()) throw ApiError.conflict("The marks are entered once the test is held.", "TEST_NOT_HELD");
    const over = input.marks.find((m) => m.marks !== null && m.marks > test.maxMarks);
    if (over) throw ApiError.badRequest("Invalid request data", "VALIDATION_ERROR", [{ path: "marks", message: `Marks are out of ${test.maxMarks}` }]);
    const names = new Map((await childrenOf(tenantId, unit)).map((c) => [c.id, c.name]));
    const children = new Set(names.keys());
    if (input.marks.some((m) => !children.has(m.studentId))) throw ApiError.badRequest("A child in this list is not in this class.", "NOT_IN_CLASS");
    // Nothing is written for a child who does not take the subject; taking away what is there is always allowed.
    const takers = await takersOf(new Types.ObjectId(tenantId), unit.yearId, input.marks.map((m) => m.studentId));
    const on = onTest(takers, test, children);
    if (input.marks.some((m) => (m.absent || m.marks !== null) && !on.has(m.studentId))) throw ApiError.badRequest("A child in this list does not take this subject.", "SUBJECT_NOT_TAKEN");
    return { test, unit, names };
  }

  /** `accepted`: the marks of a request, by who accepted it having seen them; `caller` is then the teacher who asked (docs/requests.md). */
  static async saveMarks(tenantId: string, caller: Caller, id: string, input: SaveMarksInput, accepted?: { by: string }) {
    const { test, unit, names } = await WorkService.prepareMarks(tenantId, caller, id, input, !!accepted);
    const given = new Map(input.marks.map((m) => [m.studentId, m]));
    // A mark that was entered and is now different (or taken away) is a change; a first mark for a child, or the same mark again, is not (2026-12-18).
    const old = new Map(test.marks.map((m) => [m.studentId.toString(), m]));
    const marksOf = (m: { marks: number | null; absent: boolean }) => (m.absent ? null : m.marks);
    const changedOnes = [...given.values()].filter((m) => {
      const was = old.get(m.studentId);
      return !!was && isEntered(was) && (was.marks !== marksOf(m) || was.absent !== m.absent);
    });
    const locked = changedOnes.filter((m) => !markUntil(old.get(m.studentId)!, caller.userId));
    if (!accepted && locked.length > 0) {
      const what = locked.length === 1 ? `The marks of ${names.get(locked[0].studentId) ?? "this child"}` : "The marks of these children";
      await ChangeRequestService.unlockAll(tenantId, caller, locked.map((m) => ({ kind: "test_marks", targetId: id, part: m.studentId })), what);
    }
    const now = new Date();
    const me = new Types.ObjectId(caller.userId);
    const isChanged = new Set(changedOnes.map((m) => m.studentId));
    /** The mark as it is kept: with when it was entered and who wrote it last. */
    const rowOf = (m: { studentId: string; marks: number | null; absent: boolean }): TestMark => {
      const next = { studentId: new Types.ObjectId(m.studentId), marks: marksOf(m), absent: m.absent };
      const was = old.get(m.studentId);
      if (!isEntered(next)) return { ...next, givenAt: null, givenBy: null };
      if (!was || !isEntered(was)) return { ...next, givenAt: now, givenBy: me };
      return { ...next, givenAt: was.givenAt ?? null, givenBy: isChanged.has(m.studentId) ? me : (was.givenBy ?? null) };
    };
    const user = await User.findById(caller.userId).select("name").lean();
    const log = logOf([...given.values()].map((m) => ({ studentId: m.studentId, from: resultText(old.get(m.studentId), test.maxMarks), to: resultText(m, test.maxMarks) })), caller, user?.name ?? "The school", now, accepted?.by);
    const kept = test.marks.filter((m) => !given.has(m.studentId.toString()));
    const next = [...kept, ...[...given.values()].map(rowOf)];
    // Only onto the marks this save was checked against.
    const wrote = await ClassTest.updateOne({ _id: test._id, tenantId: new Types.ObjectId(tenantId), updatedAt: test.updatedAt }, { $set: { marks: next }, ...(changedOnes.length > 0 ? { $inc: { marksChanges: 1 } } : {}), ...pushLog(log) });
    if (wrote.matchedCount === 0) throw MARKS_SAVED_MEANWHILE();
    const saved = await WorkService.test(tenantId, caller, id, !!accepted);
    // The parents of the children whose marks are new or different hear them; the others are not told again.
    const nameOf = new Map(saved.students.map((c) => [c.id, c.name]));
    const changed = input.marks
      .map((m) => ({ id: m.studentId, name: nameOf.get(m.studentId) ?? "Your child", marks: m.absent ? null : m.marks, absent: m.absent }))
      .filter((m) => (m.absent || m.marks !== null) && ((old.get(m.id)?.marks ?? null) !== m.marks || (old.get(m.id)?.absent ?? false) !== m.absent));
    Notify.marksSaved(tenantId, caller.userId, {
      unit,
      subjectName: saved.subjectName,
      date: saved.date,
      topic: saved.topic,
      maxMarks: saved.maxMarks,
      average: saved.average,
      by: user?.name ?? "The school",
      changed,
    });
    return saved;
  }

  static async removeTest(tenantId: string, caller: Caller, id: string) {
    const { test, unit, canWrite } = await WorkService.testWithAccess(tenantId, caller, id);
    if (!canWrite) throw TEST_TEACHER_ONLY();
    // Marks given to children stay (the owner's rule for exams too): a test that has them is not taken away.
    if (test.marks.some(isEntered)) throw ApiError.conflict("Marks are entered for this test, so it cannot be taken away.", "TEST_HAS_MARKS");
    await ClassTest.deleteOne({ _id: test._id, tenantId: new Types.ObjectId(tenantId) });
    const subjectName = (await subjectNames(tenantId, [test.subjectId])).get(test.subjectId.toString()) ?? "A subject";
    Notify.testRemoved(tenantId, caller.userId, { unit, subjectName, date: toDay(test.date), topic: test.topic });
  }

  // ---- For a parent ------------------------------------------------------------------------------------------------------------------
  private static async childUnit(tenantId: string, userId: string, studentId: string) {
    const { student } = await ParentService.childOf(tenantId, userId, studentId);
    const school = new Types.ObjectId(tenantId);
    const yearId = await AcademicYearService.activeYearId(school);
    const place = (await placesOf(school, yearId, [student._id])).get(student._id.toString());
    return { student, place, school, yearId };
  }

  /** The child's class's diary of a day (today when none is asked). */
  static async childDiary(tenantId: string, userId: string, studentId: string, date?: string) {
    const day = date ?? todayInIndia();
    const { place, school, yearId } = await WorkService.childUnit(tenantId, userId, studentId);
    if (!place || !yearId) return { date: day, entries: [], progress: [] };
    // The class of this session only: last session's children of the same class had their own diary.
    const unit = { tenantId: school, academicYearId: yearId, classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null };
    const [entries, plans] = await Promise.all([DiaryEntry.find({ ...unit, date: fromDay(day) }).lean(), Syllabus.find(unit).lean()]);
    const progress = await syllabusProgress(unit, plans);
    const [names, files] = await Promise.all([subjectNames(tenantId, [...entries.map((e) => e.subjectId), ...plans.map((p) => p.subjectId)]), diaryFilesOf({ ...unit, date: fromDay(day) })]);
    const nameOf = (id: Types.ObjectId) => names.get(id.toString()) ?? "A subject";
    const chaptersOf = new Map(plans.map((p) => [p.subjectId.toString(), p.chapters]));
    return {
      date: day,
      entries: entries
        .map((e) => {
          const found = numberedChapter(chaptersOf.get(e.subjectId.toString()), e.chapterId?.toString());
          return {
            subjectName: nameOf(e.subjectId),
            chapter: found ? { number: found.number, name: found.chapter.name, done: !!found.chapter.completedOn } : null,
            taught: e.taught,
            homework: e.homework,
            writtenBy: e.writtenBy.name,
            files: files.get(diaryKey(e)) ?? [],
          };
        })
        .sort((a, b) => a.subjectName.localeCompare(b.subjectName)),
      // How far each subject's chapters are, and the one going on.
      progress: progress.map(({ subjectId, ...p }) => ({ subjectName: nameOf(subjectId), ...p })).sort((a, b) => a.subjectName.localeCompare(b.subjectName)),
    };
  }

  /** One photo of the diary of the child's class; another class's is not there. */
  static async childDiaryFile(tenantId: string, userId: string, studentId: string, fileId: string) {
    const { place, school, yearId } = await WorkService.childUnit(tenantId, userId, studentId);
    if (!place || !yearId) throw DIARY_FILE_NOT_FOUND();
    const found = await DiaryFile.findOne({
      _id: fileId,
      tenantId: school,
      academicYearId: yearId,
      classId: new Types.ObjectId(place.classId),
      sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null,
    }).lean();
    if (!found) throw DIARY_FILE_NOT_FOUND();
    return { buffer: await fileBytes(found.storageKey, found.data), fileName: found.fileName, contentType: found.contentType };
  }

  /** The child's coming tests and their results (marks, percentage), with the average of the results. */
  static async childTests(tenantId: string, userId: string, studentId: string) {
    const { student, place, school, yearId } = await WorkService.childUnit(tenantId, userId, studentId);
    if (!place || !yearId) return { upcoming: [], results: [], average: null };
    const here = { classId: new Types.ObjectId(place.classId), sectionId: place.sectionId ? new Types.ObjectId(place.sectionId) : null };
    const written = { marks: { $elemMatch: { studentId: student._id, $or: [{ marks: { $ne: null } }, { absent: true }] } } };
    const tests = await ClassTest.find({ tenantId: school, academicYearId: yearId, $or: [here, written] }).lean();
    const names = await subjectNames(tenantId, tests.map((t) => t.subjectId));
    const today = todayInIndia();
    const off = await offOfTests(tenantId, tests);
    const upcoming: { id: string; subjectName: string; date: string; topic: string; maxMarks: number; holiday: string | null }[] = [];
    const results: { id: string; subjectName: string; date: string; topic: string; maxMarks: number; marks: number | null; absent: boolean; percent: number | null }[] = [];
    // Only the tests of the subjects the child takes (and any they were given marks in).
    const takers = await takersOf(school, yearId, [student._id]);
    for (const t of tests.filter((x) => onTest(takers, x, [student._id.toString()]).size > 0)) {
      const base = { id: t._id.toString(), subjectName: names.get(t.subjectId.toString()) ?? "A subject", date: toDay(t.date), topic: t.topic, maxMarks: t.maxMarks };
      const mine = t.marks.find((m) => m.studentId.equals(student._id));
      if (mine && isEntered(mine)) results.push({ ...base, marks: mine.absent ? null : mine.marks, absent: mine.absent, percent: mine.absent ? null : percentOf(mine.marks, t.maxMarks) });
      else if (base.date >= today) upcoming.push({ ...base, holiday: off.get(base.id) ?? null });
    }
    upcoming.sort((a, b) => a.date.localeCompare(b.date));
    results.sort((a, b) => b.date.localeCompare(a.date));
    return { upcoming, results, average: averageOf(results.map((r) => r.percent)) };
  }
}
