import { Types, type FilterQuery } from "mongoose";
import { AcademicYearService } from "../../academics/services/academicYear.service";
import { Enrolment } from "../../students/models/Enrolment";
import { Guardian } from "../../students/models/Guardian";
import { Student, type IStudent } from "../../students/models/Student";
import { escapeRegex, fullName, parentNameOf, placesOf, placeTitle } from "../../students/services/shared";
import { User } from "../../users/models/User";
import type { ChatStudentsQuery } from "../schemas/chat.schemas";
import { chatSchoolOf, standingOf, type ChatCaller } from "./chatRule";

/** A child in the Students list of Chat. The message goes to the parent who uses the app: the child's primary contact. */
export interface ChatStudentDto {
  id: string;
  name: string;
  /** "Class 5A"; null for a child with no class this year. */
  classLabel: string | null;
  parentName: string | null;
  relation: string | null;
  /** The parent's login; null when they cannot be written to yet. */
  userId: string | null;
  canChat: boolean;
  note: string | null;
}

export interface ChatStudentsPage {
  /** False for someone who writes to no parent (a subject teacher, a librarian): the screens show no Students list. */
  allowed: boolean;
  items: ChatStudentDto[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

/**
 * The children whose parents I may write to, by name, in the medium that is open: the whole school's for the admin, the principal, the
 * reception and the accounts; a class teacher's own classes. A child whose parent is not on chat yet (no app, or one from before chat) is
 * there too, and says so.
 */
export async function chatStudents(me: ChatCaller, query: ChatStudentsQuery): Promise<ChatStudentsPage> {
  const side = new Types.ObjectId(me.tenantId);
  const [mine, yearId] = await Promise.all([chatSchoolOf(me.tenantId).then((school) => standingOf(me, school)), AcademicYearService.activeYearId(side)]);
  const everyone = mine.all || mine.desk.has(me.tenantId);
  const classes = mine.classes.filter((u) => u.side === me.tenantId).map(({ classId, sectionId }) => ({ classId, sectionId }));
  const answer = { allowed: everyone || classes.length > 0, items: [], page: query.page, limit: query.limit, total: 0, totalPages: 1 };
  if (!answer.allowed) return answer;

  const filter: FilterQuery<IStudent> = { tenantId: side, status: "active" };
  if (!everyone) {
    const seats = await Enrolment.find({ tenantId: side, academicYearId: yearId, status: "active", $or: classes }).select("studentId").lean();
    filter._id = { $in: seats.map((s) => s.studentId) };
  }
  if (query.q) {
    const words = escapeRegex(query.q.toLowerCase().replace(/\s+/g, " "));
    const parentName = { $regex: words, $options: "i" };
    const parents = await Guardian.find({ tenantId: side, name: parentName }).select("_id").lean();
    filter.$or = [
      { nameKey: { $regex: words } },
      // The parent's name as this child has it, or the one on the parent's own record.
      { guardians: { $elemMatch: { isPrimary: true, $or: [{ name: parentName }, { guardianId: { $in: parents.map((g) => g._id) } }] } } },
    ];
  }

  const [total, students] = await Promise.all([
    Student.countDocuments(filter),
    Student.find(filter)
      .sort({ nameKey: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .select("firstName lastName guardians")
      .lean(),
  ]);
  const links = new Map(students.map((s) => [s._id.toString(), s.guardians.find((g) => g.isPrimary)]));
  const [places, guardians] = await Promise.all([
    placesOf(side, yearId, students.map((s) => s._id)),
    Guardian.find({ tenantId: side, _id: { $in: [...links.values()].flatMap((l) => l?.guardianId ?? []) } }).select("name userId").lean(),
  ]);
  const open = new Set((await User.find({ _id: { $in: guardians.flatMap((g) => g.userId ?? []) }, tenantId: side, role: "parent", isActive: true, chatAt: { $ne: null } }).select("_id").lean()).map((u) => u._id.toString()));
  const byId = new Map(guardians.map((g) => [g._id.toString(), g]));

  const items = students.map((s): ChatStudentDto => {
    const link = links.get(s._id.toString());
    const parent = link && byId.get(link.guardianId.toString());
    const place = places.get(s._id.toString());
    const login = parent?.userId?.toString() ?? null;
    const canChat = !!login && open.has(login);
    return {
      id: s._id.toString(),
      name: fullName(s),
      classLabel: place ? placeTitle(place.className, place.sectionName, place.sectionCount) : null,
      parentName: parent ? parentNameOf(link, parent) : null,
      relation: parent ? link.relation : null,
      userId: canChat ? login : null,
      canChat,
      note: canChat ? null : parent ? "Not on chat yet" : "No parent saved",
    };
  });
  return { ...answer, items, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) };
}
