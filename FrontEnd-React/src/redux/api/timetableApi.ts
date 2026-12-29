import { createApi } from "@reduxjs/toolkit/query/react";
import { examsApi } from "./examsApi";
import type { ClassSubjects, TeacherMedium, WorksAlso, OneDayWritten, TeacherPeriodsRemove,
  ApiResponse,
  ArrangementDay,
  ArrangementInput,
  AttendanceCoverInput,
  HandBackInput,
  AllotmentView,
  AssignTeacherInput,
  AutofillAnswer,
  ClassTeacherAnswer,
  ClassTeacherInput,
  ClassDayInput,
  CopyAnswer,
  CopyInput,
  ExportPreview,
  GridCell,
  GridView,
  MyClassTimetable,
  MyWeek,
  TeacherTimings,
  ImportSheet,
  LessonTeacherInput,
  OverviewQuery,
  PublishedUnits,
  QuickAddSubjectsResult,
  ReplaceTeacherInput,
  SaveAllotmentsInput,
  SaveChoicesInput,
  SubjectChoices,
  SaveUnitTeachersInput,
  Schedule,
  ScheduleInput,
  SchoolDayInput,
  SpecialDay,
  SpecialDayInput,
  Subject,
  SubjectInput,
  TeacherImportResult,
  TeacherSettings,
  TeacherImportRowInput,
  TeacherChange,
  Teacher,
  TeacherClasses,
  TeacherInput,
  TeacherQuery,
  TeacherSummary,
  TeacherWeek,
  TeacherPeriodsEntry,
  TeacherPeriodsSaved,
  TimetableOverview,
  UnitRef,
  UpdateTeacherSettingsInput,
} from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { studentsApi } from "./studentsApi";
import { classroomApi } from "./classroomApi";
import { dashboardApi } from "./dashboardApi";

const sectionOf = (unit: UnitRef) => unit.sectionId ?? "none";
/** A class and the week of its timetable (2026-12-06). Week 1 is left out, so the request and its cache key are the ones there always were. */
export type GridRef = UnitRef & { week?: number };
const weekParam = (ref: GridRef) => (ref.week && ref.week > 1 ? { week: ref.week } : {});
export const unitTag = (unit: UnitRef) => `${unit.classId}:${sectionOf(unit)}`;

/**
 * Subjects, teachers, the school's timings and every class's timetable, and which request each screen really needs.
 *
 * Reads, each with its own tag so a change refreshes only what it changed:
 *   Subject / Teacher / Schedule   the school's lists (one read each, shared by every page that needs them)
 *   Allotment                      what one class (or section) studies
 *   Overview                       the set-up at a glance (the flow page)
 *   TeacherWeek                    one teacher's week
 * The class's timetable (`getGrid`) is the workspace of its page: it is read when the page opens and not kept after it closes
 * (`keepUnusedDataFor: 0`), so opening another class never shows a copy that other classes' changes have made out of date. Saving a
 * timetable puts the server's answer into that read, so saving asks for nothing again.
 */
/** The calendar and the dashboard show the special days: read again when one changes. */
const refreshSpecial = (dispatch: (action: ReturnType<typeof classroomApi.util.invalidateTags> | ReturnType<typeof dashboardApi.util.invalidateTags>) => unknown) => {
  dispatch(classroomApi.util.invalidateTags(["Calendar"]));
  dispatch(dashboardApi.util.invalidateTags(["Dashboard"]));
};

export const timetableApi = createApi({
  reducerPath: "timetableApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["TeacherMediums", "Subject", "Teacher", "Schedule", "Allotment", "Overview", "TeacherWeek", "Grid", "TeacherSettings", "SpecialDays", "Arrangement", "TeacherTimings", "SubjectChoices"],
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    // ---- Subjects -------------------------------------------------------------------------------------------------------------------
    getSubjects: build.query<ApiResponse<{ items: Subject[] }>, "active" | "archived" | "all">({
      query: (status) => ({ url: "/subjects", params: { status } }),
      providesTags: ["Subject"],
    }),
    // Every class with what it studies, in one read (the Subjects page).
    getSubjectsByClass: build.query<ApiResponse<{ classes: ClassSubjects[] }>, void>({
      query: () => "/subjects/by-class",
      providesTags: ["Subject", "Allotment"],
    }),
    createSubject: build.mutation<ApiResponse<Subject>, SubjectInput>({
      query: (body) => ({ url: "/subjects", method: "POST", body }),
      invalidatesTags: ["Subject", "Overview"],
    }),
    quickAddSubjects: build.mutation<ApiResponse<QuickAddSubjectsResult>, string[]>({
      query: (names) => ({ url: "/subjects/quick-add", method: "POST", body: { names } }),
      invalidatesTags: ["Subject", "Overview"],
    }),
    updateSubject: build.mutation<ApiResponse<Subject>, { id: string } & Partial<SubjectInput> & { isActive?: boolean }>({
      query: ({ id, ...body }) => ({ url: `/subjects/${id}`, method: "PATCH", body }),
      // A renamed subject is renamed in every class's list and timetable that shows it.
      invalidatesTags: ["Subject", "Overview", "Allotment", "Teacher"],
    }),

    // ---- Teachers -------------------------------------------------------------------------------------------------------------------
    getTeachers: build.query<ApiResponse<{ items: Teacher[] }>, TeacherQuery>({
      query: (params) => ({ url: "/staff/teachers", params }),
      providesTags: ["Teacher"],
    }),
    // The numbers on top of the Teacher page: the school's, whatever the filters (a class given or taken changes them too).
    getTeacherSummary: build.query<ApiResponse<TeacherSummary>, void>({
      query: () => "/staff/teachers/summary",
      providesTags: ["Teacher", "Allotment"],
    }),
    // One teacher with everything about them (their page and the change form).
    getTeacher: build.query<ApiResponse<Teacher>, string>({
      query: (id) => `/staff/teachers/${id}`,
      providesTags: ["Teacher"],
    }),
    // The signed-in teacher's own record (a teacher's home).
    getMyTeacher: build.query<ApiResponse<Teacher>, void>({
      query: () => "/staff/teachers/me",
      providesTags: ["Teacher"],
    }),
    createTeacher: build.mutation<ApiResponse<Teacher>, TeacherInput>({
      query: (body) => ({ url: "/staff/teachers", method: "POST", body }),
      invalidatesTags: ["Teacher", "Overview"],
    }),
    // `emptiedPeriods`: set when a teacher who left had stood in at periods nobody else could take.
    updateTeacher: build.mutation<ApiResponse<Teacher & { emptiedPeriods?: number }>, { id: string } & TeacherInput>({
      query: ({ id, ...body }) => ({ url: `/staff/teachers/${id}`, method: "PATCH", body }),
      // The timetables too: a teacher who leaves is taken off them.
      invalidatesTags: (_result, _error, { isActive }) => ["Teacher", "Overview", "Allotment", "TeacherWeek", "Grid", ...(isActive === undefined ? [] : (["TeacherMediums"] as const))],
    }),

    // Give login access (2026-11-26): a login (the teacher's email, or `email` typed now) with an emailed invitation; for a Pending login the
    // invitation again; for a login that works a link to choose a new password.
    giveTeacherLogin: build.mutation<ApiResponse<Teacher>, { id: string; email?: string }>({
      query: ({ id, ...body }) => ({ url: `/staff/teachers/${id}/login`, method: "POST", body }),
      invalidatesTags: ["Teacher"],
    }),
    /** Reset login (the school admin): the password is taken back and the login starts again on this email. */
    resetTeacherLogin: build.mutation<ApiResponse<Teacher>, { id: string; email: string }>({
      query: ({ id, ...body }) => ({ url: `/staff/teachers/${id}/login/reset`, method: "POST", body }),
      invalidatesTags: ["Teacher"],
    }),
    // Where a teacher teaches, in a school with more than one medium, and adding them to another with the login they have.
    getTeacherMediums: build.query<ApiResponse<{ items: TeacherMedium[] }>, string>({
      query: (id) => `/staff/teachers/${id}/mediums`,
      providesTags: ["TeacherMediums"],
    }),
    /** The other boards / branches they still work on: asked when they leave, and for one who left, before an experience letter. */
    getTeacherWorksAlso: build.query<ApiResponse<{ items: WorksAlso[] }>, string>({
      query: (id) => `/staff/teachers/${id}/works-also`,
      providesTags: ["TeacherMediums"],
    }),
    addTeacherToMedium: build.mutation<ApiResponse<{ items: TeacherMedium[] }>, { id: string; mediumId: string }>({
      query: ({ id, mediumId }) => ({ url: `/staff/teachers/${id}/mediums`, method: "POST", body: { mediumId } }),
      invalidatesTags: ["TeacherMediums"],
    }),
    // What a teacher has been given (their page): class teacher of, and the subjects of classes they teach.
    getTeacherClasses: build.query<ApiResponse<TeacherClasses>, string>({
      query: (id) => `/staff/teachers/${id}/classes`,
      providesTags: ["Teacher", "Allotment"],
    }),
    // The class teacher of a section (a class's page or a teacher's page); the class pages (School Class) read it too.
    setHelperTeacher: build.mutation<ApiResponse<{ helper: { id: string; name: string } | null }>, UnitRef & { teacherId: string | null }>({
      query: (body) => ({ url: "/staff/class-teachers/helper", method: "PUT", body }),
      invalidatesTags: ["Teacher"],
    }),
    setClassTeacher: build.mutation<ApiResponse<ClassTeacherAnswer>, ClassTeacherInput>({
      query: (body) => ({ url: "/staff/class-teachers", method: "PUT", body }),
      invalidatesTags: ["Teacher"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(studentsApi.util.invalidateTags(["Capacity"]));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    // One subject's teacher in one unit, the rest of its list as it is: the timetable reads the same list.
    assignTeacher: build.mutation<ApiResponse<AllotmentView>, AssignTeacherInput>({
      query: (body) => ({ url: "/subjects/allotments/teacher", method: "PUT", body }),
      invalidatesTags: ["Teacher", "Allotment", "Overview", "Subject", "TeacherWeek", "Grid"],
    }),
    // The school's own fields for its teachers (one read, kept until they are changed).
    getTeacherSettings: build.query<ApiResponse<TeacherSettings>, void>({
      query: () => "/staff/teachers/settings",
      providesTags: ["TeacherSettings"],
    }),
    // What the Export page shows before the file is made: the first teachers (or one sample row for a school with none) in every column.
    getTeacherExportPreview: build.query<ApiResponse<ExportPreview>, TeacherQuery>({
      query: (params) => ({ url: "/staff/teachers/export/preview", params: Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined && value !== "")) }),
      providesTags: ["Teacher"],
    }),
    updateTeacherSettings: build.mutation<ApiResponse<TeacherSettings>, UpdateTeacherSettingsInput>({
      query: (body) => ({ url: "/staff/teachers/settings", method: "PUT", body }),
      // The answer is the list as it is now: it is put into the read.
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getTeacherSettings", undefined, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    // Bringing many teachers in from a file (Teacher > Bulk upload): the file is read (nothing is kept), then its rows are made in parts of 10.
    // Nothing is marked stale by a part: the page sends every part and then refreshes once (`refreshAfterTeacherImport`).
    readTeacherFile: build.mutation<ApiResponse<ImportSheet>, FormData>({
      query: (body) => ({ url: "/staff/teachers/import/read", method: "POST", body }),
    }),
    importTeachers: build.mutation<ApiResponse<TeacherImportResult>, { rows: TeacherImportRowInput[] }>({
      query: (body) => ({ url: "/staff/teachers/import", method: "POST", body }),
    }),
    // A class's Save button (2026-11-06): its class teacher and the main + backup teachers of the subjects changed, all or nothing.
    saveUnitTeachers: build.mutation<ApiResponse<AllotmentView & { classTeacher: { id: string; name: string } | null }>, SaveUnitTeachersInput>({
      query: (body) => ({ url: "/subjects/allotments/teachers", method: "PUT", body }),
      // The answer is the unit's list as it is now: it is put into the read (no second read); the week below it is read again.
      invalidatesTags: ["Teacher", "Overview", "Subject", "TeacherWeek", "Grid"],
      async onQueryStarted(input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getAllotments", { classId: input.classId, sectionId: input.sectionId }, () => data));
          dispatch(studentsApi.util.invalidateTags(["Capacity"]));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    // ---- The school's timings -------------------------------------------------------------------------------------------------------
    getSchedules: build.query<ApiResponse<{ items: Schedule[] }>, void>({
      query: () => "/timetable/schedules",
      providesTags: ["Schedule"],
    }),
    createSchedule: build.mutation<ApiResponse<Schedule>, ScheduleInput>({
      query: (body) => ({ url: "/timetable/schedules", method: "POST", body }),
      invalidatesTags: ["Schedule", "Overview", "Allotment"],
    }),
    updateSchedule: build.mutation<ApiResponse<Schedule>, { id: string } & Partial<ScheduleInput>>({
      query: ({ id, ...body }) => ({ url: `/timetable/schedules/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Schedule", "Overview", "Allotment", "TeacherWeek"],
    }),
    /** The whole week for all classes in one save; the answer (every timing as it is now) is put into the read, so nothing is asked again. */
    saveSchoolDay: build.mutation<ApiResponse<{ items: Schedule[] }>, SchoolDayInput>({
      query: (body) => ({ url: "/timetable/school-day", method: "PUT", body }),
      invalidatesTags: ["Overview", "Allotment", "TeacherWeek"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getSchedules", undefined, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** A class's own days (more or fewer periods, a holiday) in one save; the answer (every timing as it is now) is put into the read. */
    saveClassDay: build.mutation<ApiResponse<{ items: Schedule[] }>, ClassDayInput>({
      query: (body) => ({ url: "/timetable/class-day", method: "PUT", body }),
      invalidatesTags: ["Overview", "Allotment", "TeacherWeek"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getSchedules", undefined, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** A department follows the school's timing again; the answer (every timing as it is now) is put into the read. */
    removeDepartmentDay: build.mutation<ApiResponse<{ items: Schedule[] }>, string>({
      query: (departmentId) => ({ url: `/timetable/school-day/${departmentId}`, method: "DELETE" }),
      invalidatesTags: ["Overview", "Allotment", "TeacherWeek"],
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getSchedules", undefined, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    deleteSchedule: build.mutation<ApiResponse<{ id: string }>, string>({
      query: (id) => ({ url: `/timetable/schedules/${id}`, method: "DELETE" }),
      invalidatesTags: ["Schedule", "Overview", "Allotment", "TeacherWeek"],
    }),

    // ---- What each class studies ----------------------------------------------------------------------------------------------------
    // A class's list is the workspace of its page (like its timetable): read when the page opens, not kept after it closes.
    getAllotments: build.query<ApiResponse<AllotmentView>, UnitRef>({
      query: (unit) => ({ url: "/subjects/allotments", params: { classId: unit.classId, sectionId: sectionOf(unit) } }),
      providesTags: ["Allotment"],
      keepUnusedDataFor: 0,
    }),
    /** Saving answers with the list as it is now, which is put into the read, so saving asks for nothing again. */
    saveAllotments: build.mutation<ApiResponse<AllotmentView>, SaveAllotmentsInput>({
      query: (body) => ({ url: "/subjects/allotments", method: "PUT", body }),
      invalidatesTags: ["Overview", "Subject", "Teacher", "TeacherWeek"],
      async onQueryStarted(input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getAllotments", { classId: input.classId, sectionId: input.sectionId }, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),

    // ---- Which child takes which subject (2026-12-22) ------------------------------------------------------------------------------
    getSubjectChoices: build.query<ApiResponse<SubjectChoices>, UnitRef>({
      query: (unit) => ({ url: "/subjects/choices", params: { classId: unit.classId, sectionId: sectionOf(unit) } }),
      providesTags: ["SubjectChoices", "Allotment"],
      keepUnusedDataFor: 0,
    }),
    /** Marks sheets and results list children by what they take, so they are read again after a save. */
    saveSubjectChoices: build.mutation<ApiResponse<SubjectChoices>, SaveChoicesInput>({
      query: (body) => ({ url: "/subjects/choices", method: "PUT", body }),
      invalidatesTags: ["SubjectChoices"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          await queryFulfilled;
          dispatch(examsApi.util.invalidateTags(["MarksSheet", "Results", "ClassExams", "TeacherExams"]));
        } catch {
          // The window shows the reason.
        }
      },
    }),

    // ---- A class's weekly timetable -------------------------------------------------------------------------------------------------
    // My class's Time table: the published week of the classes the teacher holds a post in, with today's lessons.
    getMyClassTimetable: build.query<ApiResponse<{ items: MyClassTimetable[] }>, void>({
      query: () => ({ url: "/timetable/my-class" }),
      providesTags: ["Grid"],
    }),
    // Teacher timings: when each department's teachers come and leave. A save answers with the list as it is now, put into the read.
    getTeacherTimings: build.query<ApiResponse<TeacherTimings>, void>({
      query: () => "/timetable/teacher-timings",
      providesTags: ["TeacherTimings"],
    }),
    saveTeacherTiming: build.mutation<ApiResponse<TeacherTimings>, { departmentId: string; start: string; end: string; days: number[]; anyway?: boolean }>({
      query: ({ departmentId, ...body }) => ({ url: `/timetable/teacher-timings/${departmentId}`, method: "PUT", body }),
      invalidatesTags: ["TeacherWeek"],
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getTeacherTimings", undefined, () => data));
        } catch {
          // The window shows the reason.
        }
      },
    }),
    removeTeacherTiming: build.mutation<ApiResponse<TeacherTimings>, string>({
      query: (departmentId) => ({ url: `/timetable/teacher-timings/${departmentId}`, method: "DELETE" }),
      invalidatesTags: ["TeacherWeek"],
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getTeacherTimings", undefined, () => data));
        } catch {
          // The window shows the reason.
        }
      },
    }),
    // A teacher's own periods: what they teach when, and where they are free.
    getMyWeek: build.query<ApiResponse<MyWeek>, void>({
      query: () => ({ url: "/timetable/my-week" }),
      providesTags: ["TeacherWeek"],
    }),
    // One day of those periods, any date, with that day's arrangement (the date arrows on a teacher's home).
    getMyDay: build.query<ApiResponse<MyWeek["today"]>, string>({
      query: (date) => ({ url: "/timetable/my-day", params: { date } }),
      providesTags: ["TeacherWeek"],
    }),
    getGrid: build.query<ApiResponse<GridView>, GridRef>({
      query: (unit) => ({ url: "/timetable/grid", params: { classId: unit.classId, sectionId: sectionOf(unit), ...weekParam(unit) } }),
      // Only a change of who teaches (a class's Save, one subject's teacher, a teacher replaced) asks for the week again.
      providesTags: ["Grid"],
      keepUnusedDataFor: 0,
    }),
    // One period of one date for another teacher, and taking that back (2026-12-10): the week itself is not changed.
    saveOneDay: build.mutation<ApiResponse<GridView & { written?: OneDayWritten[] }>, UnitRef & ({ date: string } | { dates: string[] }) & { period: number; subjectId: string; teacherId: string }>({
      query: (body) => ({ url: "/timetable/one-day", method: "PUT", body }),
      invalidatesTags: ["Grid", "TeacherWeek"],
    }),
    removeOneDay: build.mutation<ApiResponse<GridView>, string>({
      query: (id) => ({ url: `/timetable/one-day/${id}`, method: "DELETE" }),
      invalidatesTags: ["Grid", "TeacherWeek"],
    }),
    saveGrid: build.mutation<ApiResponse<GridView>, GridRef & { cells: GridCell[]; style?: GridView["style"]; changes?: TeacherChange[]; clearTeachers?: boolean }>({
      query: (body) => ({ url: "/timetable/grid", method: "PUT", body }),
      invalidatesTags: ["Overview", "TeacherWeek", "Teacher"],
      async onQueryStarted(unit, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getGrid", { classId: unit.classId, sectionId: unit.sectionId, ...weekParam(unit) }, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** One period of one lesson for another teacher, from the clash list of the timings page. */
    changeLessonTeacher: build.mutation<ApiResponse<GridView>, LessonTeacherInput>({
      query: (body) => ({ url: "/timetable/lesson-teacher", method: "PUT", body }),
      invalidatesTags: ["Overview", "TeacherWeek", "Teacher", "Grid"],
    }),
    /** A week (2 to 4) goes back to following Week 1: its own timetable is taken away. */
    // The teacher stays in this period: the other classes' lessons that have them then are taken out (2026-12-25).
    freeTeacher: build.mutation<ApiResponse<{ taken: { label: string; week: number; day: number; period: number; subjectName: string }[] }>, GridRef & { week: number; day: number; period: number; teacherId: string }>({
      query: (body) => ({ url: "/timetable/grid/free-teacher", method: "POST", body: { ...body, sectionId: body.sectionId ?? null } }),
      invalidatesTags: ["Grid", "Overview", "TeacherWeek", "Teacher"],
    }),
    // Reset timetable (2026-12-25): the week and the weeks ticked with it are emptied, or lose their teachers; their one-day changes go too.
    resetGrid: build.mutation<ApiResponse<GridView>, GridRef & { week: number; alsoWeeks: number[]; teachersOnly: boolean }>({
      query: (body) => ({ url: "/timetable/grid/reset", method: "POST", body: { ...body, sectionId: body.sectionId ?? null } }),
      // As a Save: the week on screen takes the answer; another week is read again when it is opened (its read is not kept).
      invalidatesTags: ["Overview", "TeacherWeek", "Teacher"],
      async onQueryStarted(unit, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getGrid", { classId: unit.classId, sectionId: unit.sectionId, ...weekParam(unit) }, () => data));
        } catch {
          // The window shows the reason.
        }
      },
    }),
    // `keep: "clashes"` (2026-12-25): the periods that would clash keep what the week has; the rest becomes Week 1's.
    resetGridWeek: build.mutation<ApiResponse<GridView>, GridRef & { week: number; keep?: "clashes" | "teachers" }>({
      query: (unit) => ({ url: "/timetable/grid/week", method: "DELETE", params: { classId: unit.classId, sectionId: sectionOf(unit), week: unit.week, ...(unit.keep ? { keep: unit.keep } : {}) } }),
      invalidatesTags: ["Overview", "TeacherWeek", "Teacher"],
      async onQueryStarted(unit, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getGrid", { classId: unit.classId, sectionId: unit.sectionId, ...weekParam(unit) }, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** The program's proposal for the empty periods; nothing is stored, so nothing is invalidated. */
    autofillGrid: build.mutation<ApiResponse<AutofillAnswer>, UnitRef & { cells: GridCell[]; seed?: number }>({
      query: (body) => ({ url: "/timetable/grid/autofill", method: "POST", body }),
    }),
    copyGrid: build.mutation<ApiResponse<CopyAnswer>, CopyInput>({
      query: (body) => ({ url: "/timetable/grid/copy", method: "POST", body }),
      invalidatesTags: ["Overview", "TeacherWeek"],
    }),

    // ---- Teachers' weeks, the overview ----------------------------------------------------------------------------------------------
    // A teacher id alone: the week today is in; with `week` (2026-12-26, the tabs above the teacher's timetable): Week 1 to 4.
    getTeacherWeek: build.query<ApiResponse<TeacherWeek>, string | { id: string; week?: number }>({
      query: (arg) => (typeof arg === "string" ? `/timetable/teachers/${arg}` : { url: `/timetable/teachers/${arg.id}`, params: arg.week ? { week: arg.week } : {} }),
      providesTags: ["TeacherWeek"],
      keepUnusedDataFor: 0,
    }),
    // The teacher's Assign class window (2026-12-26): several classes' subjects and periods at once, all or none.
    placeTeacherPeriods: build.mutation<ApiResponse<TeacherPeriodsSaved>, { id: string; entries: TeacherPeriodsEntry[] }>({
      query: ({ id, entries }) => ({ url: `/timetable/teachers/${id}/periods`, method: "PUT", body: { entries } }),
      invalidatesTags: ["Teacher", "Allotment", "Overview", "TeacherWeek", "Grid"],
    }),
    removeTeacherPeriods: build.mutation<ApiResponse<{ removed: number }>, { id: string } & TeacherPeriodsRemove>({
      query: ({ id, ...body }) => ({ url: `/timetable/teachers/${id}/periods/remove`, method: "POST", body }),
      invalidatesTags: ["Teacher", "Allotment", "Overview", "TeacherWeek", "Grid"],
    }),
    replaceTeacher: build.mutation<ApiResponse<{ allotments: number; lessons: number }>, { id: string } & ReplaceTeacherInput>({
      query: ({ id, ...body }) => ({ url: `/timetable/teachers/${id}/replace`, method: "POST", body }),
      invalidatesTags: ["Teacher", "Allotment", "Overview", "TeacherWeek", "Grid", "TeacherMediums"],
    }),
    /** The days with a timing of their own (a PTM, a half day), by date (2026-11-22). */
    getSpecialDays: build.query<ApiResponse<{ items: SpecialDay[] }>, void>({
      query: () => "/timetable/special-days",
      providesTags: ["SpecialDays"],
    }),
    saveSpecialDay: build.mutation<ApiResponse<SpecialDay>, SpecialDayInput & { id?: string }>({
      query: ({ id, ...body }) => (id ? { url: `/timetable/special-days/${id}`, method: "PATCH", body } : { url: "/timetable/special-days", method: "POST", body }),
      invalidatesTags: ["SpecialDays", "Arrangement"],
      // The calendar and the dashboard show special days too.
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        await queryFulfilled.then(() => refreshSpecial(dispatch), () => undefined);
      },
    }),
    removeSpecialDay: build.mutation<ApiResponse<null>, string>({
      query: (id) => ({ url: `/timetable/special-days/${id}`, method: "DELETE" }),
      invalidatesTags: ["SpecialDays", "Arrangement"],
      async onQueryStarted(_id, { dispatch, queryFulfilled }) {
        await queryFulfilled.then(() => refreshSpecial(dispatch), () => undefined);
      },
    }),
    /** One day's arrangement: who is away, their periods, the teachers free then (2026-11-22). */
    getArrangement: build.query<ApiResponse<ArrangementDay>, string>({
      query: (date) => ({ url: "/timetable/arrangements", params: { date } }),
      providesTags: ["Arrangement"],
    }),
    /** A substitute for one lesson today (or none); the answer is the day as it is now, put straight into the read. */
    saveArrangement: build.mutation<ApiResponse<ArrangementDay>, ArrangementInput>({
      query: (body) => ({ url: "/timetable/arrangements", method: "PUT", body }),
      async onQueryStarted(input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getArrangement", input.date, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** The teacher who was away has come and takes the rest of a period the substitute is taking; the answer is the day as it is now. */
    handBackPeriod: build.mutation<ApiResponse<ArrangementDay>, HandBackInput>({
      query: (body) => ({ url: "/timetable/arrangements/hand-back", method: "POST", body }),
      async onQueryStarted(input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getArrangement", input.date, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** The teacher who takes a class's student attendance on a day its class teacher is away (or none); the answer is the day as it is now. */
    saveAttendanceCover: build.mutation<ApiResponse<ArrangementDay>, AttendanceCoverInput>({
      query: (body) => ({ url: "/timetable/arrangements/attendance", method: "PUT", body }),
      async onQueryStarted(input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(timetableApi.util.updateQueryData("getArrangement", input.date, () => data));
        } catch {
          // The page shows the reason.
        }
      },
    }),
    /** The set-up at a glance; the class list is filtered by the server (by name, by where the timetable stands). */
    getOverview: build.query<ApiResponse<TimetableOverview>, OverviewQuery>({
      query: (params) => ({ url: "/timetable/overview", params }),
      providesTags: ["Overview"],
    }),
    getPublishedUnits: build.query<ApiResponse<PublishedUnits>, void>({
      query: () => "/timetable/published",
      providesTags: ["Overview"],
    }),
  }),
});

export const {
  useGetSubjectsQuery,
  usePlaceTeacherPeriodsMutation,
  useGetSubjectsByClassQuery,
  useCreateSubjectMutation,
  useQuickAddSubjectsMutation,
  useUpdateSubjectMutation,
  useGetTeachersQuery,
  useGetTeacherSummaryQuery,
  useGetTeacherQuery,
  useGetMyTeacherQuery,
  useGiveTeacherLoginMutation,
  useResetTeacherLoginMutation,
  useGetTeacherMediumsQuery,
  useGetTeacherWorksAlsoQuery,
  useAddTeacherToMediumMutation,
  useGetTeacherClassesQuery,
  useSetHelperTeacherMutation,
  useSetClassTeacherMutation,
  useRemoveTeacherPeriodsMutation,
  useAssignTeacherMutation,
  useSaveUnitTeachersMutation,
  useReadTeacherFileMutation,
  useGetTeacherSettingsQuery,
  useGetTeacherExportPreviewQuery,
  useUpdateTeacherSettingsMutation,
  useImportTeachersMutation,
  useCreateTeacherMutation,
  useUpdateTeacherMutation,
  useGetSchedulesQuery,
  useCreateScheduleMutation,
  useUpdateScheduleMutation,
  useSaveSchoolDayMutation,
  useSaveClassDayMutation,
  useRemoveDepartmentDayMutation,
  useDeleteScheduleMutation,
  useGetAllotmentsQuery,
  useSaveAllotmentsMutation,
  useGetSubjectChoicesQuery,
  useSaveSubjectChoicesMutation,
  useGetGridQuery,
  useGetMyClassTimetableQuery,
  useGetMyWeekQuery,
  useGetMyDayQuery,
  useGetTeacherTimingsQuery,
  useSaveTeacherTimingMutation,
  useRemoveTeacherTimingMutation,
  useSaveGridMutation,
  useChangeLessonTeacherMutation,
  useSaveOneDayMutation,
  useRemoveOneDayMutation,
  useResetGridWeekMutation,
  useFreeTeacherMutation,
  useResetGridMutation,
  useAutofillGridMutation,
  useCopyGridMutation,
  useGetTeacherWeekQuery,
  useReplaceTeacherMutation,
  useGetOverviewQuery,
  useGetPublishedUnitsQuery,
  useGetSpecialDaysQuery,
  useSaveSpecialDayMutation,
  useRemoveSpecialDayMutation,
  useGetArrangementQuery,
  useSaveArrangementMutation,
  useSaveAttendanceCoverMutation,
  useHandBackPeriodMutation,
} = timetableApi;

/** After a bulk upload of teachers: the teacher lists and numbers, and the subjects a file may have added, are read again (the ones on screen only). */
export const refreshAfterTeacherImport = () => timetableApi.util.invalidateTags(["Teacher", "Overview", "Subject"]);
