import { sectionedName } from "../../academics/sectionName";
import { WhatsAppMessages } from "../../whatsapp/services/whatsappMessages";
import type { StudentDetailDto } from "./shared";

/** Tells the family on WhatsApp that their child is admitted, with the admission number and the class (docs/whatsapp.md). Returns at once and never fails. */
export function tellAdmitted(tenantId: string, student: StudentDetailDto): void {
  const place = student.enrolments.find((e) => e.current);
  if (!place?.academicYear) return;
  WhatsAppMessages.admissionConfirmed(tenantId, {
    studentId: student.id,
    admissionNumber: student.admissionNumber,
    className: sectionedName(place.className, place.sectionName, place.sectionCount),
    rollNumber: place.rollNumber,
    admissionDate: student.admissionDate,
    session: place.academicYear.name,
  });
}
