import { Types } from "mongoose";
import { Inquiry } from "../models/Inquiry";

/** How an inquiry was kept before it could name several children (until 2026-12-29). */
interface OldInquiry {
  _id: Types.ObjectId;
  childName?: string;
  childDob?: string | null;
  childGender?: "male" | "female" | "other" | null;
  classId?: Types.ObjectId | null;
  className?: string | null;
  previousSchool?: string | null;
  admittedStudentId?: Types.ObjectId | null;
  followUps?: { at: Date; status: string }[];
  updatedAt?: Date;
}

/**
 * An inquiry names its children in a list since 2026-12-29 (the owner: one family, more than one child). One kept before then has its one child
 * moved into the list when the server starts (the collection itself is read: the tenant check is for one school's requests): the same name, birthday, class, school and admission; when the child was admitted is the day
 * the talks say so. Every school's; safe to run again (one that has its list is not read). Answers how many it changed.
 */
export async function inquiriesWithChildren(): Promise<number> {
  const old = (await Inquiry.collection.find({ children: { $exists: false } }).toArray()) as unknown as OldInquiry[];
  if (old.length === 0) return 0;
  const writes = old.map((i) => {
    const admitted = i.admittedStudentId ?? null;
    const admittedAt = admitted ? ([...(i.followUps ?? [])].reverse().find((f) => f.status === "admitted")?.at ?? i.updatedAt ?? new Date()) : null;
    const child = {
      _id: new Types.ObjectId(),
      name: i.childName?.trim() || "Child",
      dob: i.childDob ?? null,
      gender: i.childGender ?? null,
      classId: i.classId ?? null,
      className: i.className ?? null,
      previousSchool: i.previousSchool ?? null,
      admittedStudentId: admitted,
      admittedAt,
    };
    return {
      updateOne: {
        filter: { _id: i._id, children: { $exists: false } },
        update: { $set: { children: [child] }, $unset: { childName: "", childDob: "", childGender: "", classId: "", className: "", previousSchool: "", admittedStudentId: "" } },
      },
    };
  });
  const res = await Inquiry.collection.bulkWrite(writes, { ordered: false });
  return res.modifiedCount;
}
