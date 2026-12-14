/** The week of the child's class, a day at a time. */
import React, { useState } from 'react';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { clock12, todayInIndia } from '@/core/utils/dates';
import { Badge, IconTile, ListRow, Note } from '@/shared/ui/kit';
import { Segments } from '@/shared/ui/Segments';
import { EmptyCard } from '@/shared/ui/states';
import { useSpecialDays, useTimetable } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary, ChildTimetable } from '../child/types';
import { openDay, slotsOf } from './model';

function Week({ table }: { table: ChildTimetable }) {
  const [day, setDay] = useState(() => openDay(table, todayInIndia()));
  return (
    <>
      <Segments
        items={table.days.map(d => ({
          key: String(d.day),
          label: d.name.slice(0, 3),
        }))}
        active={String(day)}
        onSelect={key => setDay(Number(key))}
      />
      {slotsOf(table, day).map(slot => (
        <ListRow
          key={slot.key}
          lead={
            slot.period === null ? (
              <IconTile icon="clock" tone="grey" />
            ) : (
              <Badge text={String(slot.period)} />
            )
          }
          title={slot.title}
          sub={[`${clock12(slot.start)} – ${clock12(slot.end)}`, slot.who]
            .filter(Boolean)
            .join(' · ')}
        />
      ))}
    </>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const query = useTimetable(child.id);
  const special = useSpecialDays(child.id, may(user, 'child.timetable'));
  const today = todayInIndia();
  const now = special.data?.items.find(
    s => s.date <= today && s.endDate >= today,
  );
  return (
    <>
      {now && <Note text={`Today: ${now.title}. Timings differ.`} />}
      <Loaded query={query}>
        {table =>
          table && table.days.length > 0 ? (
            <Week table={table} />
          ) : (
            <EmptyCard
              icon="clock"
              text="The school has not published the time table yet."
            />
          )
        }
      </Loaded>
    </>
  );
}

export function TimetableScreen() {
  return (
    <ChildPage title="Time table">{child => <Body child={child} />}</ChildPage>
  );
}
