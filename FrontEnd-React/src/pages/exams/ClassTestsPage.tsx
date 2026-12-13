import { ClassTestsBoard } from "../../components/classwork/ClassTestsBoard";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";

/**
 * Class tests (`/class-tests` for a teacher, `/school/class-tests` for the school; 2026-12-11, the owner: "class test teacher par depend karta hai, exam mein
 * confusing rahega"): a page of its own beside Result, not a tab of it. The board says who may set and mark a test (the subject's teacher) and who only reads.
 */
export default function ClassTestsPage() {
  return (
    <div className="space-y-6">
      <StudentFormHeader title="Class tests" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <ClassTestsBoard />
    </div>
  );
}
