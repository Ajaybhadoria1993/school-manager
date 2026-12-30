import { useSearchParams } from "react-router";
import { MySyllabus } from "../../components/classwork/MySyllabus";
import { MyTargets } from "../../components/classwork/MyTargets";
import { StudentFormHeader } from "../../components/students/StudentFormHeader";
import { PageTabs } from "../../components/ui/PageTabs";
import { useCan } from "../../hooks/useCan";
import { useYearView } from "../../hooks/useYearView";

/**
 * Syllabus & Target (`/my-syllabus`, docs/teaching-progress.md), apart from CW & Homework since 2026-12-30 (the owner). Of the whole year, so
 * there is no day to choose: the chapters of each subject the teacher teaches, and by when which of them will be finished (`?view=targets`).
 */
export default function SyllabusTargetPage() {
  const may = useCan()("classwork.manage");
  // A year that is over is only read.
  const { viewing } = useYearView();
  const [params, setParams] = useSearchParams();
  const targets = params.get("view") === "targets";
  const canWrite = may && !viewing;
  return (
    <div className="space-y-5">
      <StudentFormHeader title="Syllabus & Target" crumbs={[{ label: "Dashboard", to: "/dashboard" }]} />
      <PageTabs
        label="Syllabus and target"
        tabs={[
          { id: "syllabus", label: "Syllabus" },
          { id: "targets", label: "Target" },
        ]}
        value={targets ? "targets" : "syllabus"}
        onChange={(id) => setParams(id === "targets" ? { view: id } : {}, { replace: true })}
      />
      <p className="text-sm font-medium text-foreground-muted">{targets ? "Which chapters you will finish, and by when" : "The chapters of each subject, and how many are done"}</p>
      {targets ? <MyTargets canWrite={canWrite} /> : <MySyllabus canWrite={canWrite} />}
    </div>
  );
}
