import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, AttendanceAccess, AttendanceAccessInput, AttendanceSheet, AwayClass, AttendanceStatus, CalendarDays, CalendarEvent, CalendarEventInput, Chapter, ChapterSource, ClassTestDetail, ClassworkReminder, ClassTestItem, ClassTestRow, TestUnit, DayDiary, DayDiaryView, DiaryDay, Leave, LeaveList, WaitingLeaves, MyClass, MyClassAttendance, MyClassData, MyClassStudent, MyClassTeachersAttendance, MyFoundStudent, RecordLeaveInput, SubjectProgress, TargetsList } from "../../types";
import type { FeedbackInboxFilter, FeedbackInboxPage, FeedbackList, FeedbackNote, FeedbackTeachers, SavedSchoolFeedback } from "../../types";
import { diaryForm } from "../../utils/diaryFiles";
import type { TargetInput } from "../../utils/targets";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

/**
 * The daily flow of parents and teachers (docs/parent-teacher-flow.md): the school's calendar (holidays and events), and, as they are
 * built, leave, attendance, the diary, tests and marks. Each read has its own tag, so a change reads again only what it changed.
 */
export const classroomApi = createApi({
  reducerPath: "classroomApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Calendar", "Leaves", "LeaveCounts", "MyClasses", "Attendance", "Diary", "Tests", "Progress", "Reminder", "ClassAway", "Targets", "Feedback"],
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getCalendar: build.query<ApiResponse<CalendarDays>, { from?: string; to?: string } | void>({
      query: (range) => ({ url: "/classroom/calendar", params: range ?? {} }),
      providesTags: ["Calendar"],
    }),
    createEvent: build.mutation<ApiResponse<CalendarEvent>, CalendarEventInput>({
      query: (body) => ({ url: "/classroom/calendar", method: "POST", body }),
      invalidatesTags: ["Calendar"],
    }),
    updateEvent: build.mutation<ApiResponse<CalendarEvent>, { id: string } & Partial<CalendarEventInput>>({
      query: ({ id, ...body }) => ({ url: `/classroom/calendar/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Calendar"],
    }),
    deleteEvent: build.mutation<ApiResponse<{ id: string }>, string>({
      query: (id) => ({ url: `/classroom/calendar/${id}`, method: "DELETE" }),
      invalidatesTags: ["Calendar"],
    }),
    // A standard festival holiday (its key is the id of the item): off the school's calendar (shown false), or back on it.
    setStandardHoliday: build.mutation<ApiResponse<{ key: string; title: string; shown: boolean }>, { key: string; shown: boolean }>({
      query: ({ key, shown }) => ({ url: `/classroom/calendar/standard/${key}`, method: "PUT", body: { shown } }),
      invalidatesTags: ["Calendar"],
    }),

    // ---- Feedback about a child: the school reads it on the student's page (teachers write it in the app) -----------------------------
    getStudentFeedback: build.query<ApiResponse<FeedbackList>, string>({
      query: (studentId) => ({ url: "/classroom/feedback", params: { studentId } }),
      providesTags: (_result, _error, studentId) => [{ type: "Feedback", id: studentId }],
    }),

    // The school writes a note about a child (2026-12-30): it goes to the child's class teacher. The child's notes and the Inbox are read again.
    addSchoolFeedback: build.mutation<ApiResponse<SavedSchoolFeedback>, { studentId: string; text: string; alsoTeachers?: string[] }>({
      query: (body) => ({ url: "/classroom/feedback", method: "POST", body }),
      invalidatesTags: (_result, _error, { studentId }) => ["Feedback", { type: "Feedback", id: studentId }],
    }),
    // The school's list of all feedback (Feedback Inbox): a page, newest first; `before` and `beforeId` are the time and the id of the last note read.
    getFeedbackInbox: build.query<ApiResponse<FeedbackInboxPage>, (FeedbackInboxFilter & { before?: string; beforeId?: string }) | void>({
      query: (args) => ({ url: "/classroom/feedback/all", params: Object.fromEntries(Object.entries(args ?? {}).filter(([, v]) => !!v)) }),
      providesTags: ["Feedback"],
    }),
    // The teachers of a child's class, for Write feedback's "Also send to" (2026-12-30).
    getFeedbackTeachers: build.query<ApiResponse<FeedbackTeachers>, string>({ query: (studentId) => ({ url: "/classroom/feedback/teachers", params: { studentId } }) }),
    // An answer under a note (2026-12-30): the note and the Inbox are read again.
    replyToFeedback: build.mutation<ApiResponse<FeedbackNote>, { id: string; text: string; studentId: string }>({
      query: ({ id, text }) => ({ url: `/classroom/feedback/${id}/replies`, method: "POST", body: { text } }),
      invalidatesTags: (_result, _error, { studentId }) => ["Feedback", { type: "Feedback", id: studentId }],
    }),

    // ---- Leave (the school's side): a class teacher's classes', or every one for the people who run the school ----------------------
    getLeaves: build.query<ApiResponse<{ items: Leave[] }>, LeaveList>({
      query: (status) => ({ url: "/classroom/leaves", params: { status } }),
      providesTags: ["Leaves"],
    }),
    // How many leaves wait for an answer: the children's, the teachers' and the staff's (the menu's Leave row, the page's tabs). The day asked
    // is only the key it is kept under: a leave whose last day has passed leaves the count, so the next day asks again.
    getWaitingLeaves: build.query<ApiResponse<WaitingLeaves>, string>({
      query: () => "/attendance/leaves/waiting",
      providesTags: ["LeaveCounts"],
    }),
    decideLeave: build.mutation<ApiResponse<Leave>, { id: string; status: "approved" | "declined"; note?: string | null }>({
      query: ({ id, ...body }) => ({ url: `/classroom/leaves/${id}/decide`, method: "POST", body }),
      invalidatesTags: ["Leaves", "LeaveCounts", "Attendance"],
    }),

    // ---- A teacher's own classes, and a class's attendance -----------------------------------------------------------------------------
    // My class: every class I hold or teach, and the students of the one named (my own when none is).
    getMyClassRoster: build.query<ApiResponse<MyClassData>, { classId: string; sectionId: string | null } | void>({
      query: (unit) => ({ url: "/classroom/my-class", params: unit ? { classId: unit.classId, sectionId: unit.sectionId ?? "none" } : {} }),
      providesTags: ["MyClasses"],
    }),
    // Who came on a day, to look at: the students of one of my classes, and (a class I hold) its teachers.
    getMyClassAttendance: build.query<ApiResponse<MyClassAttendance>, { classId: string; sectionId: string | null; date: string }>({
      query: ({ classId, sectionId, date }) => ({ url: "/classroom/my-class/attendance", params: { classId, sectionId: sectionId ?? "none", date } }),
      providesTags: ["Attendance"],
    }),
    getMyClassTeachersAttendance: build.query<ApiResponse<MyClassTeachersAttendance>, { classId: string; sectionId: string | null; date: string }>({
      query: ({ classId, sectionId, date }) => ({ url: "/classroom/my-class/teachers-attendance", params: { classId, sectionId: sectionId ?? "none", date } }),
      providesTags: ["ClassAway"],
    }),
    // The teachers of my class who are away today or have leave ahead.
    getTeachersAway: build.query<ApiResponse<{ items: AwayClass[] }>, void>({
      query: () => "/classroom/my-class/teachers-away",
      providesTags: ["ClassAway"],
    }),
    getMyClassStudent: build.query<ApiResponse<MyClassStudent>, string>({
      query: (studentId) => `/classroom/my-class/students/${studentId}`,
      providesTags: ["MyClasses"],
    }),
    // A leave the class teacher or the school enters for a child, and taking such a one away again.
    recordLeave: build.mutation<ApiResponse<Leave>, RecordLeaveInput>({
      query: (body) => ({ url: "/classroom/leaves/record", method: "POST", body }),
      invalidatesTags: ["Leaves", "Attendance"],
    }),
    removeLeave: build.mutation<ApiResponse<Leave>, string>({
      query: (id) => ({ url: `/classroom/leaves/${id}/remove`, method: "POST" }),
      invalidatesTags: ["Leaves", "Attendance"],
    }),
    // The search on a teacher's home: a student of any of their classes.
    searchMyStudents: build.query<ApiResponse<{ items: MyFoundStudent[]; more: boolean }>, string>({
      query: (search) => ({ url: "/classroom/my-class/search", params: { search } }),
      providesTags: ["MyClasses"],
      keepUnusedDataFor: 30,
    }),
    getMyClasses: build.query<ApiResponse<{ items: MyClass[] }>, void>({
      query: () => "/classroom/my-classes",
      providesTags: ["MyClasses"],
    }),
    // `search` (the school's search box on Attendance > Student): the server lists only the children whose name, admission number or roll number holds it.
    getAttendance: build.query<ApiResponse<AttendanceSheet>, { classId: string; sectionId: string | null; date: string; search?: string }>({
      query: ({ classId, sectionId, date, search }) => ({ url: "/classroom/attendance", params: { classId, sectionId: sectionId ?? "none", date, ...(search ? { search } : {}) } }),
      providesTags: ["Attendance"],
      keepUnusedDataFor: 0,
    }),
    getAttendanceAccess: build.query<ApiResponse<AttendanceAccess>, { classId: string; sectionId: string | null; date: string }>({
      query: ({ classId, sectionId, date }) => ({ url: "/classroom/attendance/access", params: { classId, sectionId: sectionId ?? "none", date } }),
      providesTags: ["Attendance"],
    }),
    saveAttendanceAccess: build.mutation<ApiResponse<AttendanceAccess>, AttendanceAccessInput>({
      query: (body) => ({ url: "/classroom/attendance/access", method: "PUT", body }),
      invalidatesTags: ["Attendance", "MyClasses"],
    }),
    saveAttendance: build.mutation<ApiResponse<AttendanceSheet>, { classId: string; sectionId: string | null; date: string; marks: { studentId: string; status: AttendanceStatus; reason?: string | null }[] }>({
      query: (body) => ({ url: "/classroom/attendance", method: "PUT", body }),
      invalidatesTags: ["Attendance"],
    }),

    // ---- The diary, and tests with their marks -----------------------------------------------------------------------------------------
    getDiary: build.query<ApiResponse<DiaryDay>, { classId: string; sectionId: string | null; date: string }>({
      query: ({ classId, sectionId, date }) => ({ url: "/classroom/diary", params: { classId, sectionId: sectionId ?? "none", date } }),
      providesTags: ["Diary"],
    }),
    // One day's class work: the teacher's own, their class's, or the school's (CW & Homework, Teacher activity).
    getDayDiary: build.query<ApiResponse<DayDiary>, { view: DayDiaryView; date: string }>({
      query: (params) => ({ url: "/classroom/day-diary", params }),
      providesTags: ["Diary"],
    }),
    saveDiary: build.mutation<
      ApiResponse<DiaryDay>,
      {
        classId: string;
        sectionId: string | null;
        date: string;
        subjectId: string;
        taught: string;
        homework: string;
        chapterId?: string | null;
        chapterDone?: boolean;
        /** New photos, and saved ones to take off: with either, the save goes as a form. */
        files?: { taught: File[]; homework: File[] };
        removeFileIds?: string[];
      }
    >({
      query: ({ files, removeFileIds = [], ...words }) => {
        const photos = !!files && files.taught.length + files.homework.length > 0;
        const body = photos || removeFileIds.length > 0 ? diaryForm(words, files ?? { taught: [], homework: [] }, removeFileIds) : words;
        return { url: "/classroom/diary", method: "PUT", body };
      },
      invalidatesTags: ["Diary", "Progress"],
    }),
    /** A temporary object address (a string the store can hold) for one photo of the diary. */
    openDiaryFile: build.mutation<string, string>({
      async queryFn(id, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: `/classroom/diary/files/${id}`,
          responseHandler: async (response) => (response.ok ? URL.createObjectURL(await response.blob()) : response.json().catch(() => null)),
        });
        return result.error ? { error: result.error } : { data: result.data as string };
      },
    }),
    // The chapters of one subject of a class, saved as one list (a chapter without an id is a new one).
    saveSyllabus: build.mutation<
      ApiResponse<{ chapters: Chapter[] }>,
      { classId: string; sectionId: string | null; subjectId: string; chapters: { id?: string; name: string; done: boolean; plannedOn?: string | null }[] }
    >({
      query: (body) => ({ url: "/classroom/syllabus", method: "PUT", body }),
      invalidatesTags: ["Diary", "Progress", "Targets"],
    }),
    // Every class subject the caller may see with its chapters (the Syllabus tabs). The days asked only matter to counts not shown here.
    getTeachingProgress: build.query<ApiResponse<{ rows: SubjectProgress[] }>, string>({
      query: (day) => ({ url: "/classroom/progress", params: { from: day, to: day } }),
      providesTags: ["Progress"],
    }),
    // Subject targets: the teacher writes their own (CW & Homework > Target), the class teacher and the school read them (Teacher Daily Report > Targets).
    getTargets: build.query<ApiResponse<TargetsList>, { classId?: string; sectionId?: string } | void>({
      query: (params) => ({ url: "/classroom/targets", params: params ?? {} }),
      providesTags: ["Targets"],
    }),
    saveTargets: build.mutation<ApiResponse<{ saved: boolean }>, { classId: string; sectionId: string | null; subjectId: string; lines: TargetInput[] }>({
      query: (body) => ({ url: "/classroom/targets", method: "PUT", body }),
      invalidatesTags: ["Targets"],
    }),
    // The lists a subject's chapters can be copied from, asked when wanted (never kept: another section may have changed).
    getChapterSources: build.query<ApiResponse<ChapterSource[]>, { classId: string; sectionId: string | null; subjectId: string }>({
      query: ({ classId, sectionId, subjectId }) => ({ url: "/classroom/syllabus/sources", params: { classId, sectionId: sectionId ?? "none", subjectId } }),
      providesTags: ["Progress"],
      keepUnusedDataFor: 0,
    }),
    // The school's daily diary reminder to teachers.
    getReminder: build.query<ApiResponse<ClassworkReminder>, void>({
      query: () => "/classroom/reminder",
      providesTags: ["Reminder"],
    }),
    saveReminder: build.mutation<ApiResponse<ClassworkReminder>, ClassworkReminder>({
      query: (body) => ({ url: "/classroom/reminder", method: "PUT", body }),
      invalidatesTags: ["Reminder"],
    }),
    /** One teacher asked now for what they have not given on a day (Teacher Daily Report > Remind). Changes nothing that is shown. */
    remindTeacher: build.mutation<ApiResponse<{ teacherId: string; name: string }>, { teacherId: string; date: string }>({
      query: (body) => ({ url: "/classroom/reminder/send", method: "POST", body }),
    }),
    getTests: build.query<ApiResponse<{ label: string; items: ClassTestItem[] }>, { classId: string; sectionId: string | null }>({
      query: ({ classId, sectionId }) => ({ url: "/classroom/tests", params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["Tests"],
    }),
    /** The days without school from today, for the calendar of a form: a class's, or the whole school's. */
    getDaysOff: build.query<ApiResponse<{ items: { date: string; reason: string; message?: string }[] }>, { classId?: string; for?: "test" }>({
      query: (params) => ({ url: "/classroom/days-off", params }),
      providesTags: ["Calendar"],
    }),
    /** Every class test the caller may see, and what a teacher may set one for. */
    getAllTests: build.query<ApiResponse<{ items: ClassTestRow[]; classes: TestUnit[] }>, void>({
      query: () => "/classroom/tests/all",
      providesTags: ["Tests"],
    }),
    addTest: build.mutation<ApiResponse<ClassTestItem>, { classId: string; sectionId: string | null; subjectId: string; date: string; topic: string; maxMarks: number }>({
      query: (body) => ({ url: "/classroom/tests", method: "POST", body }),
      invalidatesTags: ["Tests"],
    }),
    /** The subject's teacher moves a test or rewrites it; the class and the subject stay. */
    updateTest: build.mutation<ApiResponse<ClassTestItem>, { id: string; date: string; topic: string; maxMarks: number }>({
      query: ({ id, ...body }) => ({ url: `/classroom/tests/${id}`, method: "PATCH", body }),
      invalidatesTags: ["Tests"],
    }),
    getTest: build.query<ApiResponse<ClassTestDetail>, string>({
      query: (id) => `/classroom/tests/${id}`,
      providesTags: ["Tests"],
      keepUnusedDataFor: 0,
    }),
    saveMarks: build.mutation<ApiResponse<ClassTestDetail>, { id: string; marks: { studentId: string; marks: number | null; absent: boolean }[] }>({
      query: ({ id, ...body }) => ({ url: `/classroom/tests/${id}/marks`, method: "PUT", body }),
      invalidatesTags: ["Tests"],
    }),
    removeTest: build.mutation<ApiResponse<{ id: string }>, string>({
      query: (id) => ({ url: `/classroom/tests/${id}`, method: "DELETE" }),
      invalidatesTags: ["Tests"],
    }),
  }),
});

export const {
  useGetCalendarQuery,
  useGetStudentFeedbackQuery,
  useGetFeedbackInboxQuery,
  useLazyGetFeedbackInboxQuery,
  useAddSchoolFeedbackMutation,
  useGetFeedbackTeachersQuery,
  useReplyToFeedbackMutation,
  useCreateEventMutation,
  useUpdateEventMutation,
  useDeleteEventMutation,
  useSetStandardHolidayMutation,
  useGetLeavesQuery,
  useGetWaitingLeavesQuery,
  useDecideLeaveMutation,
  useGetMyClassRosterQuery,
  useGetMyClassAttendanceQuery,
  useGetMyClassTeachersAttendanceQuery,
  useGetMyClassesQuery,
  useGetMyClassStudentQuery,
  useSearchMyStudentsQuery,
  useGetTeachersAwayQuery,
  useRecordLeaveMutation,
  useRemoveLeaveMutation,
  useGetAttendanceQuery,
  useSaveAttendanceMutation,
  useGetAttendanceAccessQuery,
  useSaveAttendanceAccessMutation,
  useGetDiaryQuery,
  useGetDayDiaryQuery,
  useSaveDiaryMutation,
  useOpenDiaryFileMutation,
  useSaveSyllabusMutation,
  useGetTargetsQuery,
  useSaveTargetsMutation,
  useGetTeachingProgressQuery,
  useLazyGetChapterSourcesQuery,
  useGetReminderQuery,
  useSaveReminderMutation,
  useRemindTeacherMutation,
  useGetTestsQuery,
  useGetAllTestsQuery,
  useGetDaysOffQuery,
  useAddTestMutation,
  useGetTestQuery,
  useSaveMarksMutation,
  useRemoveTestMutation,
  useUpdateTestMutation,
} = classroomApi;
