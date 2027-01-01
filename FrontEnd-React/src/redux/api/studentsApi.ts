import { createApi } from "@reduxjs/toolkit/query/react";
import type {
  BusChoice,
  StaffChoice,
  DocumentsBase,
  AdmitStudentInput,
  ApiResponse,
  ClassOverviewPage,
  ClassOverviewQuery,
  ExportPreview,
  FormNumberHolder,
  GiveRollNumbersInput,
  GuardianMatch,
  ImportMatch,
  ImportMatchRow,
  ImportResult,
  ImportRowInput,
  ImportSheet,
  InactivePage,
  InactiveQuery,
  LateResultsInput,
  LeaveFees,
  MovedStudent,
  MoveStudentInput,
  PastPromotion,
  PendingResults,
  Promotion,
  PromotionChange,
  ReactivateInput,
  ResultRuleInput,
  ShareWay,
  StudentCapacity,
  RollCheck,
  RollCheckQuery,
  AddGuardianInput,
  StudentDetail,
  StudentListQuery,
  StudentPage,
  StudentPlace,
  StatusResult,
  StudentSettings,
  TransferOutInput,
  StudentProfile,
  DocumentKind,
  UpdateGuardianInput,
  UpdateStudentInput,
  UpdateStudentSettingsInput,
} from "../../types";
import { MAX_ROLL_NUMBER } from "../../constants/students";
import type { StudentMark } from "../../constants/studentMarks";
import type { ThunkDispatch, UnknownAction } from "@reduxjs/toolkit";
import { profileLoaded } from "../slices/authSlice";
import { authApi } from "./authApi";
import { getApiError } from "../../utils/apiErrors";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { feesApi } from "./feesApi";

type Seat = (Pick<StudentPlace, "classId" | "sectionId"> & Partial<Pick<StudentPlace, "rollNumber">>) | null | undefined;

/** A student left or came back: their fees (a final fee, the school's totals) are read again where they are on screen. */
async function staleFees(done: Promise<unknown>, dispatch: (action: ReturnType<typeof feesApi.util.invalidateTags>) => unknown) {
  try {
    await done;
    dispatch(feesApi.util.invalidateTags(["StudentFees", "FeeAccount", "Leaving"]));
  } catch {
    // A refused change changed nothing.
  }
}

/**
 * The session carries the subscription bars (`tenant.subscription`: students added after a yearly plan, docs/subscription.md). A change in how
 * many students are active (an admission, an import, students made inactive or active again, a transfer out) reads it again, so the bar comes
 * or goes at once, not at the next reload.
 */
async function readSessionAgain(done: Promise<unknown>, dispatch: ThunkDispatch<unknown, unknown, UnknownAction>) {
  try {
    await done;
    const res = await dispatch(authApi.endpoints.getMe.initiate(undefined, { forceRefetch: true, subscribe: false })).unwrap();
    dispatch(profileLoaded(res.data));
  } catch {
    // A refused change changed nothing; a session not read now is read when the window is opened again.
  }
}

type PromotionTag = "StudentPromotion" | "PromotionPast";
/**
 * An action on the promotion list was refused: the list on the screen may not be the one there is any more (somebody changed, sent or
 * approved it, or a class was closed), so it is read again. Fees due is a question, not such a refusal.
 */
const listAgain = (error: unknown): PromotionTag[] => {
  const said = error ? getApiError(error) : null;
  return said && [400, 404, 409].includes(said.status) && said.code !== "FEES_DUE" ? ["StudentPromotion"] : [];
};

/** The name the server gave a downloaded file (Content-Disposition), or null. */
export function fileNameOf(disposition: string | null): string | null {
  if (!disposition) return null;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="?([^";]+)"?/i.exec(disposition)?.[1] ?? null;
}

/** Hands a file to the browser to save, under its name. */
export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * A student took a seat (`to`) and/or left one (`from`): the cached seat counts follow the server's answer, so the tiles and the
 * chips are right without asking again. (An admission is `from` null; a move has both.) Anything else that changed them, such as
 * another person's admission, is picked up when the copy is read again (after a minute, see refetchOnMountOrArgChange).
 */
function seatsMoved(draft: StudentCapacity, from: Seat, to: Seat) {
  const shift = (seat: Seat, by: 1 | -1) => {
    if (!seat) return;
    const klass = draft.classes.find((c) => c.classId === seat.classId);
    if (klass) klass.enrolled = Math.max(0, klass.enrolled + by);
    else if (by > 0) draft.classes.push({ classId: seat.classId, enrolled: 1, nextRollNumber: 1 });
    const section = seat.sectionId ? draft.sections.find((s) => s.sectionId === seat.sectionId) : undefined;
    if (section) {
      section.enrolled = Math.max(0, section.enrolled + by);
      section.seatsLeft = section.capacity === null ? null : Math.max(0, section.capacity - section.enrolled);
    }
    // A roll number given in the seat taken moves "next free" past it (the one after the highest), as the server counts it.
    const roll = by > 0 && "rollNumber" in seat ? seat.rollNumber : null;
    if (roll) {
      const holder = section ?? (seat.sectionId ? undefined : draft.classes.find((c) => c.classId === seat.classId));
      if (holder && holder.nextRollNumber !== null && roll >= holder.nextRollNumber) holder.nextRollNumber = roll + 1 > MAX_ROLL_NUMBER ? null : roll + 1;
    }
  };
  shift(from, -1);
  shift(to, 1);
  if (!from && to) draft.totals.students += 1;
  const limited = draft.sections.filter((s) => s.capacity !== null);
  draft.totals.seatsLeft = limited.reduce((sum, s) => sum + (s.seatsLeft ?? 0), 0);
  draft.totals.fullSections = limited.filter((s) => s.seatsLeft === 0).length;
}

/**
 * Students, their guardians and their place this year, and which request each screen really needs.
 *
 * Three reads, each with its own tag, so a change refreshes only what it changed:
 *   StudentList     one page of the list (search, filters, sort and page are the server's)
 *   Student (id)    one student's page; a change to one student never re-reads another's
 *   Capacity        how full each section is this year (the list's tiles, the admission form's "seats left")
 * A change answers with the student as they are now, and that answer is written straight into the student's cached page, so the
 * page on screen is never read again after a save; an admission or a move also moves one seat in the cached seat counts (from the
 * answer) instead of reading them again while the form is still on screen. Other students whose page shows this one (brothers and sisters, the other
 * children of a guardian) are marked stale by id: RTK Query reads them again only if they are on screen, else when next opened.
 * The guardian lookup is a POST (a mobile number must never travel in an address) and is not cached.
 */
export const studentsApi = createApi({
  reducerPath: "studentsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["StudentList", "Student", "Capacity", "StudentSettings", "StudentInactive", "StudentPromotion", "PromotionPast", "StudentProfile", "DocumentList", "Choices", "StudentTags"],
  // Like the classes screens: a copy younger than a minute is shown as it is when a screen comes back; our own changes already
  // refresh what they touch.
  refetchOnMountOrArgChange: 60,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getStudents: build.query<ApiResponse<StudentPage>, StudentListQuery>({
      query: (params) => ({ url: "/students", params }),
      providesTags: ["StudentList"],
    }),
    getStudent: build.query<ApiResponse<StudentDetail>, string>({
      query: (id) => `/students/${id}`,
      providesTags: (_result, _error, id) => [{ type: "Student", id }],
    }),
    /** Who has an RTE seat, is of a BPL family, lives in the hostel or only comes for tuition, by id: the tag beside every name (components/students/StudentTags.tsx). */
    getStudentTags: build.query<ApiResponse<Record<StudentMark, string[]>>, void>({ query: () => "/students/tags", providesTags: ["StudentTags"] }),
    /** How complete a student's record is (the card at the right of their page). */
    getStudentProfile: build.query<ApiResponse<StudentProfile>, string>({
      query: (id) => `/students/${id}/profile`,
      providesTags: (_result, _error, id) => [{ type: "StudentProfile", id }],
    }),
    // The answer to an upload or a removal is the new state of the record: the card takes it, nothing is asked again.
    // `side`: the optional back of the paper (docs/requests.md); the front when left out.
    uploadStudentFile: build.mutation<ApiResponse<StudentProfile>, { id: string; key: string; body: FormData; side?: "front" | "back" }>({
      query: ({ id, key, body, side }) => ({ url: `/students/${id}/files/${key}`, method: "PUT", body, params: side === "back" ? { side } : undefined }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudentProfile", id, data));
        } catch {
          // The card shows the reason.
        }
      },
    }),
    removeStudentFile: build.mutation<ApiResponse<StudentProfile>, { id: string; key: string; side?: "front" | "back" }>({
      query: ({ id, key, side }) => ({ url: `/students/${id}/files/${key}`, method: "DELETE", params: side === "back" ? { side } : undefined }),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudentProfile", id, data));
        } catch {
          // The card shows the reason.
        }
      },
    }),
    getBusChoices: build.query<ApiResponse<{ items: BusChoice[] }>, void>({ query: () => "/students/bus-choices", providesTags: ["Choices"] }),
    // Asked while a roll number is typed: always fresh (a saved student changes the answer), never kept.
    getRollCheck: build.query<ApiResponse<RollCheck>, RollCheckQuery>({
      query: (params) => ({ url: "/students/roll-check", params }),
      keepUnusedDataFor: 0,
    }),
    getStaffChoices: build.query<ApiResponse<{ items: StaffChoice[] }>, void>({ query: () => "/students/staff-choices", providesTags: ["Choices"] }),
    getDocumentList: build.query<ApiResponse<{ items: DocumentKind[] }>, void>({
      query: () => "/students/document-list",
      providesTags: ["DocumentList"],
    }),
    saveDocumentList: build.mutation<ApiResponse<{ items: DocumentKind[] }>, { items: { key: string; label: string; on: boolean }[] }>({
      query: (body) => ({ url: "/students/document-list", method: "PUT", body }),
      invalidatesTags: (result) => (result ? ["DocumentList", "StudentProfile"] : []),
    }),
    getCapacity: build.query<ApiResponse<StudentCapacity>, void>({
      query: () => "/students/capacity",
      providesTags: ["Capacity"],
    }),
    /**
     * The classes at a glance (School Class): students, sections and seats of the classes that match the filter. The server filters; an
     * admission, a move or a student made inactive reads it again (it shares the seat counts' tag).
     */
    getClassOverview: build.query<ApiResponse<ClassOverviewPage>, ClassOverviewQuery>({
      query: (params) => ({ url: "/students/class-overview", params }),
      providesTags: ["Capacity"],
    }),

    /**
     * How this school keeps its students' records: what the admission form needs (required / optional / not asked) and the export's
     * columns. Read once and shared by the admission form, the edit form, the Fields screen and the Export screen.
     */
    getStudentSettings: build.query<ApiResponse<StudentSettings>, void>({
      query: () => "/students/settings",
      providesTags: ["StudentSettings"],
    }),
    /** Saves what is sent; the screens that read the settings take the answer (nothing is read again). */
    updateStudentSettings: build.mutation<ApiResponse<StudentSettings>, UpdateStudentSettingsInput>({
      query: (body) => ({ url: "/students/settings", method: "PUT", body }),
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudentSettings", undefined, data));
        } catch {
          // The screen shows the reason.
        }
      },
    }),
    /** The first students of the export (every column's value) and how many there are: the Export screen's preview. */
    getExportPreview: build.query<ApiResponse<ExportPreview>, { q?: string; classId?: string; sectionId?: string; mark?: string }>({
      query: (params) => ({ url: "/students/export/preview", params }),
      // An admission or a change shows in the preview too.
      providesTags: ["StudentList"],
    }),

    /** "Is this parent already in the school?" One POST when a full mobile number is typed. Nothing is cached. */
    lookupGuardian: build.mutation<ApiResponse<{ guardian: GuardianMatch | null }>, { mobile: string }>({
      query: (body) => ({ url: "/students/guardians/lookup", method: "POST", body }),
    }),

    /** "Does another student have this form number?" One POST once the number stops changing. Nothing is cached. */
    checkFormNumber: build.mutation<ApiResponse<{ taken: FormNumberHolder | null }>, { number: string; studentId?: string }>({
      query: (body) => ({ url: "/students/form-number-check", method: "POST", body }),
    }),

    /**
     * One admission. The new student's page is filled from the answer (opening it asks for nothing); the list gains a student; the
     * seat counts take the new seat from the answer; the brothers and sisters' pages gain a sibling.
     */
    admitStudent: build.mutation<ApiResponse<StudentDetail>, AdmitStudentInput>({
      query: (body) => ({ url: "/students", method: "POST", body }),
      invalidatesTags: (result) => (result ? ["StudentList", "StudentTags", ...result.data.siblings.map((s) => ({ type: "Student" as const, id: s.id }))] : []),
      async onQueryStarted(_input, { dispatch, queryFulfilled }) {
        void readSessionAgain(queryFulfilled, dispatch);
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudent", data.data.id, data));
          dispatch(studentsApi.util.updateQueryData("getCapacity", undefined, (draft) => seatsMoved(draft.data, null, data.data.place)));
        } catch {
          // The form shows the reason.
        }
      },
    }),

    /**
     * The student's own details (only what is sent). The page on screen takes the answer; the list re-reads (a name), and so do the
     * brothers and sisters (they show this name). `refresh: false` is for the one Save that sends several changes and refreshes
     * once at the end (`refreshAfterSave`).
     */
    updateStudent: build.mutation<ApiResponse<StudentDetail>, { id: string; refresh?: boolean } & UpdateStudentInput>({
      query: ({ id, refresh: _refresh, ...body }) => ({ url: `/students/${id}`, method: "PATCH", body }),
      invalidatesTags: (result, _error, { refresh }) =>
        result && refresh !== false ? ["StudentList", "StudentProfile", "StudentTags", ...result.data.siblings.map((s) => ({ type: "Student" as const, id: s.id }))] : [],
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudent", id, data));
        } catch {
          // The form shows the reason.
        }
      },
    }),

    /** Who the school calls first, and whose number signs in to the parent app. */
    setPrimaryGuardian: build.mutation<ApiResponse<StudentDetail>, { id: string; guardianId: string }>({
      query: ({ id, guardianId }) => ({ url: `/students/${id}/primary-guardian`, method: "PATCH", body: { guardianId } }),
      invalidatesTags: (result) => (result ? ["StudentList"] : []),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudent", id, data));
        } catch {
          // The form shows the reason.
        }
      },
    }),

    /** Another class, section or roll number this year: as above, and the seat counts move the seat (from the answer). */
    moveStudent: build.mutation<ApiResponse<StudentDetail>, { id: string; refresh?: boolean } & MoveStudentInput>({
      query: ({ id, refresh: _refresh, ...body }) => ({ url: `/students/${id}/enrolment`, method: "PATCH", body }),
      invalidatesTags: (result, _error, { refresh }) =>
        result && refresh !== false ? ["StudentList", "StudentProfile", ...result.data.siblings.map((s) => ({ type: "Student" as const, id: s.id }))] : [],
      async onQueryStarted({ id }, { dispatch, getState, queryFulfilled }) {
        // Where the student sat before (from the page on screen), to give that seat back.
        const before = studentsApi.endpoints.getStudent.select(id)(getState())?.data?.data.place;
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudent", id, data));
          const after = data.data.place;
          if (before?.sectionId !== after?.sectionId || before?.classId !== after?.classId) {
            dispatch(studentsApi.util.updateQueryData("getCapacity", undefined, (draft) => seatsMoved(draft.data, before, after)));
          }
        } catch {
          // The form shows the reason.
        }
      },
    }),

    /**
     * A spreadsheet the server makes (the sample template, the export): saved by the browser under the server's name. Nothing is
     * cached (only a null lands in the store; the file goes straight to the browser).
     */
    downloadSheet: build.mutation<null, { url: "/students/import/template" | "/fees/collection/template" | "/students/export" | "/staff/teachers/import/template" | "/staff/teachers/export" | "/classroom/progress/export" | "/profile/resume/file" | `/staff/teachers/${string}/resume/file` | `/inquiries/people/${string}/resume/file` | `${DocumentsBase}/${string}` | `/students/${string}/files/${string}` | `/students/promotions/${string}/export`; params?: Record<string, string>; fallbackName: string }>({
      async queryFn({ url, params, fallbackName }, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url,
          params,
          responseHandler: async (response) => {
            if (!response.ok) return response.json().catch(() => null);
            saveFile(await response.blob(), fileNameOf(response.headers.get("content-disposition")) ?? fallbackName);
            return null;
          },
        });
        return result.error ? { error: result.error } : { data: null };
      },
    }),

    /**
     * A stored paper to look at in a window (2026-12-27, owner: preview first, download from the preview): the file is fetched once and handed
     * back as a page-local address (`URL.createObjectURL`) with its kind and name; the window revokes it when it closes. Nothing is cached.
     */
    openFile: build.mutation<{ url: string; type: string; name: string }, { url: `/students/${string}/files/${string}`; params?: Record<string, string>; fallbackName: string }>({
      async queryFn({ url, params, fallbackName }, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url,
          params,
          responseHandler: async (response) => {
            if (!response.ok) return response.json().catch(() => null);
            const blob = await response.blob();
            return { url: URL.createObjectURL(blob), type: blob.type || response.headers.get("content-type") || "", name: fileNameOf(response.headers.get("content-disposition")) ?? fallbackName };
          },
        });
        return result.error ? { error: result.error } : { data: result.data as { url: string; type: string; name: string } };
      },
    }),

    /** Reads an uploaded students file (it is not kept): its column titles and rows, for the screen to match the columns. */
    readImportFile: build.mutation<ApiResponse<ImportSheet>, FormData>({
      query: (body) => ({ url: "/students/import/read", method: "POST", body }),
    }),

    /**
     * Which rows of a file are students the school already has: ONE request for the whole file (up to 1000 rows), before anything is
     * uploaded. Reads only (nothing is saved, nothing is marked stale).
     */
    matchImportRows: build.mutation<ApiResponse<{ matches: ImportMatch[]; knownParents?: string[] }>, { rows: ImportMatchRow[]; parentMobiles?: string[] }>({
      query: (body) => ({ url: "/students/import/match", method: "POST", body }),
    }),

    /**
     * A part of a bulk import (up to 100 rows): checked (`dryRun`) or admitted. Marks nothing stale by itself: the import screen sends
     * every part and then refreshes once (`refreshAfterImport`).
     */
    importStudents: build.mutation<ApiResponse<ImportResult>, { dryRun: boolean; allowOverCapacity: boolean; rows: ImportRowInput[] }>({
      query: (body) => ({ url: "/students/import", method: "POST", body }),
      onQueryStarted: (body, { dispatch, queryFulfilled }) => (body.dryRun ? undefined : readSessionAgain(queryFulfilled, dispatch)),
    }),

    /**
     * Active and inactive students. Making students inactive (they left) or active again (they came back) changes the list, the seats,
     * the pages of their brothers and sisters and the inactive list, so those are read again (only the ones on screen are). Nobody is
     * ever deleted.
     */
    getInactive: build.query<ApiResponse<InactivePage>, InactiveQuery>({
      query: (params) => ({ url: "/students/inactive", params }),
      providesTags: ["StudentInactive"],
    }),
    deactivateStudents: build.mutation<ApiResponse<StatusResult>, { ids: string[]; reason?: string } & LeaveFees>({
      query: (body) => ({ url: "/students/deactivate", method: "POST", body }),
      invalidatesTags: ["StudentList", "Capacity", "Student", "StudentInactive"],
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        await Promise.all([staleFees(queryFulfilled, dispatch), readSessionAgain(queryFulfilled, dispatch)]);
      },
    }),
    reactivateStudents: build.mutation<ApiResponse<StatusResult>, ReactivateInput>({
      query: (body) => ({ url: "/students/reactivate", method: "POST", body }),
      invalidatesTags: ["StudentList", "Capacity", "Student", "StudentInactive"],
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        await Promise.all([staleFees(queryFulfilled, dispatch), readSessionAgain(queryFulfilled, dispatch)]);
      },
    }),

    /**
     * A student leaves for another school: inactive, with the transfer certificate kept (nothing is deleted). The student's own page takes
     * the answer; the lists, the seats and the inactive list are read again where they are on screen.
     */
    transferOutStudent: build.mutation<ApiResponse<StudentDetail>, { id: string } & TransferOutInput & LeaveFees>({
      query: ({ id, ...body }) => ({ url: `/students/${id}/transfer-out`, method: "POST", body }),
      invalidatesTags: ["StudentList", "Capacity", "StudentInactive", "Student"],
      onQueryStarted: async (_body, { dispatch, queryFulfilled }) => {
        await Promise.all([staleFees(queryFulfilled, dispatch), readSessionAgain(queryFulfilled, dispatch)]);
      },
    }),

    /**
     * Promotion to the next academic year: the open list for the year that waits, and what is done to it. The list is one piece (it may hold
     * thousands of students), so every action answers with the whole list and that takes the place of the one on screen (`keepList`): nothing
     * is asked again. The approval also changes what the next year's classes will hold, but nothing on screen today.
     */
    getPromotion: build.query<ApiResponse<Promotion | null>, string>({
      query: (toAcademicYearId) => ({ url: "/students/promotions", params: { toAcademicYearId } }),
      providesTags: ["StudentPromotion"],
    }),
    /** The next year is made by the server when there is none, so nothing is said about it. */
    startPromotion: build.mutation<ApiResponse<Promotion>, void>({
      query: () => ({ url: "/students/promotions", method: "POST", body: {} }),
      invalidatesTags: (result, error) => (result ? ["PromotionPast"] : listAgain(error)),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    updatePromotion: build.mutation<ApiResponse<Promotion>, { id: string; entries: PromotionChange[] }>({
      query: ({ id, entries }) => ({ url: `/students/promotions/${id}`, method: "PATCH", body: { entries } }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    /** `kept` in the answer: how many students a person had decided about, who were left as they are; `all` decides about them by the result too. */
    checkResults: build.mutation<ApiResponse<Promotion & { kept?: number }>, { id: string; all?: boolean } & ResultRuleInput>({
      query: ({ id, ...body }) => ({ url: `/students/promotions/${id}/results`, method: "POST", body }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    /** Everybody who goes up to a class is put in its sections of the next year again. */
    shareSections: build.mutation<ApiResponse<Promotion>, { id: string; classId: string; by: ShareWay }>({
      query: ({ id, ...body }) => ({ url: `/students/promotions/${id}/sections`, method: "POST", body }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    /** `version`: the list as it was on the screen, so nothing somebody else changed meanwhile is sent unseen. */
    submitPromotion: build.mutation<ApiResponse<Promotion>, { id: string; version?: number }>({
      query: ({ id, version }) => ({ url: `/students/promotions/${id}/submit`, method: "POST", body: { version } }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    /** Sent too early: it is a draft again, everyone's decision as it was. */
    takeBackPromotion: build.mutation<ApiResponse<Promotion>, string>({
      query: (id) => ({ url: `/students/promotions/${id}/take-back`, method: "POST", body: {} }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    rejectPromotion: build.mutation<ApiResponse<Promotion>, { id: string; note?: string }>({
      query: ({ id, note }) => ({ url: `/students/promotions/${id}/reject`, method: "POST", body: note ? { note } : {} }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    approvePromotion: build.mutation<ApiResponse<Promotion>, { id: string; version?: number; duesReason?: string }>({
      query: ({ id, version, duesReason }) => ({ url: `/students/promotions/${id}/approve`, method: "POST", body: { version, ...(duesReason ? { duesReason } : {}) } }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    /** An approved list is a draft again, with everyone's decision as it was. */
    reopenPromotion: build.mutation<ApiResponse<Promotion>, string>({
      query: (id) => ({ url: `/students/promotions/${id}/reopen`, method: "POST", body: {} }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),
    cancelPromotion: build.mutation<ApiResponse<Promotion>, string>({
      query: (id) => ({ url: `/students/promotions/${id}/cancel`, method: "POST", body: {} }),
      invalidatesTags: (result, error) => (result ? ["PromotionPast"] : listAgain(error)),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),

    /** The lists that are done, and the cancelled ones that can still be opened again. */
    getPastPromotions: build.query<ApiResponse<PastPromotion[]>, void>({
      query: () => "/students/promotions/history",
      providesTags: ["PromotionPast"],
    }),
    /** One of them, with every student and what became of them since. */
    getPastPromotion: build.query<ApiResponse<Promotion>, string>({
      query: (id) => `/students/promotions/${id}`,
      providesTags: ["PromotionPast"],
    }),
    /** One cancelled by mistake is a draft again, everyone's decision as it was. */
    restorePromotion: build.mutation<ApiResponse<Promotion>, string>({
      query: (id) => ({ url: `/students/promotions/${id}/restore`, method: "POST", body: {} }),
      invalidatesTags: (result, error) => (result ? ["PromotionPast"] : ["PromotionPast", ...listAgain(error)]),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepList(queryFulfilled, dispatch),
    }),

    /**
     * After the new year has started: who still waits, who stays and how many went up. Every action answers with this as it is now, and that
     * takes its place (`keepPending`); a student who changed class or left changes the lists of students too.
     */
    getPendingResults: build.query<ApiResponse<PendingResults>, void>({
      query: () => "/students/promotions/pending",
      providesTags: ["StudentPromotion"],
    }),
    /** Last year's result, read now that the new year runs. Nobody is moved by it. */
    checkLateResults: build.mutation<ApiResponse<PendingResults>, LateResultsInput>({
      query: (body) => ({ url: "/students/promotions/pending/results", method: "POST", body }),
      invalidatesTags: (_result, error) => listAgain(error),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepPending(queryFulfilled, dispatch),
    }),
    resolveResult: build.mutation<ApiResponse<PendingResults>, { batchId: string; studentId: string; passed: boolean; percent?: number; classId?: string; passedOut?: boolean; duesReason?: string }>({
      query: ({ batchId, studentId, ...body }) => ({ url: `/students/promotions/${batchId}/pending/${studentId}`, method: "POST", body }),
      invalidatesTags: (result, error, { studentId, passedOut }) =>
        result ? ["StudentList", "Capacity", "PromotionPast", { type: "Student" as const, id: studentId }, ...(passedOut ? (["StudentInactive"] as const) : [])] : listAgain(error),
      async onQueryStarted({ passedOut }, { dispatch, queryFulfilled }) {
        // Who passed out left the school: their fees changed too, as with any student made inactive.
        if (passedOut) void staleFees(queryFulfilled, dispatch);
        await keepPending(queryFulfilled, dispatch);
      },
    }),
    /** Stay was pressed by mistake (or they passed a second exam): the student waits again. No class changes. */
    undoStay: build.mutation<ApiResponse<PendingResults>, { batchId: string; studentId: string }>({
      query: ({ batchId, studentId }) => ({ url: `/students/promotions/${batchId}/pending/${studentId}/undo`, method: "POST", body: {} }),
      invalidatesTags: (result, error) => (result ? ["PromotionPast"] : listAgain(error)),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepPending(queryFulfilled, dispatch),
    }),
    /** Everyone of one class who still waits goes up together (`withHeld`: those who failed or were marked Stay or Leave too). */
    promoteClass: build.mutation<ApiResponse<PendingResults>, { classId: string; toClassId?: string; withHeld?: boolean; passedOut?: boolean; duesReason?: string }>({
      query: (body) => ({ url: "/students/promotions/pending/promote", method: "POST", body }),
      invalidatesTags: (result, error, { passedOut }) => (result ? ["StudentList", "Capacity", "Student", "PromotionPast", ...(passedOut ? (["StudentInactive"] as const) : [])] : listAgain(error)),
      async onQueryStarted({ passedOut }, { dispatch, queryFulfilled }) {
        if (passedOut) void staleFees(queryFulfilled, dispatch);
        await keepPending(queryFulfilled, dispatch);
      },
    }),
    /** Those who went up this year: who may be brought back. */
    getMoved: build.query<ApiResponse<{ items: MovedStudent[] }>, void>({
      query: () => "/students/promotions/moved",
      providesTags: ["PromotionPast"],
    }),
    /** Promoted by mistake: back to last year's class, where they wait again. */
    bringBack: build.mutation<ApiResponse<PendingResults>, { studentIds: string[] }>({
      query: (body) => ({ url: "/students/promotions/moved/undo", method: "POST", body }),
      invalidatesTags: (result, error) => (result ? ["StudentList", "Capacity", "Student", "PromotionPast"] : ["PromotionPast", ...listAgain(error)]),
      onQueryStarted: (_arg, { dispatch, queryFulfilled }) => keepPending(queryFulfilled, dispatch),
    }),
    /** Roll numbers for the whole school, or a class, in one go. */
    giveRollNumbers: build.mutation<ApiResponse<{ updated: number; classes: number }>, GiveRollNumbersInput>({
      query: (body) => ({ url: "/students/roll-numbers", method: "POST", body }),
      invalidatesTags: (result) => (result ? ["StudentList", "Capacity", "Student", "StudentPromotion"] : []),
    }),

    /** A parent for a student who has none (a bulk upload brings students with only a name and a class); a parent the school has is linked. */
    addStudentGuardian: build.mutation<ApiResponse<StudentDetail>, { id: string } & AddGuardianInput>({
      query: ({ id, ...body }) => ({ url: `/students/${id}/guardians`, method: "POST", body }),
      invalidatesTags: (result) => (result ? ["StudentList", "StudentProfile", ...result.data.siblings.map((s) => ({ type: "Student" as const, id: s.id }))] : []),
      async onQueryStarted({ id }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(studentsApi.util.upsertQueryData("getStudent", id, data));
        } catch {
          // The dialog shows the reason.
        }
      },
    }),

    /** A guardian's own details: every child of theirs shows them, and the list shows the primary guardian's name and number. */
    updateGuardian: build.mutation<ApiResponse<GuardianMatch>, { id: string; refresh?: boolean } & UpdateGuardianInput>({
      query: ({ id, refresh: _refresh, ...body }) => ({ url: `/students/guardians/${id}`, method: "PATCH", body }),
      invalidatesTags: (result, _error, { refresh }) =>
        result && refresh !== false ? ["StudentList", "StudentProfile", ...result.data.children.map((c) => ({ type: "Student" as const, id: c.id }))] : [],
    }),
  }),
});

/** The dispatch RTK Query hands to `onQueryStarted`. */
type StudentsDispatch = ThunkDispatch<any, any, UnknownAction>;

/** The answer of an action is the whole list: it is put in the place of the one on screen (a cancelled list leaves it). */
async function keepList(done: Promise<{ data: ApiResponse<Promotion> }>, dispatch: StudentsDispatch): Promise<void> {
  try {
    const { data } = await done;
    const list = data.data;
    // Not in the store yet when the list was just made: it is put there.
    dispatch(studentsApi.util.upsertQueryData("getPromotion", list.toYear.id, { ...data, data: list.status === "cancelled" ? null : list }));
  } catch {
    // Refused: whoever asked says why.
  }
}

/** The same for who still waits once the new year runs. */
async function keepPending(done: Promise<{ data: ApiResponse<PendingResults> }>, dispatch: StudentsDispatch): Promise<void> {
  try {
    const { data } = await done;
    dispatch(studentsApi.util.updateQueryData("getPendingResults", undefined, () => data));
  } catch {
    // Refused: whoever asked says why.
  }
}

/** The next year's sections were changed (academicsApi): the promotion list puts its students in them anew. */
export const promotionChanged = () => studentsApi.util.invalidateTags(["StudentPromotion"]);

/**
 * After a Save that sent several changes with `refresh: false`: marks stale, once, exactly what those changes touched. The student on
 * screen is not among them (it already holds the server's answer), nor the seats (a move updates them from the answer).
 */
export const refreshAfterSave = (touched: { studentIds: string[] }) =>
  studentsApi.util.invalidateTags(["StudentList", "StudentProfile", "StudentTags", ...touched.studentIds.map((id) => ({ type: "Student" as const, id }))]);

/**
 * After a bulk import: the list and the seats changed, and parents already in the school may have gained children (their children's
 * pages show brothers and sisters), so every cached student page is dropped too. Only what is on screen is read again.
 */
export const refreshAfterImport = () => studentsApi.util.invalidateTags(["StudentList", "Capacity", "Student", "StudentTags"]);

export const {
  useGetStudentSettingsQuery,
  useUpdateStudentSettingsMutation,
  useGetExportPreviewQuery,
  useDownloadSheetMutation,
  useOpenFileMutation,
  useReadImportFileMutation,
  useImportStudentsMutation,
  useMatchImportRowsMutation,
  useGetStudentsQuery,
  useGetStudentQuery,
  useGetStudentTagsQuery,
  useGetCapacityQuery,
  useGetClassOverviewQuery,
  useLookupGuardianMutation,
  useCheckFormNumberMutation,
  useAdmitStudentMutation,
  useUpdateStudentMutation,
  useMoveStudentMutation,
  useUpdateGuardianMutation,
  useAddStudentGuardianMutation,
  useSetPrimaryGuardianMutation,
  useGetStudentProfileQuery,
  useUploadStudentFileMutation,
  useRemoveStudentFileMutation,
  useGetDocumentListQuery,
  useGetBusChoicesQuery,
  useGetRollCheckQuery,
  useGetStaffChoicesQuery,
  useSaveDocumentListMutation,
  useGetInactiveQuery,
  useDeactivateStudentsMutation,
  useReactivateStudentsMutation,
  useTransferOutStudentMutation,
  useGetPromotionQuery,
  useStartPromotionMutation,
  useUpdatePromotionMutation,
  useCheckResultsMutation,
  useShareSectionsMutation,
  useSubmitPromotionMutation,
  useTakeBackPromotionMutation,
  useRejectPromotionMutation,
  useApprovePromotionMutation,
  useReopenPromotionMutation,
  useCancelPromotionMutation,
  useGetPastPromotionsQuery,
  useGetPastPromotionQuery,
  useRestorePromotionMutation,
  useGetPendingResultsQuery,
  useCheckLateResultsMutation,
  useResolveResultMutation,
  usePromoteClassMutation,
  useUndoStayMutation,
  useGetMovedQuery,
  useBringBackMutation,
  useGiveRollNumbersMutation,
} = studentsApi;
