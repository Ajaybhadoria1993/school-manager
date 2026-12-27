/**
 * A paper as a PDF from the phone's files (@react-native-documents/picker, 2026-12-27): a student's, a teacher's or a staff member's
 * document, up to 2 MB as the server takes it. React Native sends the picked file as { uri, name, type }.
 */
import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';

export interface PickedPdf {
  uri: string;
  name: string;
  type: string;
}

export const MAX_DOCUMENT_PDF_BYTES = 2 * 1024 * 1024;

/** Opens the phone's files for one PDF; null when the person closes it without choosing. Throws with words to show when it is too big. */
export async function pickDocumentPdf(key: string): Promise<PickedPdf | null> {
  try {
    const [file] = await pick({ type: [types.pdf] });
    if (!file) {
      return null;
    }
    if ((file.size ?? 0) > MAX_DOCUMENT_PDF_BYTES) {
      throw new Error('That PDF is bigger than 2 MB. Choose a smaller one.');
    }
    return { uri: file.uri, name: file.name ?? `${key}.pdf`, type: file.type ?? 'application/pdf' };
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw e;
  }
}
