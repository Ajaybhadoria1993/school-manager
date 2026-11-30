import ExcelJS from "exceljs";
import { Types } from "mongoose";
import { env } from "../../../config/env";
import { ApiError } from "../../../utils/ApiError";
import { generatePassword } from "../../../utils/authUtils";
import { SchoolClass } from "../../academics/models/SchoolClass";
import { Section } from "../../academics/models/Section";
import { suggestUsernames, usernameBase } from "../../staff/services/usernames.service";
import { MAX_LOGIN_BATCH } from "../constants";
import { Enrolment } from "../models/Enrolment";
import { Guardian } from "../models/Guardian";
import { Student } from "../models/Student";
import type { ParentLoginsInput, ParentLoginSheetInput } from "../schemas/students.schemas";
import { AdmissionService } from "./admission.service";
import { ParentLoginService } from "./parentLogin.service";
import { fullName } from "./shared";

/** One login just made, as the school is given it: this is the only time the password is known. */
export interface MadeParentLogin {
  guardianId: string;
  parent: string;
  mobile: string | null;
  username: string;
  password: string;
  /** The parent's children here, "Asha Verma (Class 5 - A)". */
  students: string;
}

export interface ParentLoginsResult {
  logins: MadeParentLogin[];
  /** Of the students asked about: those whose parent has a login already. */
  alreadyHad: number;
  /** Parents who still have none (asked for everyone: send again for the next ones). */
  remaining: number;
  /** Logins that could not be made, with the reason. */
  failed: { parent: string; reason: string }[];
}

/** How many logins are made side by side: making one is slow on purpose (the password's hash). */
const AT_ONCE = 4;
const TRIES = 3;

/** `rajesh.verma_41` from the parent's name; a name with no English letters (typed in Hindi) gives `parent_41`. */
async function freeUsername(name: string): Promise<string> {
  const base = usernameBase(name).replace(/\.teacher$/, ".parent") || "parent";
  const [free] = await suggestUsernames(base, 1);
  if (!free) throw ApiError.conflict("No free username could be made from this name. Make this login on the student's page.", "USERNAME_NOT_FOUND");
  return free;
}

/**
 * Parent logins for many students at once (2026-11-30, the owner's rule): each student's primary parent who has none gets a username made
 * from their name and a random password. One login is the parent's for all their children (ParentLoginService), so brothers and sisters
 * share it. Passwords are answered once, for the school's sheet; only their hashes are kept.
 */
export class ParentLoginBulkService {
  static async make(tenantId: string, input: ParentLoginsInput): Promise<ParentLoginsResult> {
    const school = new Types.ObjectId(tenantId);
    // Only students who study here now: a parent whose children have all left cannot sign in.
    const asked = input.studentIds ? { _id: { $in: input.studentIds.map((id) => new Types.ObjectId(id)) } } : {};
    const students = await Student.find({ tenantId: school, status: "active", ...asked }).select("guardians").sort({ _id: 1 }).lean();
    const primaries = [...new Set(students.flatMap((s) => (s.guardians.find((g) => g.isPrimary) ?? s.guardians[0])?.guardianId.toString() ?? []))];
    const guardians = await Guardian.find({ tenantId: school, _id: { $in: primaries.map((id) => new Types.ObjectId(id)) } })
      .select("name mobile userId")
      .sort({ _id: 1 })
      .lean();
    const without = guardians.filter((g) => !g.userId);
    const batch = without.slice(0, MAX_LOGIN_BATCH);
    const children = await ParentLoginBulkService.childrenOf(school, batch.map((g) => g._id));

    const logins: MadeParentLogin[] = [];
    const failed: ParentLoginsResult["failed"] = [];
    for (let at = 0; at < batch.length; at += AT_ONCE) {
      await Promise.all(
        batch.slice(at, at + AT_ONCE).map(async (guardian) => {
          const password = generatePassword();
          for (let attempt = 1; ; attempt += 1) {
            try {
              const made = await ParentLoginService.create(tenantId, guardian._id.toString(), { username: await freeUsername(guardian.name), password });
              logins.push({ guardianId: made.guardianId, parent: guardian.name, mobile: guardian.mobile ?? null, username: made.login.username, password, students: children.get(guardian._id.toString()) ?? "" });
              return;
            } catch (err) {
              if (!(err instanceof ApiError)) throw err;
              // Someone else's screen gave this parent a login a moment ago.
              if (err.code === "GUARDIAN_HAS_LOGIN") return;
              // The same name was taken a moment ago: another number.
              if (err.code === "USERNAME_TAKEN" && attempt < TRIES) continue;
              failed.push({ parent: guardian.name, reason: err.message });
              return;
            }
          }
        })
      );
    }
    logins.sort((a, b) => a.students.localeCompare(b.students, undefined, { numeric: true }));
    return { logins, alreadyHad: guardians.length - without.length, remaining: without.length - batch.length, failed };
  }

  /** Each guardian's active children as words, with the class they are in this year. */
  private static async childrenOf(school: Types.ObjectId, guardianIds: Types.ObjectId[]): Promise<Map<string, string>> {
    const students = await Student.find({ tenantId: school, status: "active", "guardians.guardianId": { $in: guardianIds } })
      .select("firstName lastName guardians")
      .sort({ _id: 1 })
      .lean();
    const year = await AdmissionService.activeYear(school);
    const enrolments = await Enrolment.find({ tenantId: school, academicYearId: year._id, studentId: { $in: students.map((s) => s._id) } })
      .select("studentId classId sectionId")
      .lean();
    const [classes, sections] = await Promise.all([
      SchoolClass.find({ tenantId: school }).select("name").lean(),
      Section.find({ tenantId: school, academicYearId: year._id }).select("name classId").lean(),
    ]);
    const classNames = new Map(classes.map((c) => [c._id.toString(), c.name]));
    const sectionNames = new Map(sections.map((s) => [s._id.toString(), s.name]));
    const places = new Map(
      enrolments.map((e) => {
        const section = e.sectionId ? sectionNames.get(e.sectionId.toString()) : undefined;
        return [e.studentId.toString(), [classNames.get(e.classId.toString()), section].filter(Boolean).join(" - ")];
      })
    );
    const wanted = new Set(guardianIds.map(String));
    const words = new Map<string, string[]>();
    for (const s of students) {
      const place = places.get(s._id.toString());
      for (const g of s.guardians) {
        const id = g.guardianId.toString();
        if (wanted.has(id)) words.set(id, [...(words.get(id) ?? []), place ? `${fullName(s)} (${place})` : fullName(s)]);
      }
    }
    return new Map([...words].map(([id, list]) => [id, list.join(", ")]));
  }

  /** The logins as an Excel sheet to hand out. Everything is written as text, so no value is read as a formula or a number. */
  static async sheet(input: ParentLoginSheetInput): Promise<{ buffer: Buffer; fileName: string }> {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("Parent logins");
    sheet.columns = [
      { header: "Student(s)", key: "students", width: 48 },
      { header: "Parent", key: "parent", width: 24 },
      { header: "Mobile", key: "mobile", width: 14 },
      { header: "Username", key: "username", width: 26 },
      { header: "Password", key: "password", width: 18 },
      { header: "Sign in at", key: "link", width: 36 },
    ];
    const link = `${env.clientUrls[0]}/login`;
    sheet.addRows(input.logins.map((l) => ({ ...l, mobile: l.mobile ?? "", link })));
    sheet.getRow(1).font = { bold: true };
    sheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.eachRow((row) => row.eachCell((cell) => (cell.numFmt = "@")));
    return { buffer: Buffer.from(await workbook.xlsx.writeBuffer()), fileName: "parent-logins.xlsx" };
  }
}
