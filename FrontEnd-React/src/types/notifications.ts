/** What a notification is about (docs/notifications.md); the server's NOTIFICATION_KINDS. */
export type NotificationKind =
  | "leave.applied"
  | "leave.cancelled"
  | "leave.decided"
  | "leave.waiting"
  | "attendance.saved"
  | "attendance.qr"
  | "diary.saved"
  | "diary.reminder"
  | "syllabus.behind"
  | "test.added"
  | "test.removed"
  | "test.changed"
  | "test.clash"
  | "test.holiday"
  | "marks.saved"
  | "exam.scheduled"
  | "exam.changed"
  | "exam.removed"
  | "exam.timetable"
  | "exam.paper_changed"
  | "exam.paper_removed"
  | "exam.marks"
  | "exam.duty"
  | "teacher.attendance"
  | "calendar.added"
  | "calendar.changed"
  | "calendar.removed"
  | "class.assigned"
  | "subject.assigned"
  | "timetable.special_day"
  | "timetable.substitute"
  | "staff_leave.applied"
  | "staff_leave.decided"
  | "staff_leave.cancelled"
  | "staff_leave.waiting"
  | "class.teacher_away"
  | "fees.due"
  | "fees.pending"
  | "letter.sent"
  | "person.came"
  | "person.left"
  | "person.undid"
  | "school.activity"
  | "class.student"
  | "timetable.published"
  | "transport.speeding"
  | "transport.trip_paused"
  | "transport.trip_resumed"
  | "transport.handover"
  | "student.feedback"
  | "student.parent_document"
  | "student.document"
  | "pickup.released";

/** One line of the signed-in person's bell. `link` is the page it opens; `childId` the child it is about (for a parent). */
export interface NotificationItem {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  link: string | null;
  childId: string | null;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  unread: number;
  hasMore: boolean;
}
