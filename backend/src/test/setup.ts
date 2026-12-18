import { beforeAll, afterAll, afterEach } from "vitest";
import mongoose from "mongoose";
import { env } from "../config/env";
import { User } from "../main/users/models/User";
import { AuthToken } from "../main/auth/models/AuthToken";
import { RefreshToken } from "../main/auth/models/RefreshToken";
import { Tenant } from "../main/tenants/models/Tenant";
import { AcademicYear } from "../main/academics/models/AcademicYear";
import { Department } from "../main/academics/models/Department";
import { SchoolClass } from "../main/academics/models/SchoolClass";
import { Section } from "../main/academics/models/Section";
import { AdmissionCounter } from "../main/students/models/AdmissionCounter";
import { Enrolment } from "../main/students/models/Enrolment";
import { Guardian } from "../main/students/models/Guardian";
import { Student } from "../main/students/models/Student";
import { Teacher } from "../main/staff/models/Teacher";
import { BellSchedule } from "../main/timetable/models/BellSchedule";
import { BellScheduleVersion } from "../main/timetable/models/BellScheduleVersion";
import { Allotment } from "../main/subjects/models/Allotment";
import { Subject } from "../main/subjects/models/Subject";
import { HiddenHoliday } from "../main/classroom/models/HiddenHoliday";
import { TeacherAttendance } from "../main/attendance/models/TeacherAttendance";
import { ClassworkReminder } from "../main/classroom/models/ClassworkReminder";
import { PersonPhoto } from "../main/profile/models/PersonPhoto";
import { TeacherResume } from "../main/profile/models/TeacherResume";
import { Exam } from "../main/exams/models/Exam";
import { ExamMark } from "../main/exams/models/ExamMark";
import { ExamPublish } from "../main/exams/models/ExamPublish";
import { ClassTest } from "../main/classroom/models/ClassWork";
import { ExamPaper } from "../main/exams/models/ExamPaper";
import { Notification } from "../main/notifications/models/Notification";
import { DeviceToken } from "../main/notifications/models/DeviceToken";
import { NotificationService } from "../main/notifications/services/notification.service";
import { HistoryService } from "../main/history/services/history.service";
import { FeeStructure } from "../main/fees/models/FeeStructure";
import { FeeReminder } from "../main/fees/models/FeeReminder";
import { FeeLayout } from "../main/fees/models/FeeLayout";
import { FeeAccount } from "../main/fees/models/FeeAccount";
import { FeeCounter } from "../main/fees/models/FeeCounter";
import { ParentOtp } from "../main/parents/models/ParentOtp";
import { PricingPlan } from "../main/subscription/models/PricingPlan";
import { SchoolSubscription } from "../main/subscription/models/SchoolSubscription";
import { SalaryPayment } from "../main/payroll/models/SalaryPayment";
import { LoginDay } from "../main/loginActivity/models/LoginDay";

beforeAll(async () => {
  // Safety net: this setup wipes and drops the database, so it must only ever be a local test database.
  if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(env.mongodbUri) || !env.mongodbUri.includes("_test")) {
    throw new Error(`Refusing to run tests against ${env.mongodbUri.replace(/\/\/.*@/, "//<creds>@")}`);
  }
  await mongoose.connect(env.mongodbUri);
  // Unique and TTL indexes are part of the behaviour under test.
  await Promise.all([
    User.syncIndexes(),
    AuthToken.syncIndexes(),
    RefreshToken.syncIndexes(),
    Tenant.syncIndexes(),
    Department.syncIndexes(),
    SchoolClass.syncIndexes(),
    Section.syncIndexes(),
    AcademicYear.syncIndexes(),
    Student.syncIndexes(),
    Guardian.syncIndexes(),
    Enrolment.syncIndexes(),
    AdmissionCounter.syncIndexes(),
    Subject.syncIndexes(),
    Allotment.syncIndexes(),
    Teacher.syncIndexes(),
    BellSchedule.syncIndexes(),
    BellScheduleVersion.syncIndexes(),
    HiddenHoliday.syncIndexes(),
    Exam.syncIndexes(),
    ExamPaper.syncIndexes(),
    ExamMark.syncIndexes(),
    ExamPublish.syncIndexes(),
    ClassTest.syncIndexes(),
    TeacherAttendance.syncIndexes(),
    ClassworkReminder.syncIndexes(),
    PersonPhoto.syncIndexes(),
    TeacherResume.syncIndexes(),
    Notification.syncIndexes(),
    DeviceToken.syncIndexes(),
    FeeStructure.syncIndexes(),
    FeeReminder.syncIndexes(),
    FeeLayout.syncIndexes(),
    FeeAccount.syncIndexes(),
    FeeCounter.syncIndexes(),
    ParentOtp.syncIndexes(),
    PricingPlan.syncIndexes(),
    SchoolSubscription.syncIndexes(),
    SalaryPayment.syncIndexes(),
    LoginDay.syncIndexes(),
  ]);
});

afterEach(async () => {
  // Notifications still being sent after a test answered must not land in the next test.
  await NotificationService.idle();
  await HistoryService.idle();
  // Isolate cases from each other: wipe every collection's documents (indexes stay).
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
});

afterAll(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
