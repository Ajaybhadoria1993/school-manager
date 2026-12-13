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
  place: {
    classId: string;
    className: string;
    sectionId: string | null;
    sectionName: string | null;
    /** How many sections the class has that year: with one (or none) the section is not named (`sectionedName`). */
    sectionCount: number;
    rollNumber: number | null;
  } | null;
  pickup: { pickedUp: boolean; pickedUpByName: string | null; releasedAt: string | null };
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
