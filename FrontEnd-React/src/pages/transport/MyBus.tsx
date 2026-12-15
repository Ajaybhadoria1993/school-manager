import { MyBusPanel } from "../../components/transport/MyBusPanel";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";

/** My bus (`/my-bus`, 2026-12-15): the school bus a teacher or a staff member rides, and where it is while it is live. The API says whose bus it is. */
export default function MyBusPage() {
  return (
    <div className="space-y-6">
      <StudentFormHeader title="My bus" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <MyBusPanel />
    </div>
  );
}
