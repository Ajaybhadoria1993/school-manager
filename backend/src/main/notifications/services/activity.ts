import type { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import { Enrolment } from "../../students/models/Enrolment";
import { Student } from "../../students/models/Student";
import { fullName } from "../../students/services/shared";
import { User } from "../../users/models/User";
import { Audience } from "./audience";
import { NotificationService, type Message } from "./notification.service";

/**
 * "School ke logon ne kya activity ki" (docs/notifications.md > Activity): after a save that nothing else announces, the people who run the
 * school get one line saying who did what. A new kind of save that should be heard of is one more row of RULES; what already has its own
 * message in events.ts (attendance, diary, tests, marks, leave, calendar, class and subject teachers) is not listed here.
 */

type Data = Record<string, unknown>;

interface Seen {
  body: Data;
  data: Data;
  /** The first id in the address. */
  id: string | null;
  /** What the answer told the person who saved ("3 students moved to Class 6"). */
  said: string | null;
}

interface Rule {
  method: string;
  path: RegExp;
  /** What was done: "<who> admitted a student". */
  did: string;
  link: (seen: Seen) => string;
  /** The line under it: a name, a count, an amount. */
  detail?: (seen: Seen) => string | null;
  /** The address names a student: their name goes in the line under it. */
  studentInPath?: boolean;
  /** The class teacher of this student's class is told they have a new student. */
  newInClass?: (seen: Seen) => string | null;
  /** Nothing is said when this answers false (a dry run, nothing done). */
  when?: (seen: Seen) => boolean;
  /** Only named for History: a small step nobody needs to hear of, or one that events.ts tells in better words. */
  quiet?: boolean;
}

const ID = "([a-f\\d]{24})";
const at = (method: string, path: string, did: string, link: string | ((seen: Seen) => string), more: Partial<Rule> = {}): Rule => ({
  method,
  path: new RegExp(`^${path.replace(/:id/g, ID)}$`, "i"),
  did,
  link: typeof link === "string" ? () => link : link,
  ...more,
});

const text = (value: unknown) => (typeof value === "string" && value.trim() !== "" ? value : null);
const count = (value: unknown, one: string, many: string) => (typeof value === "number" && value > 0 ? `${value} ${value === 1 ? one : many}` : null);
const nameIn = ({ data, body }: Seen) => text(data.name) ?? text(body.name) ?? text([body.firstName, body.lastName].filter(Boolean).join(" "));
const rupees = ({ body }: Seen) => (typeof body.amount === "number" ? `₹${body.amount.toLocaleString("en-IN")}` : null);

const uploadedIn = ({ data }: Seen) => text(data.uploaded);
const ownPage = ({ data }: Seen) => {
  const person = data.person as { kind: string; id: string } | undefined;
  if (!person) return "/staff";
  return person.kind === "teacher" ? `/teachers/${person.id}` : `/staff?documents=${person.id}`;
};
const studentPage = ({ id, data }: Seen) => `/school/students/${id ?? data.id}`;
const feesPage = ({ id }: Seen) => `/fees/students/${id}`;
const said = { detail: ({ said: words }: Seen) => words };

const RULES: Rule[] = [
  // Students
  at("POST", "/students", "admitted a student", studentPage, { detail: nameIn, newInClass: ({ data }) => text(data.id) }),
  at("POST", "/students/import", "admitted students from a file", "/school/students", { when: ({ body, data }) => !body.dryRun && Number(data.ok) > 0, detail: ({ data }) => count(data.ok, "student", "students") }),
  at("PATCH", "/students/:id", "changed a student's details", studentPage, { detail: nameIn }),
  at("PATCH", "/students/guardians/:id", "changed a parent's details", "/school/students", { detail: nameIn }),
  at("PATCH", "/students/:id/primary-guardian", "changed a student's primary contact", "/school/students", { detail: nameIn }),
  at("PATCH", "/students/:id/enrolment", "moved a student to another class", studentPage, { studentInPath: true, newInClass: ({ id }) => id }),
  at("POST", "/students/:id/transfer-out", "transferred a student out", studentPage, { studentInPath: true }),
  at("POST", "/students/deactivate", "made students inactive", "/school/students/inactive", { detail: ({ data }) => count(data.deactivated, "student", "students") }),
  at("POST", "/students/reactivate", "made students active again", "/school/students", { detail: ({ data }) => count(data.reactivated, "student", "students") }),
  at("PUT", "/students/:id/files/[\\w-]+", "uploaded a student's document", studentPage, { studentInPath: true }),
  at("DELETE", "/students/:id/files/[\\w-]+", "removed a student's document", studentPage, { studentInPath: true }),
  at("POST", "/students/roll-numbers", "gave out roll numbers", "/school/students", said),
  // Promotion: the list, and what is done once the new year runs
  at("POST", "/students/promotions", "made a promotion list", "/school/promotion", { quiet: true }),
  at("PATCH", "/students/promotions/:id", "changed a promotion list", "/school/promotion", { quiet: true, detail: ({ body }) => count((body.entries as unknown[] | undefined)?.length, "student", "students") }),
  at("POST", "/students/promotions/:id/results", "checked the results for a promotion list", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/:id/sections", "arranged a class into sections on a promotion list", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/:id/submit", "sent a promotion list for approval", "/school/promotion", { quiet: true }),
  at("POST", "/students/promotions/:id/take-back", "took a promotion list back before it was approved", "/school/promotion"),
  at("POST", "/students/promotions/:id/approve", "approved a promotion list", "/school/promotion", { quiet: true }),
  at("POST", "/students/promotions/:id/reopen", "opened an approved promotion list for editing", "/school/promotion"),
  at("POST", "/students/promotions/:id/reject", "sent back a promotion list", "/school/promotion", { quiet: true, detail: ({ body }) => text(body.note) }),
  at("POST", "/students/promotions/:id/cancel", "cancelled a promotion list", "/school/promotion"),
  at("POST", "/students/promotions/:id/restore", "reopened a cancelled promotion list", "/school/promotion"),
  at("POST", "/students/promotions/pending/results", "checked last year's results for students not promoted yet", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/pending/promote", "promoted a class", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/:id/pending/:id", "entered a student's result", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/:id/pending/:id/undo", "undid Stay for a student", "/school/promotion", { quiet: true, ...said }),
  at("POST", "/students/promotions/moved/undo", "brought promoted students back to their old class", "/school/promotion", said),
  // Teachers and staff
  at("POST", "/staff/teachers", "added a teacher", "/teachers", { detail: nameIn }),
  at("PATCH", "/staff/teachers/:id", "changed a teacher's details", ({ id }) => `/teachers/${id}`, { detail: nameIn }),
  at("POST", "/staff/teachers/import", "added teachers from a file", "/teachers", { when: ({ body }) => !body.dryRun }),
  at("POST", "/staff/teachers/:id/login(/reset)?", "gave or reset a teacher's login", ({ id }) => `/teachers/${id}`),
  at("PUT", "/staff/teachers/:id/documents/\\w+", "uploaded a teacher's document", ({ id }) => `/teachers/${id}`, { detail: uploadedIn }),
  at("DELETE", "/staff/teachers/:id/documents/\\w+", "removed a teacher's document", ({ id }) => `/teachers/${id}`),
  at("PUT", "/staff/members/:id/documents/\\w+", "uploaded a staff member's document", ({ id }) => `/staff?documents=${id}`, { detail: uploadedIn }),
  at("DELETE", "/staff/members/:id/documents/\\w+", "removed a staff member's document", ({ id }) => `/staff?documents=${id}`),
  // A teacher's or a staff member's own, from their login.
  at("PUT", "/profile/documents/\\w+", "uploaded their document", ownPage, { detail: uploadedIn }),
  at("POST", "/staff/members", "added a staff member", "/staff", { detail: nameIn }),
  at("PATCH", "/staff/members/:id", "changed a staff member's details", "/staff", { detail: nameIn }),
  at("DELETE", "/staff/members/:id", "removed a staff member", "/staff"),
  at("POST", "/staff/members/:id/login(/reset)?", "gave or reset a staff member's login", "/staff"),
  // Fees
  at("POST", "/fees/students/:id/payments", "took a fee payment", feesPage, { studentInPath: true, detail: rupees }),
  at("POST", "/fees/students/:id/payments/[a-f\\d]{24}/cancel", "cancelled a fee receipt", feesPage, { studentInPath: true }),
  at("POST", "/fees/students/:id/payments/[a-f\\d]{24}/clear", "marked a cheque or demand draft cleared", feesPage, { studentInPath: true }),
  at("POST", "/fees/students/:id/payments/[a-f\\d]{24}/bounce", "marked a cheque or demand draft bounced", feesPage, { studentInPath: true }),
  at("PUT", "/fees/students/:id/fines/[a-f\\d]{24}/waive", "let a late fine go", feesPage, { studentInPath: true }),
  at("POST", "/fees/students/:id/refunds", "gave a fee refund", feesPage, { studentInPath: true, detail: rupees }),
  at("POST", "/fees/students/:id/refunds/[a-f\\d]{24}/cancel", "cancelled a fee refund", feesPage, { studentInPath: true }),
  at("POST", "/fees/students/:id/settle", "settled a student's fee account", feesPage, { studentInPath: true }),
  at("(PUT|DELETE)", "/fees/students/:id/(discount|optional|lines|bus)", "changed a student's fees", feesPage, { studentInPath: true }),
  at("PUT", "/fees/students/:id/plan", "changed how a student pays the yearly fee", feesPage, { studentInPath: true }),
  at("POST", "/fees/confirm", "confirmed students' special fees for the session", "/fees/confirm", { when: ({ data }) => typeof data.done === "number" && data.done > 0, ...said }),
  at("PUT", "/fees/confirm/people", "chose who can confirm students' special fees", "/fees/confirm"),
  at("(POST|PUT|DELETE)", "/fees/(structure|reminder|sections)(/.*)?", "changed the fee structure", "/fees/structure"),
  at("POST", "/fees/collection/import", "entered fee payments from a file", "/fees/students"),
  // Salary given without a slip
  at("POST", "/payroll/payments", "paid salary", "/accounts/payroll", { detail: ({ data }) => [count(data.paid, "person", "people"), typeof data.amount === "number" ? `₹${data.amount.toLocaleString("en-IN")}` : null].filter(Boolean).join(" · ") || null }),
  at("POST", "/payroll/payments(/batch)?/:id/undo", "undid a salary payment", "/accounts/payroll"),
  // The rest of the school
  at("PUT", "/timetable/grid", "saved a class timetable", "/school/timetable"),
  at("PUT", "/timetable/lesson-teacher", "changed a period's teacher", "/school/timetable"),
  at("POST", "/timetable/grid/publish", "published a class timetable", "/school/timetable"),
  at("PATCH", "/academics/academic-years/:id", "changed the name or last day of an academic year", "/school/academic-years", said),
  at("(POST|DELETE)", "/academics/(classes/:id/next-sections|next-sections/:id)", "changed a class's sections for the next year", "/school/promotion", { quiet: true, ...said }),
  at("(POST|PATCH|DELETE)", "/academics/(departments|classes|sections)(/.*)?", "changed the classes and sections", "/school-class"),
  at("(POST|PATCH)", "/subjects(/quick-add|/:id)?", "changed the subjects", "/school/timetable/subjects"),
  at("(POST|PATCH|DELETE)", "/transport/(vehicles|drivers|routes)(/.*)?", "changed transport", "/transport/vehicles"),
  at("POST", "/documents/students/:id/certificates", "issued a certificate", "/documents", { studentInPath: true }),
  at("POST", "/student-pickup/students/:id/release", "released a student for pick up", "/student-pickup", { studentInPath: true }),
  at("(PUT|POST|DELETE)", "/permissions(/.*)?", "changed the permissions", "/permissions"),
];

/** The rule that names this save, and the first record id in its address. */
function ruleOf(method: string, path: string): { rule: Rule; id: string | null } | null {
  let found: RegExpExecArray | null = null;
  const rule = RULES.find((r) => new RegExp(`^${r.method}$`).test(method) && (found = r.path.exec(path)) !== null);
  if (!rule) return null;
  const id = (found as RegExpExecArray | null)?.slice(1).find((part) => /^[a-f\d]{24}$/i.test(part ?? "")) ?? null;
  return { rule, id };
}

/**
 * A save in the bell's words, for the History panel (docs/history.md): what was done ("admitted a student"), the line under it, the page it
 * belongs to, and the student its address names. Null when no rule names it.
 */
export function describeSave(method: string, path: string, body: Data, data: Data, words: string | null = null): { did: string; detail: string | null; link: string; studentId: string | null } | null {
  const named = ruleOf(method, path);
  if (!named) return null;
  const seen: Seen = { body, data, id: named.id, said: words };
  return { did: named.rule.did, detail: named.rule.detail?.(seen) ?? null, link: named.rule.link(seen), studentId: named.rule.studentInPath ? named.id : null };
}

const roleWord = (role: string) => role.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());

async function messagesFor(tenantId: string, userId: string, rule: Rule, seen: Seen): Promise<Message[]> {
  const school = new Types.ObjectId(tenantId);
  const newId = rule.newInClass?.(seen) ?? null;
  const studentId = rule.studentInPath ? seen.id : newId;
  const [actor, student] = await Promise.all([
    User.findById(userId).select("name role roleLabel").lean(),
    studentId && Types.ObjectId.isValid(studentId) ? Student.findOne({ tenantId: school, _id: new Types.ObjectId(studentId) }).select("firstName lastName").lean() : null,
  ]);
  const detail = rule.detail?.(seen) ?? null;
  const studentName = student ? fullName(student) : null;
  const messages: Message[] = [];

  if (newId && student) {
    const place = await Enrolment.findOne({ tenantId: school, studentId: student._id, status: "active" }).select("classId sectionId").lean();
    if (place) {
      const unit = { classId: place.classId.toString(), sectionId: place.sectionId ? place.sectionId.toString() : null };
      messages.push({
        kind: "class.student",
        title: `New student in your class: ${studentName}`,
        link: `/class-work/${unit.classId}${unit.sectionId ? `?section=${unit.sectionId}` : ""}`,
        to: await Audience.classTeachersOf(tenantId, unit),
      });
    }
  }
  messages.push({
    kind: "school.activity",
    title: `${actor?.name ?? "Someone"} ${rule.did}`,
    body: [rule.studentInPath ? studentName : null, detail].filter(Boolean).join(" · ") || (actor ? (actor.roleLabel ?? roleWord(actor.role)) : null),
    link: rule.link(seen),
    to: "admins",
  });
  return messages;
}

/** Mounted once in front of every route (app.ts), beside the live screens' signal. A refused save, a parent's and the platform's say nothing. */
export function tellActivity(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  // Read now: the routers further in rewrite req.path.
  const path = req.path.replace(/\/+$/, "");
  const named = ruleOf(req.method, path);
  if (!named || named.rule.quiet) return next();
  const { rule, id } = named;

  const json = res.json.bind(res);
  let sent: Data = {};
  let words: string | null = null;
  res.json = (answer: unknown) => {
    const told = answer as { data?: Data; message?: unknown } | undefined;
    sent = (told?.data ?? {}) as Data;
    words = text(told?.message);
    return json(answer);
  };
  // Before "finish": what the request started is counted by NotificationService.idle() as soon as the answer is on its way.
  const end = res.end.bind(res);
  res.end = ((...args: Parameters<typeof end>) => {
    const user = req.user;
    if (res.statusCode < 300 && user?.tenantId && user.role !== "parent") {
      const seen: Seen = { body: (req.body ?? {}) as Data, data: sent, id, said: words };
      const { tenantId, userId } = user;
      if (rule.when?.(seen) !== false) NotificationService.later(tenantId, userId, () => messagesFor(tenantId, userId, rule, seen));
    }
    return end(...args);
  }) as typeof res.end;
  next();
}
