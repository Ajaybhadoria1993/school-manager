import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { withProgress } from '@/core/network/uploadProgress';
import {
  diaryBody,
  type DayDiary,
  type DiaryPhotos,
  type DiaryView,
  type DiaryWords,
} from './model';

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** Bytes as base64 (the phone has no Buffer). */
export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n =
      bytes[i] * 65536 + (bytes[i + 1] ?? 0) * 256 + (bytes[i + 2] ?? 0);
    out +=
      BASE64[Math.floor(n / 262144) % 64] + BASE64[Math.floor(n / 4096) % 64];
    out += i + 1 < bytes.length ? BASE64[Math.floor(n / 64) % 64] : '=';
    out += i + 2 < bytes.length ? BASE64[n % 64] : '=';
  }
  return out;
}

export const classworkApi = {
  async day(view: DiaryView, date: string): Promise<DayDiary> {
    const res = await authedApi.get(ApiEndpoints.dayDiary, {
      params: { view, date },
    });
    return unwrap<DayDiary>(res.data);
  },
  async save(words: DiaryWords, photos: DiaryPhotos): Promise<void> {
    const body = diaryBody(words, photos);
    if (!(body instanceof FormData)) {
      await authedApi.put(ApiEndpoints.diary, body);
      return;
    }
    await withProgress(onUploadProgress =>
      authedApi.put(ApiEndpoints.diary, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
        // A few photos on a slow line.
        timeout: 120_000,
      }),
    );
  },
  /** A saved photo as an address an Image can show. */
  async photo(id: string, contentType: string): Promise<string> {
    const res = await authedApi.get(ApiEndpoints.diaryFile(id), {
      responseType: 'arraybuffer',
    });
    return `data:${contentType};base64,${toBase64(new Uint8Array(res.data))}`;
  },
};
