import { chatTime, longDay, todayInIndia } from '@/core/utils/dates';

/** A letter the school gave and the joining papers a teacher or staff member gives, as the server sends them. */
export interface LetterView {
  id: string;
  kind: 'joining' | 'experience';
  number: string;
  issuedOn: string;
  body: string;
  person: { name: string };
  status: 'valid' | 'cancelled';
  school: {
    name: string;
    address: string | null;
    phone: string | null;
    email: string | null;
    board: string | null;
    affiliationNumber: string | null;
  };
  principalName: string | null;
}

export const LETTER_NAMES = {
  joining: 'Joining letter',
  experience: 'Experience letter',
} as const;

export interface DocumentFile {
  name: string;
  size: number;
  contentType: string;
  uploadedAt: string;
  /** A student's paper: given by the school's staff or by the parent from the parent app (2026-12-27). */
  uploadedBy?: 'school' | 'parent';
  /** Until when I may still change or remove it on my own (I gave it, within 15 minutes, 2026-12-30). */
  changeableUntil?: string;
}

export { isFresh } from '@/features/requests/model';

/** Under a paper: who gave a student's and when ("Uploaded by parent · 27 Dec 2026, 1:24 pm"), else its name and day. */
export function givenLine(file: DocumentFile): string | null {
  if (!file.uploadedBy) {
    return null;
  }
  const at = `${longDay(todayInIndia(new Date(file.uploadedAt)))}, ${chatTime(file.uploadedAt)}`;
  return `Uploaded by ${file.uploadedBy === 'parent' ? 'parent' : 'school staff'} · ${at}`;
}

/** A paper the school asks for: its front, and its optional back side (2026-12-08). */
export interface PersonDocument {
  key: string;
  label: string;
  file: DocumentFile | null;
  back?: DocumentFile | null;
}

export type DocumentSide = 'front' | 'back';

/** The papers, and who they are of for a change request (a teacher or staff record; none on a student's list). */
export interface DocumentList {
  documents: PersonDocument[];
  requestTarget: string | null;
}

/** The server's limit for one document (backend: middleware/uploadDocument.ts). */
export const MAX_DOCUMENT_BYTES = 2 * 1024 * 1024;

/** A photo of a paper chosen on the phone. */
export interface DocumentPhoto {
  uri: string;
  name: string;
  type: string;
}

/** The lines under a letter's school name: phone, email, board. */
export const schoolLines = (s: LetterView['school']): string =>
  [
    s.phone && `Phone ${s.phone}`,
    s.email,
    s.board &&
      `${s.board}${
        s.affiliationNumber ? ` Affiliation ${s.affiliationNumber}` : ''
      }`,
  ]
    .filter(Boolean)
    .join(' · ');

export const isPhoto = (contentType: string) =>
  contentType.startsWith('image/');
