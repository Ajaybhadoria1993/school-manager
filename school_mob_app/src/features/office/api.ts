import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { withProgress } from '@/core/network/uploadProgress';
import { toBase64 } from '@/features/classwork/api';
import type {
  DocumentList,
  DocumentPhoto,
  DocumentSide,
  LetterView,
  PersonDocument,
} from './model';

/** The back side is asked for by name; the front is what a paper always was. */
const sideParams = (side: DocumentSide) =>
  side === 'back' ? { side } : undefined;

export const officeApi = {
  async letter(id: string): Promise<LetterView> {
    const res = await authedApi.get(ApiEndpoints.myLetter(id));
    return unwrap<LetterView>(res.data);
  },
  async documents(base: string): Promise<DocumentList> {
    const res = await authedApi.get(base);
    const data = unwrap<{
      documents: PersonDocument[];
      requestTarget?: string | null;
    }>(res.data);
    return {
      documents: data.documents,
      requestTarget: data.requestTarget ?? null,
    };
  },
  /** A saved photo as an address an Image can show. */
  async photo(
    base: string,
    key: string,
    contentType: string,
    side: DocumentSide = 'front',
  ): Promise<string> {
    const res = await authedApi.get(`${base}/${key}`, {
      responseType: 'arraybuffer',
      params: sideParams(side),
    });
    return `data:${contentType};base64,${toBase64(new Uint8Array(res.data))}`;
  },
  async save(
    base: string,
    key: string,
    photo: DocumentPhoto,
    side: DocumentSide = 'front',
  ): Promise<PersonDocument[]> {
    const form = new FormData();
    // React Native sends a file as { uri, name, type }.
    form.append('document', photo as unknown as Blob);
    const res = await withProgress(onUploadProgress =>
      authedApi.put(`${base}/${key}`, form, {
        params: sideParams(side),
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress,
        // A photo on a slow line.
        timeout: 120_000,
      }),
    );
    return unwrap<{ documents: PersonDocument[] }>(res.data).documents;
  },
  /** Takes off one side of a paper (2026-12-30): one's own within 15 minutes, else with an accepted request (the admin freely). */
  async remove(base: string, key: string, side: DocumentSide = 'front') {
    await authedApi.delete(`${base}/${key}`, { params: sideParams(side) });
  },
};
