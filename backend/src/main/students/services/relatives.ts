import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Guardian } from "../models/Guardian";
import { Student, type IStudent } from "../models/Student";
import { fullName, relationBetween, wordFor } from "./shared";

/** What was answered for one student coming back: how they are related to the others on the number, or a number of their own. */
export interface RelationAnswer {
  studentId: string;
  familyRelation?: string | null;
  mobile?: string | null;
  /** The person was told who else is on the number. */
  seen?: boolean;
}

type Person = Pick<IStudent, "_id" | "firstName" | "lastName" | "gender" | "familyRelation" | "createdAt" | "guardians" | "status">;

/**
 * Making students active again (the owner, 2026-12-20): one who shares a parent with a student nobody ever said they are related to must
 * say the relation, or take another number (each family needs its own for the parent app); where the relation is known, who else is on the
 * number is said before they come back. Everything is checked here, before anyone is
 * changed; the answer is what to write once the students are active.
 */
export async function planRelations(school: Types.ObjectId, students: Person[], answers: RelationAnswer[]) {
  const guardianIds = students.flatMap((s) => s.guardians.map((g) => g.guardianId));
  const sharing: Person[] = await Student.find({ tenantId: school, "guardians.guardianId": { $in: guardianIds } })
    .select("firstName lastName gender familyRelation createdAt guardians status")
    .sort({ nameKey: 1, _id: 1 })
    .lean();
  const order = new Map(students.map((s, i) => [s._id.toString(), i]));
  const answerOf = new Map(answers.map((a) => [a.studentId, a]));
  const needs: { path: string; message: string; studentId: string; name: string; parent: string; others: string[]; known?: boolean }[] = [];
  const writes: (() => Promise<unknown>)[] = [];
  const taken = new Set<string>();

  for (const [index, student] of students.entries()) {
    const id = student._id.toString();
    const own = new Set(student.guardians.map((g) => g.guardianId.toString()));
    // Those on the same number who are (or are about to be) active, with no relation said. Of two coming back together one answer is enough.
    const onNumber = sharing.filter((o) => {
      const at = order.get(o._id.toString());
      if (o._id.equals(student._id) || (at === undefined ? o.status !== "active" : at >= index)) return false;
      return o.guardians.some((g) => own.has(g.guardianId.toString()));
    });
    const others = onNumber.filter((o) => relationBetween(student, o) === null);
    const answer = answerOf.get(id);
    if (others.length === 0) {
      // Only those who are already there are news: two coming back together were chosen together.
      const there = onNumber.filter((o) => !order.has(o._id.toString()));
      if (there.length === 0 || answer?.seen) continue;
      const names = there.map((o) => `${fullName(o)} (${relationBetween(student, o)})`);
      const link = [...student.guardians].sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary)).find((g) => there.some((o) => o.guardians.some((x) => x.guardianId.equals(g.guardianId))));
      // This child's own father or mother, when it keeps one apart from the number's parent.
      const parent = (link && (link.name || (await Guardian.findOne({ tenantId: school, _id: link.guardianId }).select("name").lean())?.name)) || "Their parent";
      needs.push({ path: id, message: `${parent}'s number is also on ${names.join(", ")}`, studentId: id, name: fullName(student), parent, others: names, known: true });
      continue;
    }
    if (answer?.familyRelation) {
      const said = answer.familyRelation;
      // It is kept on whichever of the two was added later; on the other one's record the words are turned round.
      const later = others.filter((o) => o.createdAt > student.createdAt);
      if (later.length < others.length) writes.push(() => Student.updateOne({ _id: student._id, tenantId: school }, { $set: { familyRelation: said } }));
      for (const o of later) writes.push(() => Student.updateOne({ _id: o._id, tenantId: school }, { $set: { familyRelation: wordFor(said, o.gender) } }));
      continue;
    }

    const shared = new Set(others.flatMap((o) => o.guardians.map((g) => g.guardianId.toString())).filter((g) => own.has(g)));
    const links = [...student.guardians].filter((g) => shared.has(g.guardianId.toString())).sort((a, b) => Number(b.isPrimary) - Number(a.isPrimary));
    const parents = await Guardian.find({ tenantId: school, _id: { $in: links.map((l) => l.guardianId) } }).lean();
    const parentOf = (guardianId: Types.ObjectId) => parents.find((p) => p._id.equals(guardianId));

    const mobile = answer?.mobile;
    if (!mobile) {
      const names = others.map(fullName);
      const parent = links.map((l) => l.name || parentOf(l.guardianId)?.name).find(Boolean) ?? "Their parent";
      const message = `${parent}'s number is also on ${names.join(", ")}. If ${fullName(student)} is not related, enter another number for the parent login`;
      needs.push({ path: id, message, studentId: id, name: fullName(student), parent, others: names });
      continue;
    }

    const path = `relations.${id}.mobile`;
    if (taken.has(mobile) || (await Guardian.exists({ tenantId: school, mobile }))) {
      const message = "This number is already another parent's. Try another number";
      throw ApiError.conflict(`${message}.`, "GUARDIAN_MOBILE_TAKEN", [{ path, message }]);
    }
    taken.add(mobile);
    // A record of their own for each parent they shared: the first gets the new number, the others have theirs typed later.
    links.forEach((link, i) => {
      const parent = parentOf(link.guardianId);
      if (!parent) return;
      writes.push(async () => {
        // The new record holds what this child had as its own (a name kept apart), else the shared parent's.
        const made = await Guardian.create({
          tenantId: school,
          name: link.name || parent.name,
          mobile: i === 0 ? mobile : null,
          alternateMobile: link.alternateMobile ?? parent.alternateMobile ?? null,
          email: link.email ?? parent.email,
          occupation: link.occupation ?? parent.occupation,
        });
        await Student.updateOne({ _id: student._id, tenantId: school, "guardians.guardianId": link.guardianId }, { $set: { "guardians.$.guardianId": made._id } });
      });
    });
  }

  if (needs.length > 0) throw ApiError.conflict(`${needs[0].message}.`, "RELATION_NEEDED", needs);
  return async () => {
    for (const write of writes) await write();
  };
}
