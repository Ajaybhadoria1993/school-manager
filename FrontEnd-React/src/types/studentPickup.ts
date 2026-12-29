/** Student dismissal: only the identifiers and details needed to confirm a handover. */
export interface PickupClass {
  id: string;
  name: string;
  sections: { id: string; name: string }[];
}

export interface PickupClasses {
  academicYear: { id: string; name: string } | null;
  items: PickupClass[];
}

export interface PickupStudent {
  id: string;
  name: string;
  admissionNumber: string;
  /** Two children of one name are told apart by the class and the father (2026-12-27). */
  fatherName?: string | null;
  place: {
    classId: string;
    className: string;
    sectionId: string | null;
    sectionName: string | null;
    /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
    sectionCount: number;
    rollNumber: number | null;
  } | null;
  /** Today's pickup; once done, with what the list's Preview shows (2026-12-27). */
  pickup: {
    pickedUp: boolean;
    pickedUpByName: string | null;
    releasedAt: string | null;
    id?: string;
    relation?: string;
    byParent?: boolean;
    mobile?: string | null;
    note?: string | null;
    hasPhoto?: boolean;
    releasedByName?: string;
  };
}

export interface PickupStudentPage {
  academicYear: { id: string; name: string } | null;
  items: PickupStudent[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface StudentPickupRecord {
  id: string;
  studentId: string;
  academicYearId: string;
  academicYearName: string;
  studentName: string;
  admissionNumber: string;
  classId: string;
  className: string;
  sectionId: string | null;
  sectionName: string | null;
  /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
  sectionCount: number;
  rollNumber: number | null;
  pickupDate: string;
  pickedUpByName: string;
  relation: string;
  /** One of the child's own parents came (2026-12-27). */
  byParent?: boolean;
  mobile: string | null;
  note: string | null;
  hasPhoto: boolean;
  releasedByName: string;
  releasedAt: string;
}

export interface StudentPickupRegister {
  date: string;
  items: StudentPickupRecord[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/** The child chosen at the gate (GET /student-pickup/students/:id/family): their photo and their parents', to see who may take them. */
export interface PickupFamily {
  student: {
    id: string;
    name: string;
    admissionNumber: string;
    gender: "Male" | "Female" | "Other" | null;
    photo: string | null;
    place: { className: string; sectionName: string | null; sectionCount: number; rollNumber: number | null } | null;
  };
  guardians: { id: string; name: string; relation: "Father" | "Mother" | "Guardian" | "Other"; isPrimary: boolean; photo: string | null }[];
  /** Today's pickup when it is done already. */
  pickup: { pickedUpByName: string; relation: string; releasedAt: string } | null;
  /** People who came for this child before and were not a parent (2026-12-28): each once, the latest first, with the photo taken then. */
  earlier?: { id: string; name: string; relation: string; mobile: string | null; photo: string | null; lastAt: string }[];
}

export interface PickupListQuery {
  q?: string;
  classId?: string;
  sectionId?: string;
  page: number;
  limit: number;
}

export interface PickupRegisterQuery extends PickupListQuery {
  date: string;
}
