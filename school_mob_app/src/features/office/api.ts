import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { toBase64 } from '@/features/classwork/api';
import type { DocumentPhoto, LetterView, PersonDocument } from './model';

export const officeApi = {
  async letter(id: string): Promise<LetterView> {
    const res = await authedApi.get(ApiEndpoints.myLetter(id));
    return unwrap<LetterView>(res.data);
  },
  async documents(base: string): Promise<PersonDocument[]> {
    const res = await authedApi.get(base);
    return unwrap<{ documents: PersonDocument[] }>(res.data).documents;
  },
  /** A saved photo as an address an Image can show. */
  async photo(base: string, key: string, contentType: string): Promise<string> {
    const res = await authedApi.get(`${base}/${key}`, {
      responseType: 'arraybuffer',
    });
    return `data:${contentType};base64,${toBase64(new Uint8Array(res.data))}`;
  },
  async save(
    base: string,
    key: string,
    photo: DocumentPhoto,
  ): Promise<PersonDocument[]> {
    const form = new FormData();
    // React Native sends a file as { uri, name, type }.
    form.append('document', photo as unknown as Blob);
    const res = await authedApi.put(`${base}/${key}`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      // A photo on a slow line.
      timeout: 120_000,
    });
    return unwrap<{ documents: PersonDocument[] }>(res.data).documents;
  },
};
