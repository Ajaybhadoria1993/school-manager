import { useQuery } from '@tanstack/react-query';
import type { ClassResult } from '@/features/pages/defs/exams';
import { read } from '@/features/pages/http';

/** One class the signed-in teacher is the class teacher of, with every child's marks in an exam. */
export function useHeldClass(
  examId: string,
  classId: string,
  sectionId: string | null,
) {
  const query = useQuery({
    queryKey: ['exams', 'class-results', examId],
    queryFn: () =>
      read<{ classes: ClassResult[] }>('/exams/teacher/class-results', {
        examId,
      }),
    // Read fresh each time it is opened: the subjects' teachers go on entering marks.
    gcTime: 0,
  });
  const held = query.data?.classes.find(
    c => c.classId === classId && (c.sectionId ?? null) === sectionId,
  );
  return { query, held };
}
