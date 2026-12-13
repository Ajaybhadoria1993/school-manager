import axios from 'axios';
import { apiErrorMessage, authedApi, unwrap } from '@/core/network/apiClient';
import type {
  AdmitSettings,
  FromInquiry,
  GuardianMatch,
  PlaceClass,
} from './model';

async function get<T>(url: string): Promise<T> {
  return unwrap<T>((await authedApi.get(url)).data);
}

async function post<T>(url: string, body: unknown): Promise<T> {
  return unwrap<T>((await authedApi.post(url, body)).data);
}

/** The year, the classes with their sections and what the school needs of an admission: read once when the form opens. */
export interface AdmitSetup {
  year: string | null;
  classes: PlaceClass[];
  settings: AdmitSettings;
  /** The inquiry the admission starts from, when there is one. */
  inquiry?: FromInquiry;
}

export const admitApi = {
  async setup(inquiryId?: string): Promise<AdmitSetup> {
    const [capacity, structure, settings, inquiry] = await Promise.all([
      get<{ academicYear: { name: string } | null }>('/students/capacity'),
      get<{ classes: PlaceClass[] }>('/academics/structure'),
      get<AdmitSettings>('/students/settings'),
      inquiryId ? get<FromInquiry>(`/inquiries/${inquiryId}`) : undefined,
    ]);
    return {
      year: capacity.academicYear?.name ?? null,
      classes: structure.classes,
      settings,
      inquiry,
    };
  },
  lookup: async (mobile: string) =>
    (
      await post<{ guardian: GuardianMatch | null }>(
        '/students/guardians/lookup',
        { mobile },
      )
    ).guardian,
  admit: (body: Record<string, unknown>) =>
    post<{ id: string; name: string; admissionNumber?: string }>(
      '/students',
      body,
    ),
};

/** What the server said when it refused: the code, its words and the boxes it points at. */
export interface Refusal {
  code?: string;
  message: string;
  details: Record<string, unknown>[];
}

export function refusalOf(e: unknown): Refusal {
  const body = axios.isAxiosError(e)
    ? (e.response?.data as { code?: string; details?: unknown } | undefined)
    : undefined;
  return {
    code: body?.code,
    message: apiErrorMessage(e),
    details: Array.isArray(body?.details)
      ? (body.details as Record<string, unknown>[])
      : [],
  };
}
