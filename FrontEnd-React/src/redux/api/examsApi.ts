import { createApi } from "@reduxjs/toolkit/query/react";
import type {
  ApiResponse,
  ChaptersState,
  ClassExams,
  ClassMarksheets,
  ClassReportCards,
  ClassResult,
  ReportState,
  ReleaseSheet,
  SendToParentsInput,
  ClassSummary,
  DutyTeacher,
  Exam,
  ExamDetail,
  ExamInput,
  ExamPaper,
  ExamRoom,
  ExamRoomDuty,
  ExamRoomInput,
  ExamRooms,
  ExamRoster,
  ExamTimes,
  MarksInput,
  MarksSheet,
  MyExamDuty,
  SittingToday,
  PaperInput,
  ResultSearch,
  TeacherExams,
  TeacherResults,
  TeacherClassResults, TestOnDay
} from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { documentsApi } from "./documentsApi";

/**
 * Exam (the menu's own row; it was Test & Exam under Manage school): the year's exams and tests, and each one's papers. The list is one read (its tag "Exams"); an exam's page is
 * another, tagged with the exam, so changing a paper reads again only that exam and the list's counts.
 */
export const examsApi = createApi({
  reducerPath: "examsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Exams", "Exam", "ClassExams", "MarksSheet", "ExamRoster", "ExamRooms", "MyExamDuties", "TeacherExams", "Results", "Release"],
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    /** The active exams, with how many are inactive; `status: "inactive"` lists those. */
    getExams: build.query<ApiResponse<{ items: Exam[]; inactive?: number }>, { status: "inactive" } | void>({
      query: (asked) => (asked ? `/exams?status=${asked.status}` : "/exams"),
      providesTags: ["Exams"],
    }),
    getExam: build.query<ApiResponse<ExamDetail>, string>({
      query: (id) => `/exams/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Exam", id }],
    }),
    createExam: build.mutation<ApiResponse<Exam>, ExamInput>({
      query: (body) => ({ url: "/exams", method: "POST", body }),
      invalidatesTags: ["Exams", "ClassExams", "Results", "TeacherExams"],
    }),
    updateExam: build.mutation<ApiResponse<Exam>, { id: string } & Partial<ExamInput>>({
      query: ({ id, ...body }) => ({ url: `/exams/${id}`, method: "PATCH", body }),
      // Its name and days show on a teacher's Exams page and on the duties of their rooms too.
      invalidatesTags: (_result, _error, { id }) => ["Exams", "ClassExams", "MarksSheet", "Results", "TeacherExams", "MyExamDuties", { type: "Exam", id }],
    }),
    /** An exam is never deleted: it is made inactive, and active again. */
    setExamActive: build.mutation<ApiResponse<ExamDetail>, { id: string; active: boolean }>({
      query: ({ id, active }) => ({ url: `/exams/${id}/${active ? "reactivate" : "deactivate"}`, method: "POST" }),
      invalidatesTags: (_result, _error, { id }) => ["Exams", "ClassExams", "MarksSheet", "Results", "MyExamDuties", "TeacherExams", "ExamRooms", "ExamRoster", { type: "Exam", id }],
    }),

    /** The time of the exam (2027-01-01): for all its classes, or one class's own; its papers still to come move with it. */
    setExamTiming: build.mutation<ApiResponse<ExamDetail>, { examId: string; for: "all" | "class"; classId: string } & ExamTimes>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/timing`, method: "PUT", body }),
      invalidatesTags: (_result, _error, { examId }) => ["ClassExams", "MarksSheet", "TeacherExams", "MyExamDuties", { type: "Exam", id: examId }],
    }),

    // ---- Papers: a timetable for some classes at once, then one paper at a time ---------------------------------------------------------
    addPapers: build.mutation<ApiResponse<{ items: ExamPaper[]; testsThatDay?: TestOnDay[] }>, { examId: string; classIds: string[]; papers: PaperInput[] }>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/papers`, method: "POST", body }),
      invalidatesTags: (_result, _error, { examId }) => ["Exams", "ClassExams", "Results", "TeacherExams", "MyExamDuties", { type: "Exam", id: examId }],
    }),
    updatePaper: build.mutation<ApiResponse<ExamPaper & { testsThatDay?: TestOnDay[] }>, { examId: string; paperId: string; classIds?: string[] } & Partial<PaperInput>>({
      query: ({ examId, paperId, ...body }) => ({ url: `/exams/${examId}/papers/${paperId}`, method: "PATCH", body }),
      // Its out-of, day or time show on the marks sheet too.
      invalidatesTags: (_result, _error, { examId }) => ["Exams", "ClassExams", "MarksSheet", "Results", "TeacherExams", "MyExamDuties", { type: "Exam", id: examId }],
    }),
    /** A paper is never deleted (2026-12-17): it is taken off (inactive, its marks stay) and brought back, like an exam. */
    setPaperActive: build.mutation<ApiResponse<ExamPaper>, { examId: string; paperId: string; active: boolean }>({
      query: ({ examId, paperId, active }) => ({ url: `/exams/${examId}/papers/${paperId}/${active ? "reactivate" : "deactivate"}`, method: "POST" }),
      invalidatesTags: (_result, _error, { examId }) => ["Exams", "ClassExams", "MarksSheet", "Results", "TeacherExams", "MyExamDuties", { type: "Exam", id: examId }],
    }),

    // ---- The children of an exam, their roll numbers and rooms (2026-11-27) ----------------------------------------------------------
    /** Every child of every class of the exam, in one read: the class filter works on it (2026-12-03). */
    getExamRoster: build.query<ApiResponse<ExamRoster>, string>({
      query: (examId) => `/exams/${examId}/students`,
      providesTags: ["ExamRoster"],
    }),
    saveRollNumbers: build.mutation<ApiResponse<{ updated: number }>, { examId: string; rows: { studentId: string; rollNumber: number | null }[] }>({
      query: ({ examId, rows }) => ({ url: `/exams/${examId}/roll-numbers`, method: "PUT", body: { rows } }),
      // A roll number finds its room, and a child's class sheets list it too.
      invalidatesTags: ["ExamRoster", "ExamRooms", "ClassExams", "MarksSheet", "Results", "TeacherExams", "MyExamDuties"],
    }),
    getExamRooms: build.query<ApiResponse<ExamRooms>, string>({
      query: (examId) => `/exams/${examId}/rooms`,
      providesTags: ["ExamRooms"],
    }),
    addExamRoom: build.mutation<ApiResponse<ExamRoom>, { examId: string } & ExamRoomInput>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/rooms`, method: "POST", body }),
      invalidatesTags: ["ExamRooms", "ExamRoster", "TeacherExams", "MyExamDuties"],
    }),
    updateExamRoom: build.mutation<ApiResponse<ExamRoom>, { examId: string; roomId: string } & ExamRoomInput>({
      query: ({ examId, roomId, ...body }) => ({ url: `/exams/${examId}/rooms/${roomId}`, method: "PATCH", body }),
      invalidatesTags: ["ExamRooms", "ExamRoster", "TeacherExams", "MyExamDuties"],
    }),
    deleteExamRoom: build.mutation<ApiResponse<{ id: string }>, { examId: string; roomId: string }>({
      query: ({ examId, roomId }) => ({ url: `/exams/${examId}/rooms/${roomId}`, method: "DELETE" }),
      invalidatesTags: ["ExamRooms", "ExamRoster", "TeacherExams", "MyExamDuties"],
    }),

    // ---- Exam duty: the teachers who watch a room (2026-11-27) -------------------------------------------------------------------------
    /** The school's teachers to choose from: read only when a room's duty is being written. */
    getExamDutyTeachers: build.query<ApiResponse<{ items: DutyTeacher[] }>, string>({
      query: (examId) => `/exams/${examId}/teachers`,
      providesTags: ["ExamRooms"],
    }),
    saveExamDuty: build.mutation<ApiResponse<ExamRoomDuty>, { examId: string; room: string; teacherIds: string[] }>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/duties`, method: "PUT", body }),
      invalidatesTags: ["ExamRooms", "MyExamDuties", "TeacherExams"],
    }),
    /** The rooms the signed-in teacher watches (their home). */
    getMyExamDuties: build.query<ApiResponse<{ items: MyExamDuty[] }>, void>({
      query: () => "/exams/my-duties",
      providesTags: ["MyExamDuties"],
    }),

    /** The orals and practicals they take today (their home, 2027-01-01). */
    getSittingsToday: build.query<ApiResponse<{ date: string; items: SittingToday[] }>, void>({
      query: () => "/exams/teacher/today",
      providesTags: ["TeacherExams"],
    }),

    /** The teacher's Exams page (2026-12-03): the year's exams, and one's timetable and rooms. */
    getTeacherExams: build.query<ApiResponse<TeacherExams>, string | undefined>({
      query: (examId) => ({ url: "/exams/teacher", params: examId ? { examId } : undefined }),
      providesTags: ["TeacherExams"],
    }),

    /** The chapters of a paper for one class, saved at once; a teacher's changes are counted by the server. */
    writeExamChapters: build.mutation<ApiResponse<ChaptersState>, { paperId: string; classId: string; text: string; keep?: string[]; files?: File[] }>({
      query: ({ paperId, files = [], ...words }) => {
        const url = `/exams/papers/${paperId}/chapters`;
        if (files.length === 0) return { url, method: "PUT", body: words };
        // With photos: the words as JSON in "data", the photos in "files" (backend: middleware/uploadDiary.ts).
        const body = new FormData();
        body.append("data", JSON.stringify(words));
        for (const file of files) body.append("files", file, file.name);
        return { url, method: "PUT", body };
      },
      // The class's list shows the chapters too (what a teacher of the class reads before the marks sheet).
      invalidatesTags: ["TeacherExams", "Exam", "ClassExams"],
    }),
    openChapterFile: build.mutation<string, string>({
      async queryFn(id, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: `/exams/chapter-files/${id}`,
          responseHandler: async (response) => (response.ok ? URL.createObjectURL(await response.blob()) : response.json().catch(() => null)),
        });
        return result.error ? { error: result.error } : { data: result.data as string };
      },
    }),

    // ---- A class's exams, and the marks (the teachers of the class and the school) ----------------------------------------------------
    getClassExams: build.query<ApiResponse<ClassExams>, { classId: string; sectionId: string | null; date?: string }>({
      query: ({ classId, sectionId, date }) => ({ url: "/exams/class", params: { classId, sectionId: sectionId ?? "none", ...(date ? { date } : {}) } }),
      providesTags: ["ClassExams"],
    }),
    getMarksSheet: build.query<ApiResponse<MarksSheet>, { paperId: string; classId: string; sectionId: string | null }>({
      query: ({ paperId, classId, sectionId }) => ({ url: `/exams/papers/${paperId}/marks`, params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["MarksSheet"],
    }),
    saveExamMarks: build.mutation<ApiResponse<MarksSheet>, { paperId: string } & MarksInput>({
      query: ({ paperId, ...body }) => ({ url: `/exams/papers/${paperId}/marks`, method: "PUT", body }),
      // The class's list (its counts), the admin's exam page (its counts) and the marks sheets (a sheet opened again must show what was saved, not the copy kept from before).
      invalidatesTags: ["ClassExams", "Exams", "Exam", "MarksSheet", "Results"],
    }),

    // ---- Result (2026-12-04) ----------------------------------------------------------------------------------------------------------
    /** The signed-in teacher's marksheets of one exam. */
    getTeacherResults: build.query<ApiResponse<TeacherResults>, string>({
      query: (examId) => ({ url: "/exams/teacher/results", params: { examId } }),
      providesTags: ["Results"],
    }),
    /** A class's children on the school's marksheet, each with their marks (2026-12-20): the class teacher and the school. */
    getClassMarksheets: build.query<ApiResponse<ClassMarksheets>, { classId: string; sectionId: string | null }>({
      query: ({ classId, sectionId }) => ({ url: "/exams/marksheets", params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["Results"],
    }),
    /** The marksheets of the classes the signed-in teacher holds. */
    getTeacherClassResults: build.query<ApiResponse<TeacherClassResults>, string>({
      query: (examId) => ({ url: "/exams/teacher/class-results", params: { examId } }),
      providesTags: ["Results"],
    }),
    /** Every child's report card of a class the signed-in class teacher (or the school) holds, with where the publishing stands (2026-12-17). */
    getClassReportCards: build.query<ApiResponse<ClassReportCards>, { examId: string; classId: string; sectionId: string | null }>({
      query: ({ examId, classId, sectionId }) => ({ url: `/exams/${examId}/class-report-cards`, params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["Results"],
    }),
    /** Publishes a class's report cards (the parents then see their child's marks), or takes them back. Nothing is deleted. */
    setReportsPublished: build.mutation<ApiResponse<ReportState>, { examId: string; classId: string; sectionId: string | null; published: boolean }>({
      query: ({ examId, published, ...unit }) => ({ url: `/exams/${examId}/${published ? "publish" : "unpublish"}`, method: "POST", body: unit }),
      invalidatesTags: ["Results", "Release"],
    }),
    /** The class's children with their fees, and who is sent to the parents' app (the school). */
    getRelease: build.query<ApiResponse<ReleaseSheet>, { examId: string; classId: string; sectionId: string | null }>({
      query: ({ examId, classId, sectionId }) => ({ url: `/exams/${examId}/release`, params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["Release"],
      keepUnusedDataFor: 0,
    }),
    /** Sends these children's results to the parents' app (the class is published with it); a child with fees due needs `allowDues`. */
    sendToParents: build.mutation<ApiResponse<ReleaseSheet>, SendToParentsInput>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/release`, method: "POST", body: { allowDues: false, ...body } }),
      invalidatesTags: ["Release", "Results"],
    }),
    /** Takes these children's results back from the parents. Nothing is deleted. */
    takeBackFromParents: build.mutation<ApiResponse<ReleaseSheet>, Omit<SendToParentsInput, "allowDues">>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/release/withdraw`, method: "POST", body }),
      invalidatesTags: ["Release", "Results"],
    }),
    /**
     * The class teacher's remark on one child's report card (the school's own remark, written from her own login). It changes only that card: the open preview is
     * updated in place (no second read of every card), and the school's Documents reads are told, which asks only the ones that are open.
     */
    saveClassRemark: build.mutation<ApiResponse<{ remark: string | null }>, { examId: string; classId: string; sectionId: string | null; studentId: string; remark: string }>({
      query: ({ examId, ...body }) => ({ url: `/exams/${examId}/remarks`, method: "PUT", body }),
      async onQueryStarted({ examId, classId, sectionId, studentId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            examsApi.util.updateQueryData("getClassReportCards", { examId, classId, sectionId }, (draft) => {
              const card = draft.data.items.find((c) => c.student.id === studentId);
              if (card) card.remark = data.data.remark;
            })
          );
          dispatch(documentsApi.util.invalidateTags(["Documents"]));
        } catch {
          // The box shows the server's reason.
        }
      },
    }),
    /** How each class did. */
    getExamResults: build.query<ApiResponse<{ classes: ClassSummary[] }>, string>({
      query: (examId) => `/exams/${examId}/results`,
      providesTags: ["Results"],
    }),
    /** Students of any class by name or admission number. */
    searchExamResults: build.query<ApiResponse<ResultSearch>, { examId: string; q: string }>({
      query: ({ examId, q }) => ({ url: `/exams/${examId}/results/students`, params: { q } }),
      providesTags: ["Results"],
    }),
    getClassResult: build.query<ApiResponse<ClassResult>, { examId: string; classId: string; sectionId: string | null }>({
      query: ({ examId, classId, sectionId }) => ({ url: `/exams/${examId}/results/class`, params: { classId, sectionId: sectionId ?? "none" } }),
      providesTags: ["Results"],
    }),
  }),
});

export const {
  useWriteExamChaptersMutation,
  useOpenChapterFileMutation,
  useGetExamsQuery,
  useGetExamQuery,
  useCreateExamMutation,
  useUpdateExamMutation,
  useSetExamActiveMutation,
  useAddPapersMutation,
  useSetExamTimingMutation,
  useUpdatePaperMutation,
  useSetPaperActiveMutation,
  useGetExamRosterQuery,
  useSaveRollNumbersMutation,
  useGetExamRoomsQuery,
  useAddExamRoomMutation,
  useUpdateExamRoomMutation,
  useDeleteExamRoomMutation,
  useGetExamDutyTeachersQuery,
  useSaveExamDutyMutation,
  useGetMyExamDutiesQuery,
  useGetSittingsTodayQuery,
  useGetClassExamsQuery,
  useGetMarksSheetQuery,
  useSaveExamMarksMutation,
  useGetTeacherExamsQuery,
  useGetTeacherResultsQuery,
  useGetTeacherClassResultsQuery,
  useGetClassMarksheetsQuery,
  useGetClassReportCardsQuery,
  useSaveClassRemarkMutation,
  useSetReportsPublishedMutation,
  useGetReleaseQuery,
  useSendToParentsMutation,
  useTakeBackFromParentsMutation,
  useGetExamResultsQuery,
  useGetClassResultQuery,
  useSearchExamResultsQuery,
} = examsApi;
