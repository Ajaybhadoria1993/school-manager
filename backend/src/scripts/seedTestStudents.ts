/**
 * Test data, safe to run again: puts N students (default 30) in every active class of one school, through the same admission
 * service the Add student form uses (so seats, roll numbers, guardians and the year's enrolment are made the normal way).
 *
 *   npx tsx src/scripts/seedTestStudents.ts "IPS School" 30
 *
 * A class that already has N or more students gets none; a class with fewer is topped up. Roll numbers are 1..N in a section.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { Tenant } from "../main/tenants/models/Tenant";
import { SchoolClass } from "../main/academics/models/SchoolClass";
import { Section } from "../main/academics/models/Section";
import { Enrolment } from "../main/students/models/Enrolment";
import { AdmissionService } from "../main/students/services/admission.service";
import { admitStudentSchema } from "../main/students/schemas/students.schemas";

const BOYS = ["Aarav", "Vivaan", "Aditya", "Arjun", "Reyansh", "Krishna", "Ishaan", "Rohan", "Kabir", "Dev", "Yash", "Harsh", "Pranav", "Ayush", "Tanmay"];
const GIRLS = ["Ananya", "Diya", "Aadhya", "Saanvi", "Myra", "Kavya", "Riya", "Isha", "Pooja", "Neha", "Priya", "Sneha", "Tanvi", "Khushi", "Shreya"];
const LAST = ["Sharma", "Verma", "Gupta", "Yadav", "Singh", "Tiwari", "Mishra", "Jain", "Rathore", "Bhadoria", "Dubey", "Patel", "Chouhan", "Saxena", "Kushwaha"];
const DADS = ["Ramesh", "Suresh", "Mahesh", "Rajesh", "Dinesh", "Anil", "Sunil", "Manoj", "Vijay", "Sanjay"];
const MOMS = ["Sunita", "Anita", "Rekha", "Meena", "Geeta", "Seema", "Kavita", "Poonam", "Sarita", "Usha"];

/** The age a child usually is in the class: Pre-Nursery 3, Nursery 4, LKG 5, UKG 6, Class 1 is 7 ... Class 12 is 18. */
function ageOf(className: string, index: number): number {
  const m = /^Class (\d+)/.exec(className);
  return m ? 6 + Number(m[1]) : 3 + index;
}

async function main(): Promise<void> {
  const schoolName = (process.argv[2] ?? "IPS School").trim();
  const per = Number(process.argv[3] ?? 30);
  const limit = Number(process.env.LIMIT ?? 0); // LIMIT=1 admits just one student, to try it out
  await connectDB();

  const tenant = await Tenant.findOne({ nameKey: schoolName.toLowerCase() }).select("_id name").lean();
  if (!tenant) throw new Error(`No school called ${schoolName}`);
  const tenantId = String(tenant._id);
  const year = await AdmissionService.activeYear(tenant._id);

  const classes = await SchoolClass.find({ tenantId: tenant._id, status: "active" }).sort({ order: 1 }).select("name").lean();
  let added = 0;
  let serial = 0;
  for (const [index, cls] of classes.entries()) {
    const sections = await Section.find({ tenantId: tenant._id, classId: cls._id }).sort({ name: 1 }).select("name").lean();
    const section = sections[0];
    const have = await Enrolment.countDocuments({ tenantId: tenant._id, classId: cls._id, academicYearId: year._id });
    const age = ageOf(cls.name, index);
    for (let n = have + 1; n <= per; n++) {
      if (limit && added >= limit) return;
      serial = index * 100 + n;
      const girl = n % 2 === 0;
      const last = LAST[(serial * 7) % LAST.length];
      const first = (girl ? GIRLS : BOYS)[(serial * 3) % (girl ? GIRLS.length : BOYS.length)];
      const month = ((serial * 5) % 12) + 1;
      const day = ((serial * 3) % 27) + 1;
      const dob = `${2026 - age - 1}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const mobile = (k: number) => String(9500000000 + index * 200 + n * 2 + k);
      const input = admitStudentSchema.parse({
        firstName: first,
        lastName: last,
        gender: girl ? "Female" : "Male",
        dateOfBirth: dob,
        classId: String(cls._id),
        sectionId: section ? String(section._id) : null,
        rollNumber: n,
        studentType: "new",
        address: { line1: `${n + 10}, Gandhi Road`, city: "Shivpuri", state: "Madhya Pradesh", pincode: "473551" },
        previousSchool: index >= 4 ? { name: "Saraswati Shishu Mandir", lastClass: index >= 5 ? `Class ${Math.max(1, ageOf(cls.name, index) - 7)}` : "UKG", tcNumber: `TC-${serial}` } : undefined,
        guardians: [
          { name: `${DADS[serial % DADS.length]} ${last}`, relation: "Father", isPrimary: true, mobile: mobile(0) },
          { name: `${MOMS[(serial * 3) % MOMS.length]} ${last}`, relation: "Mother", isPrimary: false, mobile: mobile(1) },
        ],
      });
      await AdmissionService.admit(tenantId, input);
      added++;
    }
    console.log(`${cls.name}: had ${have}, now ${Math.max(have, per)}`);
  }
  console.log(`Done: ${added} students added to ${tenant.name}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("FAILED", err?.message ?? err, JSON.stringify(err?.errors ?? err?.details ?? "", null, 1));
    await mongoose.disconnect();
    process.exitCode = 1;
  });
