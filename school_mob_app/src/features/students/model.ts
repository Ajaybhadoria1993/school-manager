/** Students as the API sends them (FrontEnd-React/src/types/students.ts), only what the app shows. */

export type StudentTab = 'active' | 'new' | 'inactive';

export const PAGE_SIZE = 30;

export interface StudentPlace {
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one, the section is not named (`classLabel`). */
  sectionCount: number;
  rollNumber: number | null;
}

export interface StudentRow {
  id: string;
  name: string;
  admissionNumber: string;
  status: 'active' | 'inactive';
  /** The number of the student's form in the office file (the list; the search finds it). */
  formNumber?: string | null;
  place: StudentPlace | null;
  /** How many details the student still lacks (a bulk upload brings students without them); the list marks the student. */
  missingCount?: number;
  /** The student's photo (`data:image/...`), or null: the list shows it, and it opens large (2026-12-27). */
  photo?: string | null;
  /** The father's name, and the primary parent (the list, 2026-12-30): with the class they tell children of one name apart. */
  fatherName?: string | null;
  primaryGuardian?: { name: string; relation: string } | null;
}

export interface InactiveStudent {
  id: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  sectionName: string | null;
  sectionCount: number;
}

export interface ListPage<T> {
  items: T[];
  page: number;
  total: number;
  totalPages: number;
}

export interface StudentCounts {
  academicYear: { id: string; name: string } | null;
  totals: { students: number; newAdmissions: number; inactive: number };
}

export interface ClassItem {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

export interface Guardian {
  id: string;
  name: string;
  relation: string;
  mobile: string | null;
  alternateMobile: string | null;
  email?: string | null;
  occupation?: string | null;
}

/** An open route a child can be put on (FrontEnd-React `BusChoice`): its bus and its stops, when the school wrote them. */
export interface BusChoice {
  id: string;
  name: string;
  vehicle: string | null;
  stops: string[];
}

/** The bus a child rides, as the student's page says it. */
export interface StudentBus {
  routeId: string;
  routeName: string;
  stop: string;
  vehicle: string | null;
}

export interface StudentDetail extends StudentRow {
  /** The school bus the child takes (null: none). */
  bus?: StudentBus | null;
  /** Empty for a student who came from a bulk upload without them. */
  gender: string | null;
  dateOfBirth: string | null;
  /** What the student still lacks, in the website's words (computed by the server, never stored). */
  missing?: string[];
  admissionDate: string;
  address: {
    line1: string | null;
    line2: string | null;
    city: string | null;
    state: string | null;
    pincode: string | null;
  };
  bloodGroup: string | null;
  category: string | null;
  religion?: string | null;
  nationality?: string | null;
  aadhaarNumber?: string | null;
  samagraId?: string | null;
  apaarId?: string | null;
  pen?: string | null;
  srNumber?: string | null;
  formNumber?: string | null;
  emergencyMobile?: string | null;
  disability?: string | null;
  medicalNotes?: string | null;
  feeConcession?: string | null;
  transportRoute?: string | null;
  transportStop?: string | null;
  rteSeat: boolean;
  bpl: boolean;
  hosteler?: boolean;
  tuitionOnly?: boolean;
  previousSchool: {
    name: string;
    lastClass: string | null;
    tcNumber: string | null;
    tcDate?: string | null;
  } | null;
  guardians: Guardian[];
  enrolments: {
    id: string;
    academicYear: { name: string } | null;
    classId: string;
    className: string;
    sectionName: string | null;
    sectionCount: number;
    rollNumber: number | null;
  }[];
  siblings: {
    familyRelation?: string | null;
    id: string;
    name: string;
    className: string | null;
    sectionName: string | null;
    sectionCount: number;
  }[];
  inactive: { at: string; reason: string | null } | null;
}

export interface StudentProfile {
  photo: boolean;
  documents: { file: unknown }[];
  details: { done: boolean }[];
}

/**
 * "Class 5A", "Nursery - A"; a class with one section (or none) is just the class, "Class 5" (the website's `sectionedName`).
 * `sectionCount` is how many sections the class has that year, as the API sends it.
 */
export function classLabel(
  className: string | null,
  sectionName: string | null,
  sectionCount: number,
): string {
  if (!className) {
    return 'No class';
  }
  if (!sectionName || sectionCount <= 1) {
    return className;
  }
  return /\d$/.test(className) && /^[A-Za-z]{1,2}$/.test(sectionName)
    ? `${className}${sectionName}`
    : `${className} - ${sectionName}`;
}

export function listParams(
  tab: StudentTab,
  search: string,
  classId: string | null,
  page: number,
  mark: string | null = null,
) {
  const q = search.trim();
  const byClass = tab !== 'inactive' && classId;
  return {
    ...(q ? { q } : {}),
    ...(byClass ? { classId: byClass } : {}),
    ...(tab !== 'inactive' && mark ? { mark } : {}),
    ...(tab === 'new' ? { admitted: 'year' as const } : {}),
    page,
    limit: PAGE_SIZE,
  };
}

/** The same sum as the website's profile card: the photo counts as one paper. */
export function profilePercent(profile: StudentProfile): number {
  const done =
    profile.documents.filter(d => d.file).length +
    (profile.photo ? 1 : 0) +
    profile.details.filter(d => d.done).length;
  const all = profile.documents.length + 1 + profile.details.length;
  return Math.floor((done * 100) / all);
}
