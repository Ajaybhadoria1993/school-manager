import { createApi } from "@reduxjs/toolkit/query/react";
import type { MarksheetLetterhead, MarksheetPage, MarksheetTemplate, MarksheetTemplateBody, AdmitCard, ApiResponse, Certificate, CertificateSheet, CertificateType, DocumentOptions, DocumentSettings, GradeBand, MarksEntry, IdCard, ParentPhotos, ReportCard } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";
import { studentsApi } from "./studentsApi";

/** The students' lists show the photo too: after a change to one, they are read again. */
async function refreshStudentLists(_input: unknown, { dispatch, queryFulfilled }: { dispatch: (action: ReturnType<typeof studentsApi.util.invalidateTags>) => unknown; queryFulfilled: PromiseLike<unknown> }) {
  await queryFulfilled.then(() => dispatch(studentsApi.util.invalidateTags(["StudentList", "StudentInactive"])), () => undefined);
}

/**
 * What the school prints for a student (2026-11-19): the ID card and the exam report card (one student, or a whole class or section), and the
 * student's photo for the card. One tag: a new photo makes the cards and the photo stale, so each asks again once, only while it is open.
 */
export const documentsApi = createApi({
  reducerPath: "documentsApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["Documents", "Marksheet"],
  refetchOnMountOrArgChange: true,
  endpoints: (build) => ({
    getDocumentOptions: build.query<ApiResponse<DocumentOptions>, void>({ query: () => "/documents/options", providesTags: ["Documents"] }),
    getIdCard: build.query<ApiResponse<IdCard>, string>({ query: (studentId) => `/documents/students/${studentId}/id-card`, providesTags: ["Documents"] }),
    getReportCard: build.query<ApiResponse<ReportCard>, { studentId: string; examId: string }>({
      query: ({ studentId, examId }) => ({ url: `/documents/students/${studentId}/report-card`, params: { examId } }),
      providesTags: ["Documents"],
    }),
    getClassIdCards: build.query<ApiResponse<{ items: IdCard[] }>, { classId: string; sectionId?: string }>({
      query: ({ classId, sectionId }) => ({ url: `/documents/classes/${classId}/id-cards`, params: sectionId ? { sectionId } : {} }),
      providesTags: ["Documents"],
    }),
    getClassReportCards: build.query<ApiResponse<{ items: ReportCard[] }>, { classId: string; examId: string; sectionId?: string }>({
      query: ({ classId, examId, sectionId }) => ({ url: `/documents/classes/${classId}/report-cards`, params: { examId, ...(sectionId ? { sectionId } : {}) } }),
      providesTags: ["Documents"],
    }),
    getAdmitCard: build.query<ApiResponse<AdmitCard>, { studentId: string; examId: string }>({
      query: ({ studentId, examId }) => ({ url: `/documents/students/${studentId}/admit-card`, params: { examId } }),
      providesTags: ["Documents"],
    }),
    getClassAdmitCards: build.query<ApiResponse<{ items: AdmitCard[] }>, { classId: string; examId: string; sectionId?: string }>({
      query: ({ classId, examId, sectionId }) => ({ url: `/documents/classes/${classId}/admit-cards`, params: { examId, ...(sectionId ? { sectionId } : {}) } }),
      providesTags: ["Documents"],
    }),
    getMarksheet: build.query<ApiResponse<MarksheetPage>, void>({ query: () => "/documents/marksheet", providesTags: ["Marksheet"], keepUnusedDataFor: 0 }),
    saveMarksheetLetterhead: build.mutation<ApiResponse<MarksheetLetterhead>, MarksheetLetterhead>({
      query: (body) => ({ url: "/documents/marksheet/letterhead", method: "PUT", body }),
      invalidatesTags: ["Marksheet"],
    }),
    saveMarksheetLogo: build.mutation<ApiResponse<{ boardLogo: string | null }>, File>({
      query: (file) => {
        const body = new FormData();
        body.append("logo", file);
        return { url: "/documents/marksheet/logo", method: "PUT", body };
      },
      invalidatesTags: ["Marksheet"],
    }),
    removeMarksheetLogo: build.mutation<ApiResponse<{ boardLogo: string | null }>, void>({
      query: () => ({ url: "/documents/marksheet/logo", method: "DELETE" }),
      invalidatesTags: ["Marksheet"],
    }),
    createMarksheetTemplate: build.mutation<ApiResponse<MarksheetTemplate>, MarksheetTemplateBody>({
      query: (body) => ({ url: "/documents/marksheet/templates", method: "POST", body }),
      invalidatesTags: ["Marksheet"],
    }),
    saveMarksheetTemplate: build.mutation<ApiResponse<MarksheetTemplate>, MarksheetTemplate>({
      query: ({ id, ...body }) => ({ url: `/documents/marksheet/templates/${id}`, method: "PUT", body }),
      invalidatesTags: ["Marksheet"],
    }),
    removeMarksheetTemplate: build.mutation<ApiResponse<{ id: string }>, string>({
      query: (id) => ({ url: `/documents/marksheet/templates/${id}`, method: "DELETE" }),
      invalidatesTags: ["Marksheet"],
    }),
    saveRemark: build.mutation<ApiResponse<{ remark: string | null }>, { studentId: string; examId: string; remark: string }>({
      query: (body) => ({ url: "/documents/remarks", method: "PUT", body }),
      invalidatesTags: ["Documents"],
    }),
    getDocumentSettings: build.query<ApiResponse<DocumentSettings>, void>({ query: () => "/documents/settings", providesTags: ["Documents"] }),
    saveDocumentSettings: build.mutation<ApiResponse<DocumentSettings>, { passPercent: number; gradeBands: GradeBand[]; marksEntry?: MarksEntry; showRank: boolean; principalName: string }>({
      query: (body) => ({ url: "/documents/settings", method: "PUT", body }),
      invalidatesTags: ["Documents"],
    }),
    resetDocumentSettings: build.mutation<ApiResponse<DocumentSettings>, void>({ query: () => ({ url: "/documents/settings", method: "DELETE" }), invalidatesTags: ["Documents"] }),
    getCertificates: build.query<ApiResponse<{ items: Certificate[]; limit: number }>, { type?: CertificateType; studentId?: string }>({
      query: (params) => ({ url: "/documents/certificates", params }),
      providesTags: ["Documents"],
    }),
    getCertificate: build.query<ApiResponse<CertificateSheet>, string>({ query: (id) => `/documents/certificates/${id}`, providesTags: ["Documents"] }),
    issueCertificate: build.mutation<ApiResponse<Certificate>, { studentId: string; type: CertificateType; purpose: string; conduct: string }>({
      query: ({ studentId, ...body }) => ({ url: `/documents/students/${studentId}/certificates`, method: "POST", body }),
      invalidatesTags: ["Documents"],
    }),
    cancelCertificate: build.mutation<ApiResponse<Certificate>, { id: string; reason: string }>({
      query: ({ id, reason }) => ({ url: `/documents/certificates/${id}/cancel`, method: "POST", body: { reason } }),
      invalidatesTags: ["Documents"],
    }),
    /** Students to issue a certificate for, by what is typed (a name or an admission number). */
    searchDocumentStudents: build.query<ApiResponse<{ items: { id: string; name: string; admissionNumber: string; classLabel: string | null }[] }>, string>({ query: (q) => ({ url: "/documents/students/search", params: { q } }) }),
    getStudentPhoto: build.query<ApiResponse<{ photo: string | null }>, string>({ query: (studentId) => `/documents/students/${studentId}/photo`, providesTags: ["Documents"] }),
    saveStudentPhoto: build.mutation<ApiResponse<{ photo: string | null }>, { studentId: string; body: FormData }>({
      query: ({ studentId, body }) => ({ url: `/documents/students/${studentId}/photo`, method: "PUT", body }),
      invalidatesTags: ["Documents"],
      onQueryStarted: refreshStudentLists,
    }),
    removeStudentPhoto: build.mutation<ApiResponse<{ photo: null }>, string>({ query: (studentId) => ({ url: `/documents/students/${studentId}/photo`, method: "DELETE" }), invalidatesTags: ["Documents"], onQueryStarted: refreshStudentLists }),
    /** The photos of a student's parents, by the parent's id (only the parents who have one). A change reads this student's again, nothing else. */
    getParentPhotos: build.query<ApiResponse<ParentPhotos>, string>({ query: (studentId) => `/documents/students/${studentId}/parent-photos`, providesTags: (_r, _e, studentId) => [{ type: "Documents", id: `parents-${studentId}` }] }),
    saveParentPhoto: build.mutation<ApiResponse<ParentPhotos>, { studentId: string; guardianId: string; body: FormData }>({
      query: ({ studentId, guardianId, body }) => ({ url: `/documents/students/${studentId}/parents/${guardianId}/photo`, method: "PUT", body }),
      invalidatesTags: (_r, _e, { studentId }) => [{ type: "Documents", id: `parents-${studentId}` }],
    }),
    removeParentPhoto: build.mutation<ApiResponse<ParentPhotos>, { studentId: string; guardianId: string }>({
      query: ({ studentId, guardianId }) => ({ url: `/documents/students/${studentId}/parents/${guardianId}/photo`, method: "DELETE" }),
      invalidatesTags: (_r, _e, { studentId }) => [{ type: "Documents", id: `parents-${studentId}` }],
    }),
  }),
});

export const {
  useGetDocumentOptionsQuery,
  useGetMarksheetQuery,
  useSaveMarksheetLetterheadMutation,
  useCreateMarksheetTemplateMutation,
  useSaveMarksheetLogoMutation,
  useRemoveMarksheetLogoMutation,
  useSaveMarksheetTemplateMutation,
  useRemoveMarksheetTemplateMutation,
  useGetIdCardQuery,
  useGetReportCardQuery,
  useGetClassIdCardsQuery,
  useGetClassReportCardsQuery,
  useGetAdmitCardQuery,
  useGetClassAdmitCardsQuery,
  useSaveRemarkMutation,
  useGetDocumentSettingsQuery,
  useSaveDocumentSettingsMutation,
  useResetDocumentSettingsMutation,
  useGetCertificatesQuery,
  useGetCertificateQuery,
  useIssueCertificateMutation,
  useCancelCertificateMutation,
  useSearchDocumentStudentsQuery,
  useGetStudentPhotoQuery,
  useSaveStudentPhotoMutation,
  useRemoveStudentPhotoMutation,
  useGetParentPhotosQuery,
  useSaveParentPhotoMutation,
  useRemoveParentPhotoMutation,
} = documentsApi;
