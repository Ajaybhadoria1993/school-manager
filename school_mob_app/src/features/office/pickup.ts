/**
 * Pickup at the gate (the website's Student pickup > Pickup, 2026-12-27; the app 2026-12-28): find the child by name, see their parents with the
 * photos the school saved, choose who has come (a parent, or someone else with a name and a relation), a photo of that person with their
 * permission if wanted, and Save. The parent is told on the app. Whoever has `pickup.release`; the server checks again.
 */
import { authedApi } from '@/core/network/apiClient';
import { withProgress } from '@/core/network/uploadProgress';

export interface PickupPlace {
  className: string;
  sectionName: string | null;
  sectionCount: number;
  rollNumber: number | null;
}

export interface PickupStudent {
  id: string;
  name: string;
  admissionNumber: string;
  fatherName?: string | null;
  place: PickupPlace | null;
  pickup: { pickedUp: boolean; pickedUpByName: string | null };
}

export interface PickupFamily {
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    photo: string | null;
    place: PickupPlace | null;
  };
  guardians: {
    id: string;
    name: string;
    relation: string;
    isPrimary: boolean;
    photo: string | null;
  }[];
  pickup: {
    pickedUpByName: string;
    relation: string;
    releasedAt: string;
  } | null;
  /** People who came for this child before and were not a parent (2026-12-28): each once, the latest first, with the photo taken then. */
  earlier?: {
    id: string;
    name: string;
    relation: string;
    mobile: string | null;
    photo: string | null;
    lastAt: string;
  }[];
}

/** Who else may come for a child (the website's list); "other" asks the relation in words. */
export const OTHER_RELATIONS = [
  'Grandmother',
  'Grandfather',
  'Brother',
  'Sister',
  'Aunt',
  'Uncle',
  'Family driver',
] as const;
export const OTHER = 'other';
export const SOMEONE_ELSE = 'someone-else';
/** Someone who came before (2026-12-28): `earlier:` and the earlier pickup's id. */
export const EARLIER = 'earlier:';

export const earlierChosen = (family: PickupFamily, who: string) =>
  who.startsWith(EARLIER)
    ? family.earlier?.find(e => EARLIER + e.id === who)
    : undefined;

export interface PickupPhoto {
  uri: string;
  type: string;
}

export interface PickupAnswer {
  /** A guardian's id, or SOMEONE_ELSE. */
  who: string;
  name: string;
  relationChoice: string;
  otherRelation: string;
  mobile: string;
  note: string;
}

export const emptyAnswer: PickupAnswer = {
  who: '',
  name: '',
  relationChoice: '',
  otherRelation: '',
  mobile: '',
  note: '',
};

/** The website's checks, said the same way; null when it may be sent. */
export function pickupProblem(a: PickupAnswer): string | null {
  if (!a.who) {
    return 'Choose who has come for the child.';
  }
  if (a.who !== SOMEONE_ELSE) {
    return null;
  }
  if (a.name.trim().length < 2) {
    return 'Enter the name of the person who has come.';
  }
  const relation =
    a.relationChoice === OTHER ? a.otherRelation.trim() : a.relationChoice;
  if (relation.length < 2) {
    return a.relationChoice === OTHER
      ? 'Enter how this person is related to the child.'
      : 'Choose how this person is related to the child.';
  }
  const digits = a.mobile.replace(/\D/g, '');
  if (digits && !/^[6-9]\d{9}$/.test(digits)) {
    return 'Enter a 10-digit mobile number starting with 6, 7, 8 or 9.';
  }
  return null;
}

/** "Class 1 A · Roll 4", or "Class not assigned". */
export const placeText = (
  place: PickupPlace | null,
  classLabel: (c: string, s: string | null, n: number) => string,
) =>
  place
    ? `${classLabel(place.className, place.sectionName, place.sectionCount)}${
        place.rollNumber ? ` · Roll ${place.rollNumber}` : ''
      }`
    : 'Class not assigned';

export const pickupApi = {
  find: async (q: string) =>
    (
      await authedApi.get<{ data: { items: PickupStudent[] } }>(
        '/student-pickup/students',
        { params: { q, page: 1, limit: 12 } },
      )
    ).data.data.items,
  family: async (id: string) =>
    (
      await authedApi.get<{ data: PickupFamily }>(
        `/student-pickup/students/${id}/family`,
      )
    ).data.data,
  release: (
    family: PickupFamily,
    a: PickupAnswer,
    photo: PickupPhoto | null,
  ) => {
    const parent = family.guardians.find(g => g.id === a.who);
    const before = earlierChosen(family, a.who);
    const form = new FormData();
    form.append(
      'pickedUpByName',
      parent ? parent.name : before ? before.name : a.name.trim(),
    );
    form.append(
      'relation',
      parent
        ? parent.relation
        : before
        ? before.relation
        : a.relationChoice === OTHER
        ? a.otherRelation.trim()
        : a.relationChoice,
    );
    if (parent) {
      form.append('guardianId', parent.id);
    }
    // The server keeps their saved number and photo, unless a new photo is taken now.
    if (before) {
      form.append('earlierId', before.id);
    }
    form.append(
      'mobile',
      parent || before ? '' : a.mobile.replace(/\D/g, ''),
    );
    form.append('note', a.note.trim());
    if (photo) {
      // React Native sends a file as { uri, name, type }.
      form.append('photo', {
        uri: photo.uri,
        name: 'pickup-photo.jpg',
        type: photo.type,
      } as unknown as Blob);
    }
    return withProgress(onUploadProgress =>
      authedApi.post(
        `/student-pickup/students/${family.student.id}/release`,
        form,
        {
          headers: { 'Content-Type': 'multipart/form-data' },
          onUploadProgress,
          timeout: 120_000,
        },
      ),
    );
  },
};
