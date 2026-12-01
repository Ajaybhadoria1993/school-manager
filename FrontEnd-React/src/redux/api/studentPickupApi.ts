import { createApi } from "@reduxjs/toolkit/query/react";
import type { ApiResponse, PickupClasses, PickupListQuery, PickupRegisterQuery, PickupStudentPage, StudentPickupRecord, StudentPickupRegister } from "../../types";
import { baseQueryWithReauth } from "./baseQueryWithReauth";

export const studentPickupApi = createApi({
  reducerPath: "studentPickupApi",
  baseQuery: baseQueryWithReauth,
  tagTypes: ["PickupClasses", "PickupStudents", "PickupRegister"],
  refetchOnMountOrArgChange: 30,
  refetchOnReconnect: true,
  endpoints: (build) => ({
    getPickupClasses: build.query<ApiResponse<PickupClasses>, void>({
      query: () => "/student-pickup/classes",
      providesTags: ["PickupClasses"],
    }),
    getPickupStudents: build.query<ApiResponse<PickupStudentPage>, PickupListQuery>({
      query: (params) => ({ url: "/student-pickup/students", params }),
      providesTags: ["PickupStudents"],
    }),
    getPickupRegister: build.query<ApiResponse<StudentPickupRegister>, PickupRegisterQuery>({
      query: (params) => ({ url: "/student-pickup/register", params }),
      providesTags: ["PickupRegister"],
    }),
    releaseStudent: build.mutation<ApiResponse<StudentPickupRecord>, { id: string; body: FormData }>({
      query: ({ id, body }) => ({ url: `/student-pickup/students/${id}/release`, method: "POST", body }),
      invalidatesTags: ["PickupStudents", "PickupRegister"],
    }),
    /** Return a temporary object URL (a serializable string) for the photo stored on one register entry. */
    getPickupPhoto: build.mutation<string, string>({
      async queryFn(id, _api, _extra, baseQuery) {
        const result = await baseQuery({
          url: `/student-pickup/register/${id}/photo`,
          responseHandler: async (response) => {
            if (!response.ok) return response.json().catch(() => null);
            return URL.createObjectURL(await response.blob());
          },
        });
        return result.error ? { error: result.error } : { data: result.data as string };
      },
    }),
  }),
});

export const {
  useGetPickupClassesQuery,
  useGetPickupStudentsQuery,
  useGetPickupRegisterQuery,
  useReleaseStudentMutation,
  useGetPickupPhotoMutation,
} = studentPickupApi;
