import { useLocation } from "react-router";

/**
 * Where a teacher's pages live: `/teachers`, or the older `/school/teachers`. The same page is at both; its links stay where it was opened,
 * and its breadcrumb names the one menu entry, Teachers.
 */
export function useTeacherBase(): { base: string; label: string } {
  const { pathname } = useLocation();
  return pathname.startsWith("/teachers") ? { base: "/teachers", label: "Teachers" } : { base: "/school/teachers", label: "Teachers" };
}
