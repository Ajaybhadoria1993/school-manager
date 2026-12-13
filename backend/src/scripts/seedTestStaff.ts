/**
 * Test data, safe to run again: makes non-teaching staff for a school: 2 receptionists, 2 accountants and one person of every other role.
 * Each has an email (@mailinator.com) but NO login and no invitation is sent: the school gives a login later from the Staff tab.
 *
 *   npx tsx src/scripts/seedTestStaff.ts "IPS School"
 *
 * A person whose email is already in the school is skipped.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { Tenant } from "../main/tenants/models/Tenant";
import { StaffMember } from "../main/staff/models/StaffMember";
import { StaffMemberService } from "../main/staff/services/staffMember.service";
import { createStaffMemberSchema } from "../main/staff/schemas/staff.schemas";

/** [name, gender, role, designation, roleOther] */
const STAFF: [string, "Male" | "Female", string, string, string?][] = [
  ["Rajeev Bhatnagar", "Male", "principal", "Principal"],
  ["Sudha Malhotra", "Female", "vice_principal", "Vice Principal"],
  ["Komal Agrawal", "Female", "receptionist", "Front Desk"],
  ["Ankit Parihar", "Male", "receptionist", "Front Desk"],
  ["Lalit Maheshwari", "Male", "accountant", "Senior Accountant"],
  ["Nisha Garg", "Female", "accountant", "Fee Accountant"],
  ["Suresh Kothari", "Male", "management", "Director"],
  ["Preeti Awasthi", "Female", "coordinator", "Academic Coordinator"],
  ["Dinesh Kushwah", "Male", "clerk", "Office Clerk"],
  ["Rashmi Joshi", "Female", "librarian", "Librarian"],
  ["Pawan Raikwar", "Male", "lab_assistant", "Lab Assistant"],
  ["Madhuri Nagar", "Female", "counsellor", "School Counsellor"],
  ["Sarla Devi", "Female", "nurse", "School Nurse"],
  ["Tarun Mehra", "Male", "it_support", "IT Support"],
  ["Girraj Sikarwar", "Male", "transport", "Transport Manager"],
  ["Bhagwan Das", "Male", "driver", "Bus Driver"],
  ["Ramswaroop Gurjar", "Male", "security", "Security Guard"],
  ["Hariram Ahirwar", "Male", "peon", "Peon"],
  ["Kamla Bai", "Female", "housekeeping", "Housekeeping"],
  ["Mukesh Parmar", "Male", "warden", "Hostel Warden"],
  ["Bablu Kewat", "Male", "other", "Gardener", "Gardener"],
];

async function main(): Promise<void> {
  const schoolName = (process.argv[2] ?? "IPS School").trim();
  await connectDB();
  const tenant = await Tenant.findOne({ nameKey: schoolName.toLowerCase() }).select("_id name").lean();
  if (!tenant) throw new Error(`No school called ${schoolName}`);
  const tenantId = String(tenant._id);

  let added = 0;
  for (const [i, [name, gender, role, designation, roleOther]] of STAFF.entries()) {
    const email = `${name.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/\s+/g, ".")}@mailinator.com`;
    if (await StaffMember.exists({ tenantId: tenant._id, email })) continue;
    const n = i + 1;
    const input = createStaffMemberSchema.parse({
      name,
      role,
      ...(roleOther ? { roleOther } : {}),
      email,
      mobile: String(9700000000 + n),
      gender,
      dateOfBirth: `${1972 + (n % 22)}-${String((n % 12) + 1).padStart(2, "0")}-${String((n % 27) + 1).padStart(2, "0")}`,
      address: { line1: `${n + 40}, Civil Lines`, city: "Shivpuri", state: "Madhya Pradesh", pincode: "473551" },
      designation,
      employeeCode: `IPSS${String(n).padStart(3, "0")}`,
      joiningDate: `${2013 + (n % 11)}-0${(n % 9) + 1}-01`,
    });
    await StaffMemberService.create(tenantId, input, null);
    added++;
    console.log(`${name} <${email}> as ${roleOther ?? role}`);
  }
  console.log(`Done: ${added} staff added to ${tenant.name}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    console.error("FAILED", err?.message ?? err, JSON.stringify(err?.errors ?? err?.details ?? "", null, 1));
    await mongoose.disconnect();
    process.exitCode = 1;
  });
