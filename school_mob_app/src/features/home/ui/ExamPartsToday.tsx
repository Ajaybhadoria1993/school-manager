import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { clock12, todayInIndia } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { IconTile, ListRow, SectionTitle } from '@/shared/ui/kit';
import { homeApi } from '../api';
import { partsTodayTitle } from '../model';

/** The orals and practicals I take today (2027-01-01, the owner: "Oral today" on Home); a tap opens that class's marks. Draws nothing on other days. */
export function ExamPartsToday() {
  const navigation = useRootNavigation();
  const query = useQuery({
    queryKey: queryKeys.examPartsToday(todayInIndia()),
    queryFn: () => homeApi.examPartsToday(),
  });
  const items = query.data ?? [];
  if (items.length === 0) {
    return null;
  }
  return (
    <>
      <SectionTitle title={partsTodayTitle(items)} />
      {items.map(i => {
        const name = `${i.subject.name} ${i.part}`;
        return (
          <ListRow
            key={[i.paperId, i.classId, i.sectionId, i.part].join(':')}
            lead={<IconTile icon="award" tone="violet" />}
            title={name}
            of={i.label}
            sub={`${clock12(i.startTime)} – ${clock12(i.endTime)} · ${i.exam.name}`}
            onPress={() =>
              navigation.navigate('ExamMarks', {
                sheet: {
                  paperId: i.paperId,
                  classId: i.classId,
                  sectionId: i.sectionId,
                },
                title: `${i.subject.name} · ${i.label}`,
              })
            }
          />
        );
      })}
    </>
  );
}
