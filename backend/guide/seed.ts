/**
 * Builds the made-up school the help centre's screenshots are taken in (website/help-tools). Every name, number and address is invented.
 *   MONGODB_URI=mongodb://127.0.0.1:27019/school_erp_guide NODE_ENV=test DISABLE_RATE_LIMIT=1 npx tsx guide/seed.ts
 * It DROPS that database first, so it refuses any address that is not a local one with "guide" in the name.
 */
import mongoose from "mongoose";
import request from "supertest";
import app from "../src/app";
import { env } from "../src/config/env";
import { createTenant } from "../src/main/tenants/services/tenantFactory";
import { Tenant } from "../src/main/tenants/models/Tenant";
import { User } from "../src/main/users/models/User";
import { NotificationService } from "../src/main/notifications/services/notification.service";
import { HistoryService } from "../src/main/history/services/history.service";
import { todayInIndia } from "../src/main/students/schemas/students.schemas";
import { hashPassword } from "../src/utils/authUtils";
import { postStaff, postTeacher } from "../src/test/logins";

/** Test sign-ins of the demo school only (a local database). */
export const PASSWORD = "Demo@Guide1";
export const ADMIN = "asha@sunrise.example";

const failed: string[] = [];
const as = (token: string) => ({ Authorization: `Bearer ${token}` });
let admin = "";

type Method = "get" | "post" | "put" | "patch";
async function api(label: string, method: Method, path: string, body?: object, token = admin): Promise<any> {
  const req = request(app)[method](`/api/v1${path}`).set(as(token));
  const res = await (body ? req.send(body) : req);
  if (res.status >= 300) {
    failed.push(`${label}: ${res.status} ${res.body?.message ?? ""} ${JSON.stringify(res.body?.details ?? res.body?.errors ?? "")}`);
    return null;
  }
  return res.body.data;
}

const DAY = 86_400_000;
const day = (offset: number) => new Date(Date.parse(`${todayInIndia()}T00:00:00.000Z`) + offset * DAY).toISOString().slice(0, 10);
/** `n` school days from today, Sundays skipped. */
const schoolDay = (n: number) => {
  let left = Math.abs(n);
  let offset = 0;
  const step = n < 0 ? -1 : 1;
  while (left > 0 || new Date(`${day(offset)}T00:00:00Z`).getUTCDay() === 0) {
    offset += step || 1;
    if (new Date(`${day(offset)}T00:00:00Z`).getUTCDay() !== 0 && left > 0) left -= 1;
  }
  return day(offset);
};

const FIRST = ["Aarav", "Vivaan", "Aditya", "Ananya", "Diya", "Ishaan", "Kabir", "Meera", "Myra", "Reyansh", "Saanvi", "Aadhya", "Arjun", "Anika", "Rohan", "Kiara", "Vihaan", "Navya", "Krish", "Tara", "Dev", "Ira", "Yash", "Riya", "Om", "Pari", "Neil", "Sara"];
const LAST = ["Sharma", "Verma", "Patel", "Gupta", "Singh", "Rao", "Mehta", "Jain", "Tiwari", "Nair"];

async function main() {
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.mongodbUri) || !env.mongodbUri.includes("guide")) {
    throw new Error("Refusing: this script drops the database, and only a local *guide* database may be given.");
  }
  await mongoose.connect(env.mongodbUri);
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));

  const tenant = await createTenant({ name: "Sunrise Public School", contactEmail: ADMIN, approvalStatus: "approved", source: "invite" });
  await User.create({ name: "Asha Verma", email: ADMIN, passwordHash: await hashPassword(PASSWORD), role: "school_admin", tenantId: tenant._id });
  await Tenant.updateOne({ _id: tenant._id }, { $set: { "settings.sectionDetailsRequired": false, "address.line1": "12 MG Road", "address.city": "Bhopal", "address.state": "Madhya Pradesh", "address.pincode": "462001" } });
  admin = (await request(app).post("/api/v1/auth/login").send({ email: ADMIN, password: PASSWORD })).body.data.accessToken;

  const year = await api("year", "post", "/academics/academic-years/initial", { name: "2026-2027", startDate: "2026-04-01", endDate: "2027-03-31" });

  const classes: { id: string; name: string; sections: string[] }[] = [];
  for (const [name, sections] of [["Nursery", []], ["Class 1", []], ["Class 2", []], ["Class 3", []], ["Class 4", ["A", "B"]], ["Class 5", ["A", "B"]]] as [string, string[]][]) {
    const klass = await api(`class ${name}`, "post", "/academics/classes", { name, capacity: 120, sectionCount: 0 });
    const made: string[] = [];
    for (const section of sections) made.push((await api(`section ${name}${section}`, "post", `/academics/classes/${klass.id}/sections`, { name: section }))?.id);
    classes.push({ id: klass.id, name, sections: made });
  }
  const c5 = classes[5];
  const unit = { classId: c5.id, sectionId: c5.sections[0] };

  const subjects: string[] = [];
  for (const name of ["English", "Hindi", "Mathematics", "Science", "Social Studies", "Computer"]) subjects.push((await api(`subject ${name}`, "post", "/subjects", { name }))?.id);

  const teachers: string[] = [];
  const teacherNames = ["Meena Singh", "Ramesh Tiwari", "Priya Nair", "Sunil Mehta", "Kavita Jain", "Anil Gupta"];
  for (const [i, name] of teacherNames.entries()) {
    const username = name.split(" ")[0].toLowerCase();
    const res = await postTeacher(admin, { name, mobile: `98100000${String(i + 1).padStart(2, "0")}`, email: `${username}@sunrise.example`, login: { username, password: PASSWORD } });
    if (res.status !== 201) failed.push(`teacher ${name}: ${res.status} ${JSON.stringify(res.body)}`);
    teachers.push(res.body.data?.id);
  }

  const staff: string[] = [];
  for (const [name, role] of [["Neha Sharma", "receptionist"], ["Vikas Rao", "accountant"], ["Sanjay Patel", "management"]] as const) {
    const username = name.split(" ")[0].toLowerCase();
    const res = await postStaff(admin, { name, role, email: `${username}@sunrise.example`, login: { username, password: PASSWORD } });
    if (res.status !== 201) failed.push(`staff ${name}: ${res.status} ${JSON.stringify(res.body)}`);
    staff.push(res.body.data?.id);
  }

  const students: { id: string; classIndex: number; sectionId: string | null }[] = [];
  let n = 0;
  for (const [classIndex, klass] of classes.entries()) {
    const groups = klass.sections.length ? klass.sections : [null];
    for (const sectionId of groups) {
      for (let k = 0; k < (klass.name === "Class 5" && sectionId === klass.sections[0] ? 8 : 4); k += 1) {
        const firstName = FIRST[n % FIRST.length];
        const lastName = LAST[(n * 3) % LAST.length];
        const res = await api(`student ${firstName}`, "post", "/students", {
          firstName,
          lastName,
          gender: n % 2 ? "Female" : "Male",
          dateOfBirth: `${2021 - classIndex}-0${(n % 8) + 1}-1${n % 9}`,
          admissionDate: "2026-04-01",
          category: "General",
          address: { line1: `${n + 3} Lake View Colony`, line2: "Near City Park", city: "Bhopal", state: "Madhya Pradesh", pincode: "462001" },
          previousSchool: { name: "Little Flower School", lastClass: classIndex ? classes[classIndex - 1].name : "Playgroup", tcNumber: `TC-${1000 + n}` },
          classId: klass.id,
          sectionId,
          guardians: [
            { name: `${["Rajesh", "Amit", "Sandeep", "Manoj"][n % 4]} ${lastName}`, relation: "Father", isPrimary: true, occupation: "Business", mobile: `98200${String(n + 1).padStart(5, "0")}` },
            { name: `${["Sunita", "Pooja", "Kavya", "Rekha"][n % 4]} ${lastName}`, relation: "Mother", isPrimary: false, occupation: "Home maker", mobile: `98300${String(n + 100).padStart(5, "0")}` },
          ],
        });
        if (res) students.push({ id: res.id, classIndex, sectionId });
        n += 1;
      }
    }
  }
  const class5A = students.filter((s) => s.classIndex === 5 && s.sectionId === c5.sections[0]);

  // Every class with a teacher of its own takes its attendance from that teacher's sign-in (the server allows nobody else).
  const signIn = async (who: string): Promise<string> => (await request(app).post("/api/v1/auth/login").send({ email: `${who}@sunrise.example`, password: PASSWORD })).body.data.accessToken;
  const takers: { classIndex: number; sectionId: string | null; token: string }[] = [];
  for (const [classIndex, sectionIndex, teacherIndex] of [[5, 0, 0], [0, -1, 1], [1, -1, 2], [2, -1, 3], [3, -1, 4], [4, 0, 5]] as const) {
    const sectionId = sectionIndex < 0 ? null : classes[classIndex].sections[sectionIndex];
    await api("class teacher", "put", "/staff/class-teachers", { classId: classes[classIndex].id, sectionId, teacherId: teachers[teacherIndex] });
    takers.push({ classIndex, sectionId, token: await signIn(teacherNames[teacherIndex].split(" ")[0].toLowerCase()) });
  }
  const perWeek = [6, 5, 7, 6, 5, 3];
  await api("allotments", "put", "/subjects/allotments", { ...unit, rows: subjects.map((subjectId, i) => ({ subjectId, periodsPerWeek: perWeek[i], teacherId: teachers[i] })) });
  const slots = [["08:30", "09:10"], ["09:10", "09:50"], ["09:50", "10:30"], ["10:30", "11:00"], ["11:00", "11:40"], ["11:40", "12:20"], ["12:20", "13:00"]].map(([start, end], i) => ({ kind: i === 3 ? "lunch" : "period", start, end }));
  await api("timing", "post", "/timetable/schedules", { name: "Regular", days: [1, 2, 3, 4, 5, 6], slots });

  // The class timetable of 5A, filled by the program and published, so the timetable pages have something to show.
  const filled = await api("fill timetable", "post", "/timetable/grid/autofill", { ...unit, cells: [] });
  if (filled) {
    await api("save timetable", "put", "/timetable/grid", { ...unit, cells: filled.cells });
    await api("publish timetable", "post", "/timetable/grid/publish", unit);
  }

  // Fees: Class 5 pays a yearly tuition fee in four parts; some have paid.
  for (const klass of classes) {
    await api(`fee ${klass.name}`, "post", `/fees/structure/${klass.id}/items`, { name: "Tuition fee", group: "yearly", amount: 18000 });
    await api(`plan ${klass.name}`, "put", `/fees/structure/${klass.id}/plan`, { type: "custom", instalments: ["2026-04-10", "2026-07-10", "2026-10-10", "2027-01-10"].map((dueDate) => ({ dueDate, amount: 4500 })) });
    await api(`exam fee ${klass.name}`, "post", `/fees/structure/${klass.id}/items`, { name: "Exam fee", group: "separate", amount: 600, dueDate: day(20) });
  }
  for (const [i, s] of class5A.slice(0, 5).entries()) await api("payment", "post", `/fees/students/${s.id}/payments`, { amount: [13500, 9000, 13500, 4500, 18000][i], paidOn: day(-i), mode: i % 2 ? "upi" : "cash" });

  // Transport
  const driverMember = await api("driver", "post", "/transport/drivers", { name: "Mohan Yadav", role: "driver", mobile: "9830000001", email: "mohan@sunrise.example", giveLogin: true, licenseNumber: "MP0420200012345", licenseExpiry: "2029-05-01" });
  await api("attendant", "post", "/transport/drivers", { name: "Geeta Bai", role: "attendant", mobile: "9830000002" });
  const bus = await api("bus", "post", "/transport/vehicles", { number: "Bus 1", registrationNumber: "MP04AB1234", type: "bus", seats: 40, driverId: driverMember?.id ?? null, insuranceExpiry: day(200), fitnessExpiry: day(300), pollutionExpiry: day(20) });
  await api("bus 2", "post", "/transport/vehicles", { number: "Van 2", registrationNumber: "MP04CD5678", type: "van", seats: 14, insuranceExpiry: day(120) });
  const route = bus && (await api("route", "post", "/transport/routes", { from: "Arera Colony", to: "Sunrise School", vehicleId: bus.id, afternoonStart: "13:30", stops: [{ name: "Arera Colony", pickupTime: "07:30", dropTime: "14:20", fee: 800 }, { name: "Board Office", pickupTime: "07:45", dropTime: "14:05", fee: 700 }, { name: "MP Nagar", pickupTime: "07:55", dropTime: "13:55", fee: 600 }] }));
  for (const [i, s] of class5A.slice(0, 4).entries()) route && (await api("rider", "post", `/transport/routes/${route.id}/riders`, { studentId: s.id, stopName: ["Arera Colony", "Board Office", "MP Nagar", "Board Office"][i] }));

  // Attendance of the last school days and today, every class
  for (const offset of [-4, -3, -2, -1, 0]) {
    for (const taker of takers) {
      if (offset === 0 && taker.classIndex === 5) continue; // 5A is still to be taken today: the guide shows how
      const members = students.filter((s) => s.classIndex === taker.classIndex && s.sectionId === taker.sectionId);
      const klass = classes[taker.classIndex];
      await api(`attendance ${klass.name} ${offset}`, "put", "/classroom/attendance", { classId: klass.id, sectionId: taker.sectionId, date: schoolDay(offset), marks: members.map((s, i) => ({ studentId: s.id, status: (i + Math.abs(offset)) % 7 === 3 ? "absent" : "present" })) }, taker.token);
    }
  }
  for (const t of teachers.slice(0, 5)) await api("teacher present", "put", `/attendance/teachers/${t}/day`, { date: schoolDay(0), status: "present", time: "08:20" });

  // Office: inquiries, events, expenses, calendar
  for (const [parentName, childName, source, follow] of [["Suresh Kumar", "Ansh Kumar", "walk_in", 2], ["Farida Khan", "Zoya Khan", "phone", 0], ["Deepak Joshi", "Manav Joshi", "referral", 5]] as const) {
    await api(`inquiry ${childName}`, "post", "/inquiries", { parentName, childName, mobile: `9840000${String(follow).padStart(3, "0")}`, classId: classes[1].id, source, nextFollowUp: day(follow), notes: "Asked about fees and the school bus." }, await signIn("neha"));
  }
  await api("event", "post", "/school-events", { title: "Annual Day", startDate: day(25), note: "Dance, drama and prize giving.", charge: { amount: 300, dueDate: day(15) }, participation: "compulsory" });
  await api("vendor", "post", "/expenses/vendors", { name: "Shree Stationery", mobile: "9850000001" });
  for (const [title, head, amount, mode, i] of [["Chalk and registers", "Stationery and printing", 2350, "cash", 1], ["Electricity bill", "Electricity", 8420, "upi", 3], ["Fan repair", "Repairs and maintenance", 900, "cash", 0]] as const) {
    await api(`expense ${title}`, "post", "/expenses", { date: day(-i), head, title, amount, mode });
  }
  await api("holiday", "post", "/classroom/calendar", { title: "Winter break", kind: "holiday", startDate: day(9), endDate: day(14) });
  await api("function", "post", "/classroom/calendar", { title: "Parent teacher meeting", kind: "event", startDate: day(6) });

  // Exams
  const exam = await api("exam", "post", "/exams", { name: "Half-Yearly Exam", type: "half_yearly", startDate: schoolDay(18), endDate: schoolDay(24) });
  exam && (await api("papers", "post", `/exams/${exam.id}/papers`, { classIds: [c5.id], papers: subjects.slice(0, 4).map((subjectId, i) => ({ subjectId, date: schoolDay(18 + i), startTime: "09:00", durationMinutes: 120, maxMarks: 80 })) }));

  // A unit test already held (its marks can be entered), and a leave waiting for the admin's answer.
  process.env.PAST_EXAM_DAYS = "allow"; // this seed runs as a test server, so a past day is taken here
  const unitTest = await api("past exam", "post", "/exams", { name: "Unit Test 1", type: "unit_test", startDate: schoolDay(-12), endDate: schoolDay(-10) });
  unitTest && (await api("past papers", "post", `/exams/${unitTest.id}/papers`, { classIds: [c5.id], papers: subjects.slice(0, 3).map((subjectId, i) => ({ subjectId, date: schoolDay(-12 + i), startTime: "09:00", durationMinutes: 60, maxMarks: 25 })) }));
  await api("leave", "post", "/attendance/leaves/mine", { fromDate: day(4), toDate: day(5), reason: "Family wedding in Indore." }, await signIn("priya"));

  console.log(JSON.stringify({ year: year?.id, classes: classes.length, teachers: teachers.filter(Boolean).length, students: students.length }));
  console.log(failed.length ? `FAILED (${failed.length}):\n${failed.join("\n")}` : "All seeded.");
  await NotificationService.idle();
  await HistoryService.idle();
  await mongoose.disconnect();
}

main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });
