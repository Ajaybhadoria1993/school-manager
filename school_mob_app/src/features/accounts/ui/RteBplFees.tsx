/**
 * A class's RTE and BPL students under its fees, apart from the others (2027-01-01, as on the website's Fee structure): what they pay differs.
 * A tap opens the student's own fees, where whoever may change them does. Nothing when the class has none.
 */
import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { dot, rupees } from '@/features/pages/format';
import { read } from '@/features/pages/http';
import { StudentTags } from '@/features/students/ui/StudentTags';
import { useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { colors } from '@/core/theme/theme';
import { ListRow, SectionTitle } from '@/shared/ui/kit';

interface MarkedList {
  items: { studentId: string; name: string; admissionNumber: string; classLabel: string; total: number; due: number; custom: boolean }[] | null;
  count: number;
}

export function RteBplFees({ classId }: { classId: string }) {
  const navigation = useRootNavigation();
  const { data } = useQuery({
    queryKey: ['page', 'rte-bpl-fees', classId],
    queryFn: () => read<MarkedList>('/fees/students', { classId, mark: 'any' }),
  });
  const rows = data?.items ?? [];
  if (!data || rows.length === 0) {
    return null;
  }
  return (
    <>
      <SectionTitle title={`RTE / BPL students (${data.count})`} />
      {rows.map(s => (
        <ListRow
          key={s.studentId}
          title={s.name}
          beside={<StudentTags id={s.studentId} />}
          sub={dot(s.classLabel, s.admissionNumber, `Total ${rupees(s.total)}`, s.custom && 'Own fees')}
          right={
            <AppText size={13} weight={700} color={colors.link}>
              {s.due > 0 ? `${rupees(s.due)} due` : 'No due'}
            </AppText>
          }
          onPress={() => navigation.navigate('StudentFees', { studentId: s.studentId, name: s.name })}
        />
      ))}
      {data.count > rows.length && (
        <AppText size={12} color={colors.muted}>
          {`The first ${rows.length} of ${data.count}. The rest are under Student fees.`}
        </AppText>
      )}
    </>
  );
}
