/**
 * A resume from the phone's files (@react-native-documents/picker): a PDF up to 10 MB (the server compresses it) or a Word file up to 2 MB, the same rule as the website and the server
 * (which looks inside the file too). React Native sends the picked file as { uri, name, type }.
 */
import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';

export interface PickedResume {
  uri: string;
  name: string;
  type: string;
  size: number;
}

export const MAX_RESUME_BYTES = 2 * 1024 * 1024;
export const MAX_PDF_BYTES = 10 * 1024 * 1024;

/** What is wrong with the file, or null. */
export function resumeProblem(file: { name: string; size: number }): string | null {
  if (!/\.(pdf|docx?)$/i.test(file.name)) {
    return 'The resume must be a PDF or Word file.';
  }
  const limit = /\.pdf$/i.test(file.name) ? MAX_PDF_BYTES : MAX_RESUME_BYTES;
  if (file.size > limit) {
    return `The resume is bigger than ${limit / (1024 * 1024)} MB. Choose a smaller file.`;
  }
  return null;
}

/** "240 KB", "1.5 MB". */
export function fileSizeText(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Opens the phone's files for one PDF or Word file; null when the person closes it without choosing. */
export async function pickResume(): Promise<PickedResume | null> {
  try {
    const [file] = await pick({ type: [types.pdf, types.doc, types.docx] });
    if (!file) {
      return null;
    }
    return {
      uri: file.uri,
      name: file.name ?? 'resume.pdf',
      type: file.type ?? 'application/pdf',
      size: file.size ?? 0,
    };
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw e;
  }
}
