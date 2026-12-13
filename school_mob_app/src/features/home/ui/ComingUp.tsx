import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { addDays, shortDay, todayInIndia } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { IconTile, ListRow, SectionTitle } from '@/shared/ui/kit';
import { homeApi } from '../api';
import { eventDays, type CalendarItem } from '../model';

export function EventRow({
  item,
  onPress,
}: {
  item: CalendarItem;
  onPress?: () => void;
}) {
  return (
    <ListRow
      lead={
        <IconTile icon="cal" tone={item.kind === 'exam' ? 'violet' : 'amber'} />
      }
      title={item.title}
      sub={eventDays(item, shortDay)}
      onPress={onPress}
      right={<></>}
    />
  );
}

/** The next two things on the school calendar; draws nothing when there are none. */
export function ComingUp() {
  const navigation = useRootNavigation();
  const from = todayInIndia();
  const to = addDays(from, 30);
  const query = useQuery({
    queryKey: queryKeys.calendar(from, to),
    queryFn: () => homeApi.calendar(from, to),
  });
  const items = query.data?.slice(0, 2) ?? [];
  if (items.length === 0) {
    return null;
  }
  return (
    <>
      <SectionTitle
        title="Coming up"
        link="Calendar"
        onPress={() => navigation.navigate('Calendar')}
      />
      {items.map(item => (
        <EventRow key={item.id ?? item.title + item.startDate} item={item} />
      ))}
    </>
  );
}
