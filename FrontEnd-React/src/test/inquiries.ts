import type { Inquiry, InquiryCounts, InquiryKindCounts, InquiryList, InquirySummary, PersonInquiry, PersonInquiryList } from "../types";

/** Inquiries as the server sends them (docs/inquiries.md), for the page tests. */
export const KINDS: InquiryKindCounts = { student: 3, teacher: 1, staff: 0, other: 2 };
export const COUNTS: InquiryCounts = { kinds: KINDS, all: 3, open: 2, dueToday: 1, overdue: 0, byStatus: { new: 1, follow_up: 1, visited: 0, admitted: 1, not_interested: 0 } };

export const AARAV: InquirySummary = {
  id: "i1",
  number: "INQ-0002",
  parentName: "Rohit Sharma",
  mobile: "9876500001",
  childName: "Aarav Sharma",
  className: "Class 1",
  children: [{ id: "k1", name: "Aarav Sharma", className: "Class 1", admitted: false }],
  session: "2027-2028",
  source: "walk_in",
  sourceLabel: "Walk-in",
  status: "new",
  statusLabel: "New",
  nextFollowUp: "2026-12-07",
  overdue: false,
  followUpCount: 0,
  lastTalk: null,
  createdAt: "2026-12-06T10:00:00.000Z",
};
export const IRA: InquirySummary = { ...AARAV, id: "i2", number: "INQ-0001", parentName: "Neha Jain", mobile: "9876500002", childName: "Ira Jain", className: null, children: [{ id: "k2", name: "Ira Jain", className: null, admitted: false }], status: "follow_up", statusLabel: "Follow-up", nextFollowUp: null, followUpCount: 1, lastTalk: { at: "2026-12-05T10:00:00.000Z", note: "Will visit" } };

export const list = (items: InquirySummary[] = [AARAV, IRA], counts: InquiryCounts = COUNTS): InquiryList => ({ items, total: items.length, page: 1, hasMore: false, counts });

export const detail = (extra: Partial<Inquiry> = {}): Inquiry => ({
  ...AARAV,
  email: "rohit@mail.test",
  children: [{ id: "k1", name: "Aarav Sharma", dob: "2021-05-04", gender: "male", classId: "c1", className: "Class 1", previousSchool: "Little Stars", admittedStudentId: null }],
  family: null,
  notes: "Wants a bus",
  createdBy: "Asha Verma",
  followUps: [{ id: "f1", at: "2026-12-06T11:00:00.000Z", by: "Asha Verma", note: "Rang them, will visit", status: "follow_up", statusLabel: "Follow-up" }],
  ...extra,
});

/** A teacher who came looking for work and left a resume. */
export const KAVITA: PersonInquiry = {
  id: "p1",
  kind: "teacher",
  name: "Kavita Rao",
  mobile: "9876500011",
  email: null,
  wants: "Mathematics",
  notes: "Can join in April",
  resume: { name: "kavita cv.pdf", size: 20480, uploadedAt: "2026-12-08T10:00:00.000Z" },
  createdBy: "Priya (Receptionist)",
  createdAt: "2026-12-08T10:00:00.000Z",
};

export const people = (items: PersonInquiry[] = [KAVITA], counts: InquiryKindCounts = KINDS): PersonInquiryList => ({ items, total: items.length, page: 1, hasMore: false, counts });
