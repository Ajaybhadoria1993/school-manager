/** A month of holidays, events and the child's class's special days. */
import React, { useState } from 'react';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import type { Tone } from '@/core/theme/theme';
import { todayInIndia, weekdayDay } from '@/core/utils/dates';
import { monthEnd } from '@/core/utils/dateRange';
import { IconTile, ListRow, Pill } from '@/shared/ui/kit';
import { MonthStepper } from '@/shared/ui/MonthStepper';
import { EmptyCard } from '@/shared/ui/states';
import { useCalendar, useSpecialDays } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { CalendarKind, ChildSummary } from '../child/types';

const KIND: Record<CalendarKind, { label: string; tone: Tone }> = {
  holiday: { label: 'Holiday', tone: 'red' },
  event: { label: 'Event', tone: 'blue' },
  special: { label: 'Special day', tone: 'violet' },
};

function Month({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const [month, setMonth] = useState(todayInIndia().slice(0, 7));
  const from = `${month}-01`;
  const to = monthEnd(month);
  const query = useCalendar(from, to);
  const special = useSpecialDays(child.id, may(user, 'child.timetable'));
  const days = (special.data?.items ?? [])
    .filter(s => s.date <= to && s.endDate >= from)
    .map(s => ({
      id: s.id,
      title: s.title,
      kind: 'special' as CalendarKind,
      startDate: s.date,
      endDate: s.endDate,
      note: s.note ?? null,
    }));

  return (
    <>
      <MonthStepper month={month} onChange={setMonth} />
      <Loaded query={query}>
        {data => {
          const items = [...data.items, ...days].sort((a, b) =>
            a.startDate.localeCompare(b.startDate),
          );
          return items.length === 0 ? (
            <EmptyCard icon="cal" text="Nothing this month." />
          ) : (
            items.map(e => (
              <ListRow
                key={e.id}
                lead={<IconTile icon="cal" tone={KIND[e.kind].tone} />}
                title={e.title}
                sub={[
                  e.startDate === e.endDate
                    ? weekdayDay(e.startDate)
                    : `${weekdayDay(e.startDate)} – ${weekdayDay(e.endDate)}`,
                  e.note,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                right={
                  <Pill text={KIND[e.kind].label} tone={KIND[e.kind].tone} />
                }
              />
            ))
          );
        }}
      </Loaded>
    </>
  );
}

export function CalendarScreen() {
  return (
    <ChildPage title="Holidays & events">
      {child => <Month child={child} />}
    </ChildPage>
  );
}
