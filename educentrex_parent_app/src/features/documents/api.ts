/** The child's papers (2026-12-27): the list the school asks for, one photo of a paper, and a paper given from the phone. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { chatTime, longDay, todayInIndia } from '@/core/utils/dates';
import { showToast } from '@/shared/ui/toast';
import type {
  ChildDocument,
  ChildDocumentFile,
  DocumentSide,
  PickedFile,
} from '../child/types';

/** The most the school takes for one paper (the server says so too). */
export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

const BASE64 =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function toBase64(bytes: Uint8Array): string {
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

const sideParams = (side: DocumentSide) =>
  side === 'back' ? { side } : undefined;

export const isPhoto = (contentType: string) =>
  contentType.startsWith('image/');

/** "Uploaded by school staff · 27 Dec 2026, 1:24 pm". */
export function givenLine(file: ChildDocumentFile): string {
  const at = `${longDay(todayInIndia(new Date(file.uploadedAt)))}, ${chatTime(
    file.uploadedAt,
  )}`;
  return `Uploaded by ${
    file.uploadedBy === 'parent' ? 'parent' : 'school staff'
  } · ${at}`;
}

export const useChildDocuments = (childId: string) =>
  useQuery({
    queryKey: ['documents', childId],
    queryFn: async () => {
      const res = await authedApi.get(ApiEndpoints.documents(childId));
      return unwrap<{ documents: ChildDocument[] }>(res.data).documents;
    },
  });

/** A given paper's bytes as base64 (it is behind the sign-in): a picture is shown as `data:...`, a PDF by `PdfView`. */
export const useDocumentFile = (
  childId: string,
  key: string,
  side: DocumentSide,
  file: ChildDocumentFile | null,
) =>
  useQuery({
    queryKey: ['documentFile', childId, key, side, file?.uploadedAt],
    queryFn: async () => {
      const res = await authedApi.get(ApiEndpoints.document(childId, key), {
        responseType: 'arraybuffer',
        params: sideParams(side),
        // A 2 MB PDF on a slow line.
        timeout: 120_000,
      });
      return toBase64(new Uint8Array(res.data));
    },
    enabled: !!file,
  });

/** Gives one side of a paper that is still missing. */
export function useGiveDocument(childId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: {
      key: string;
      side: DocumentSide;
      file: PickedFile;
    }) => {
      const form = new FormData();
      // React Native sends a file as { uri, name, type }.
      form.append('document', input.file as unknown as Blob);
      const res = await authedApi.put(
        ApiEndpoints.document(childId, input.key),
        form,
        {
          params: sideParams(input.side),
          headers: { 'Content-Type': 'multipart/form-data' },
          // A photo on a slow line.
          timeout: 120_000,
        },
      );
      return unwrap<{ documents: ChildDocument[] }>(res.data).documents;
    },
    onSuccess: documents => {
      client.setQueryData(['documents', childId], documents);
      showToast('Uploaded. The school can see it now.');
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
}
