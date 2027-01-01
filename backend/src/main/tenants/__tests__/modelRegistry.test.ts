import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { isTenantScoped } from "../plugins/tenantScope";

/**
 * The models that are NOT one school's own records: the platform's people and schools, and the tokens
 * that belong to a person. Everything else must apply the tenantScope plugin.
 *
 * Adding a name here is a decision, and a reviewer should see it: say why in the value. A model that
 * holds a school's data (students, fees, staff, notices, ...) never belongs on this list.
 */
const PLATFORM_MODELS: Record<string, string> = {
  User: "the login account; tenantId is null for the platform's super admin, and an email is unique across schools",
  Tenant: "is the school itself",
  AuthToken: "invite and reset tokens, found by the token and tied to a user",
  RefreshToken: "a user's session, found by the token and tied to a user",
  ParentOtp: "the parent app's sign-in code, found by the mobile number, which may be a parent's in several schools",
  PricingPlan: "the platform's one price list, set by the super admin",
  SchoolLog: "the super admin's School health: failures of every school, and of none (the server, a job for all schools)",
};

/**
 * The school-owned models that do NOT belong to an academic year: a school's lasting layout and people, which stay the same when a
 * new session starts. Every other school-owned model (a student's enrolment, attendance, exam results, fees, a teacher's assignment
 * for a session, a section) is a record of ONE session and must carry `academicYearId`, or a new session would overwrite last year's.
 *
 * Adding a name here is a decision, and a reviewer should see it: say why in the value. A record that is about a session (anything
 * with "this year" in its description) never belongs on this list.
 */
const YEAR_FREE_MODELS: Record<string, string> = {
  AcademicYear: "is the session itself",
  RoleChangeRequest: "the main admin's post is not of one session",
  LoginDay: "who signed in and for how long goes by dates, and old days drop off by themselves",
  ChangeLog: "who changed what and when (the History panel) is a lasting trail of the school; it must outlive every session",
  SchoolSubscription: "how long the school is covered for the software; billing runs by calendar months, not school years",
  SubscriptionPayment: "a receipt of that billing; it goes by its own dates",
  ChatMessage: "a conversation between two people goes on from one session to the next",
  ChatBlock: "whom a person blocked in chat stays blocked until they take it back, whatever the session",
  ChatReport: "a report about a chat message goes by its own date, like the message it points at",
  Department: "a label of the school's layout; the same every year",
  SchoolClass: "Class 5 exists every year; only its sections and the students in them change",
  Student: "the person (name, birthday, admission number, guardians) is the same every year; their class in a year is an Enrolment",
  Guardian: "a parent or guardian is the same person every year, linked to their children (and later their login by mobile)",
  StudentStatusLog: "a lasting record of who made a student inactive or active again, when and why; it must outlive every year",
  StudentSettings: "how a school keeps its students' records (which details it needs, its export's columns) does not change with the session",
  BellSchedule: "the school's bell (periods, lunch, breaks) is the same every session; a class's timetable of a year points to it",
  BellScheduleVersion: "the school's bell as it was before a change, kept with the day of the change so the days before it read the timing they had; like the bell itself it does not belong to one session",
  TeacherTiming: "when a department's teachers come and leave is the school's way of working, like its bell: the same every session",
  ClassworkReminder: "whether and when the school reminds teachers about the class diary: its way of working, the same every session",
  LetterSettings: "the wording of the school's joining and experience letters is its way of writing, the same every session",
  PersonPhoto: "a person's face is theirs, the same every session, like their teacher or staff record",
  PersonDocument: "a teacher's or a staff member's joining papers are the person's, the same every session",
  TeacherResume: "a teacher's resume is about the person, who is the same every session",
  StaffSettings: "the school's own fields for its staff are its way of keeping people's records: they do not change with a session",
  TeacherSettings: "the school's own fields for its teachers (a PAN number, a blood group...) are its way of keeping people's records: they do not change with the session",
  Teacher: "the same person every year; what they teach in a year is an Allotment and the periods they take are in that year's timetable",
  StaffMember: "a person who works for the school without teaching (receptionist, management...) is the same person every year; their login and role last across sessions",
  RolePermission: "what each kind of person of the school may do (the Permissions page) is the school's own rule and lasts across sessions",
  CustomRole: "a role the school made on the Permissions page (Sports coach) is the school's own name and lasts across sessions",
  Inquiry: "an inquiry is about a future admission and goes on from one session to the next; the session asked for is only text on it",
  PersonInquiry: "a teacher, a staff member or anyone else who came to the desk is the same person in any session; the school calls them later",
  InquiryResume: "the resume such a person left goes with them, the same in any session",
  ChangeRequest: "a request to change a document, a photo or marks is about that record, which says its own year",
  RequestSetting: "who answers change requests is the school's choice for every session",
  Vendor: "someone the school buys from or pays for work is the same every session; what was paid to them is an Expense of a session",
  SalaryStructure: "what a person is paid every month is theirs and lasts across sessions; each month's slip is a Payslip of a session",
  Vehicle: "a vehicle of the school (its plate, its papers) is the same every year",
  CrewMember: "a driver or an attendant is the same person every year; the routes they run are the school's own list",
  PaidLeaveRule: "the school's paid leave rule; it stays from one session to the next until the school changes it",
  AttendanceQr: "the code printed at the school's gate; it works until the school makes a new one, whatever the session",
  VehiclePosition: "where a vehicle was last seen is a moment, one row per vehicle that is replaced by the next ping; it belongs to no session",
  TripHandover: "a driver's ride passed to another driver for one calendar day, dropped on its own after three months; it belongs to the date, not to a session",
  SpeedDay: "how fast a vehicle went on a calendar day, dropped on its own after three months; it belongs to the date, not to a session",
  TransportRoute: "a route with its stops is the school's own list and lasts across sessions",
  MarksheetTemplate: "a marksheet's format is how the school prints it, the same every session; the marks on it are a session's ExamMarks",
  MarksheetLetterhead: "the header and footer of the school's marksheets are the same every session until the school changes them",
  MarksheetLogo: "the second logo on the school's marksheets (its board's), the same every session until the school changes it",
  DocumentSettings: "how the school grades and what it passes is the school's own rule, the same every session",
  StudentFile: "a child's admission papers (birth certificate, TC...) are the child's, the same every session until the school changes them",
  ParentPhoto: "a parent's photo is the person's, the same every session, like the parent record itself",
  StudentPhoto: "a child's photo is the child's, not a session's: it is the same on every card until the school changes it",
  RouteRider: "a child keeps their bus and stop from one session to the next until the school changes it, like the route itself; a fee a session bills for it would carry the year",
  PersonRider: "a teacher or staff member keeps their bus from one session to the next until the school changes it, like the route itself",
  FeeLayout: "the names, order and kinds of the sections a school writes its fees in are its own way of working; the fees in them are a session's FeeStructure",
  FeeReminder: "when the school reminds parents of a due date is its way of working, the same every session; the dates themselves are in a session's FeeStructure",
  Subject: "the school's list of subjects (Mathematics, Art) lasts across years; which class studies it in a year is an Allotment",
  CalendarEvent: "a holiday or event is a date (or a few), and the date itself says which session it falls in; it is read by date",
  HiddenHoliday: "a standard holiday this school took off; the key carries the day, so it is read by date, whatever the session",
  SchoolLogo: "the school's logo is the same every year",
  PhoneUpload: "a Scan from phone code lives ten minutes; it is not a record of a session",
  Notification: "a line in one person's bell, kept 90 days whatever the session; the record it is about keeps its own year",
  DeviceToken: "the phone a person signed in on, so it can ring for their notifications; it belongs to the login, not to a session, and goes after 90 days unused",
};

const modulesDir = resolve(__dirname, "../..");

/** Every file src/main/<module>/models/*.ts, so a model that nothing has imported yet is still checked. */
function modelFiles(): string[] {
  return readdirSync(modulesDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((dir) => {
      const modelsDir = join(modulesDir, dir.name, "models");
      try {
        return readdirSync(modelsDir)
          .filter((file) => file.endsWith(".ts"))
          .map((file) => join(modelsDir, file));
      } catch {
        return []; // this module has no models
      }
    });
}

async function loadAllModels(): Promise<string[]> {
  await Promise.all(modelFiles().map((file) => import(pathToFileURL(file).href)));
  return mongoose.modelNames();
}

describe("every model says whose data it holds", () => {
  it("finds the models it is meant to check", async () => {
    const names = await loadAllModels();
    expect(names).toEqual(expect.arrayContaining([...Object.keys(PLATFORM_MODELS), "Department", "SchoolClass", "Section"]));
  });

  it("applies tenantScope to every model that is not on the platform list", async () => {
    const problems: string[] = [];
    for (const name of await loadAllModels()) {
      if (name in PLATFORM_MODELS) continue;
      const schema = mongoose.model(name).schema;
      if (!isTenantScoped(schema) || !schema.path("tenantId")?.isRequired) {
        problems.push(
          `${name}: add schema.plugin(tenantScope) (src/main/tenants/plugins/tenantScope.ts). ` +
            `Only if it is not one school's data, list it in PLATFORM_MODELS with the reason.`
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it("makes every school-owned model say whether it belongs to an academic year", async () => {
    const problems: string[] = [];
    for (const name of await loadAllModels()) {
      if (name in PLATFORM_MODELS || name in YEAR_FREE_MODELS) continue;
      if (!mongoose.model(name).schema.path("academicYearId")) {
        problems.push(
          `${name}: it is a school's record but has no academicYearId. If it is about one session (enrolment, attendance, marks, fees, ` +
            `a teacher's assignment...) add academicYearId (ref "AcademicYear", required for new records). Only if it is the school's lasting ` +
            `layout or people, list it in YEAR_FREE_MODELS with the reason.`
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it("keeps the year-free list honest: every name on it exists, and none carries an academicYearId", async () => {
    const names = await loadAllModels();
    for (const name of Object.keys(YEAR_FREE_MODELS)) {
      expect(names, `${name} is on YEAR_FREE_MODELS but no such model exists any more`).toContain(name);
      expect(mongoose.model(name).schema.path("academicYearId"), `${name} has an academicYearId, so it should not be on YEAR_FREE_MODELS`).toBeUndefined();
    }
    expect(names).toContain("Section");
    expect(mongoose.model("Section").schema.path("academicYearId")).toBeDefined();
  });

  it("makes a student's yearly place and the admission counter belong to one academic year, required", async () => {
    const names = await loadAllModels();
    for (const name of ["Enrolment", "AdmissionCounter"]) {
      expect(names).toContain(name);
      expect(mongoose.model(name).schema.path("academicYearId")?.isRequired, `${name}.academicYearId must be required`).toBe(true);
    }
  });

  it("keeps the platform list honest: every name on it exists, and none is scoped to a school", async () => {
    const names = await loadAllModels();
    for (const name of Object.keys(PLATFORM_MODELS)) {
      expect(names, `${name} is on PLATFORM_MODELS but no such model exists any more`).toContain(name);
      expect(isTenantScoped(mongoose.model(name).schema), `${name} applies tenantScope, so it should not be on PLATFORM_MODELS`).toBe(false);
    }
  });
});
