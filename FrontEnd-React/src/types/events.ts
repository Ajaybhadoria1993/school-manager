/** Events and functions (2026-12-07, docs/events.md): a program of the school and the money it asks, apart from Fees. */

export type Participation = "compulsory" | "optional";
export type EventPayMode = "cash" | "upi" | "cheque" | "bank_transfer" | "card" | "online";
/** upcoming, on (today is one of its days), over. */
export type EventStatus = "upcoming" | "on" | "over";
export type EventRowStatus = "paid" | "part" | "due" | "not_joining" | "not_asked" | "joining" | "free";

export interface EventFigures {
  students: number;
  joining: number;
  notJoining: number;
  notAsked: number;
  paid: number;
  part: number;
  due: number;
  expected: number;
  collected: number;
  left: number;
}

export interface SchoolEvent {
  id: string;
  title: string;
  startDate: string;
  endDate: string;
  /** For the whole school (no classes chosen). */
  everyone: boolean;
  classIds: string[];
  classNames: string[];
  note: string | null;
  charge: { amount: number; dueDate: string | null } | null;
  participation: Participation;
  status: EventStatus;
  createdBy: string;
  figures: EventFigures;
}

export interface EventList {
  year: { id: string; name: string; status: string } | null;
  items: SchoolEvent[];
}

export interface EventBody {
  title: string;
  startDate: string;
  endDate: string | null;
  classIds: string[];
  note: string | null;
  charge: { amount: number; dueDate: string | null } | null;
  participation: Participation;
}

export interface EventStudent {
  studentId: string;
  name: string;
  admissionNumber: string;
  classId: string;
  classLabel: string;
  left: boolean;
  guardian: { name: string; mobile: string | null } | null;
  choice: "yes" | "no" | null;
  paid: number;
  due: number;
  status: EventRowStatus;
}

export type EventStudentShow = "all" | "due" | "paid" | "joining" | "not_joining" | "not_asked";

export interface EventReceipt {
  id: string;
  number: string;
  eventId: string;
  eventTitle: string;
  studentId: string;
  studentName: string;
  paidOn: string;
  amount: number;
  mode: EventPayMode;
  reference: string | null;
  note: string | null;
  receivedBy: string;
  status: "valid" | "cancelled";
  cancelled: { at: string; by: string; reason: string } | null;
}

export interface EventPayBody {
  amount: number;
  mode: EventPayMode;
  reference?: string;
  paidOn?: string;
  note?: string;
}
