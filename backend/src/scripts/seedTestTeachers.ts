/**
 * Test data, safe to run again: makes the usual subjects of a school and 28 teachers, every subject taught by at least one of them
 * (Hindi, English and Mathematics by three each). The teachers have an email (@mailinator.com) but NO login and no invitation is sent:
 * the school gives a login later from the teacher's page.
 *
 *   npx tsx src/scripts/seedTestTeachers.ts "IPS School"
 *
 * A teacher whose email is already in the school is skipped.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { Tenant } from "../main/tenants/models/Tenant";
import { Teacher } from "../main/staff/models/Teacher";
import { SubjectService } from "../main/subjects/services/subject.service";
import { TeacherService } from "../main/staff/services/teacher.service";
import { createTeacherSchema } from "../main/staff/schemas/staff.schemas";

/** [name, gender, [subjects], designation, qualification] */
const TEACHERS: [string, "Male" | "Female", string[], string, string][] = [
  ["Sunita Sharma", "Female", ["Hindi"], "PRT", "B.A., B.Ed"],
  ["Rajendra Verma", "Male", ["Hindi"], "TGT", "M.A. Hindi, B.Ed"],
  ["Meena Tiwari", "Female", ["Hindi"], "PGT", "M.A. Hindi, B.Ed"],
  ["Anjali Gupta", "Female", ["English"], "PRT", "B.A. English, B.Ed"],
  ["Rohit Mishra", "Male", ["English"], "TGT", "M.A. English, B.Ed"],
  ["Kavita Jain", "Female", ["English"], "PGT", "M.A. English, B.Ed"],
  ["Deepak Yadav", "Male", ["Mathematics"], "PRT", "B.Sc, B.Ed"],
  ["Pooja Saxena", "Female", ["Mathematics"], "TGT", "M.Sc Maths, B.Ed"],
  ["Amit Rathore", "Male", ["Mathematics"], "PGT", "M.Sc Maths, B.Ed"],
  ["Neha Dubey", "Female", ["Science"], "TGT", "M.Sc, B.Ed"],
  ["Vikas Chouhan", "Male", ["Science"], "TGT", "M.Sc, B.Ed"],
  ["Ritu Singh", "Female", ["Social Science"], "TGT", "M.A. History, B.Ed"],
  ["Manoj Patel", "Male", ["Social Science"], "TGT", "M.A. Political Science, B.Ed"],
  ["Pandit Omprakash Shukla", "Male", ["Sanskrit"], "TGT", "M.A. Sanskrit, B.Ed"],
  ["Shweta Kushwaha", "Female", ["Computer Science"], "PGT", "MCA, B.Ed"],
  ["Priya Bhadoria", "Female", ["EVS", "General Knowledge"], "PRT", "B.A., NTT"],
  ["Sanjay Dixit", "Male", ["Drawing"], "TGT", "BFA"],
  ["Mohit Tomar", "Male", ["Physical Education"], "TGT", "B.P.Ed"],
  ["Ishita Saxena", "Female", ["Music"], "TGT", "Sangeet Visharad"],
  ["Arvind Pandey", "Male", ["Physics"], "PGT", "M.Sc Physics, B.Ed"],
  ["Swati Agrawal", "Female", ["Chemistry"], "PGT", "M.Sc Chemistry, B.Ed"],
  ["Nitin Jaiswal", "Male", ["Biology"], "PGT", "M.Sc Zoology, B.Ed"],
  ["Rekha Goyal", "Female", ["Accountancy"], "PGT", "M.Com, B.Ed"],
  ["Gaurav Khandelwal", "Male", ["Business Studies"], "PGT", "M.Com, B.Ed"],
  ["Seema Bansal", "Female", ["Economics"], "PGT", "M.A. Economics, B.Ed"],
  ["Harish Rawat", "Male", ["History", "Political Science"], "PGT", "M.A. History, B.Ed"],
  ["Divya Solanki", "Female", ["Geography"], "PGT", "M.A. Geography, B.Ed"],
  ["Ramkishore Dangi", "Male", ["Agriculture"], "PGT", "M.Sc Agriculture, B.Ed"],
];

async function main(): Promise<void> {
  const schoolName = (process.argv[2] ?? "IPS School").trim();
  await connectDB();
  const tenant = await Tenant.findOne({ nameKey: schoolName.toLowerCase() }).select("_id name").lean();
  if (!tenant) throw new Error(`No school called ${schoolName}`);
  const tenantId = String(tenant._id);

  let added = 0;
  for (const [i, [name, gender, subjects, designation, qualification]] of TEACHERS.entries()) {
    const email = `${name.toLowerCase().replace(/^pandit /, "").replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".")}@mailinator.com`;
    if (await Teacher.exists({ tenantId: tenant._id, email })) continue;
    const subjectIds = await SubjectService.idsByNames(tenantId, subjects);
    const n = i + 1;
    const input = createTeacherSchema.parse({
      name,
      email,
      mobile: String(9600000000 + n),
      employeeCode: `IPST${String(n).padStart(3, "0")}`,
      gender,
      dateOfBirth: `${1976 + (n % 18)}-${String((n % 12) + 1).padStart(2, "0")}-${String((n % 27) + 1).padStart(2, "0")}`,
      address: { line1: `${n + 20}, Station Road`, city: "Shivpuri", state: "Madhya Pradesh", pincode: "473551" },
      designation,
      qualification,
      experienceYears: 2 + (n % 15),
      joiningDate: `${2012 + (n % 12)}-0${(n % 9) + 1}-01`,
      employmentType: "full_time",
      subjectIds,
      offDays: [7],
    });
    await TeacherService.create(tenantId, input);
    added++;
    console.log(`${name} <${email}> teaches ${subjects.join(" + ")}`);
  }
  console.log(`Done: ${added} teachers added to ${tenant.name}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("FAILED", err?.message ?? err, JSON.stringify(err?.errors ?? err?.details ?? "", null, 1));
    await mongoose.disconnect();
    process.exitCode = 1;
  });
