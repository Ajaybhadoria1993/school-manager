/**
 * The receptionist's home on the phone, the same as the website's (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher
 * staff sab ka dikhe"): one day (today to start with; any day since 2026-12-12), in one read. Who came (children, teachers, staff), the absent children with the parent to call, the classes
 * not marked yet, the follow-up calls due, the fees taken today and what is coming up. A part she may not open is not there (the server sends null).
 */
import React, { useState } from 'react';
import { Linking } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { clock12, shortDay, todayInIndia } from '@/core/utils/dates';
import { MyLeaveCards } from '@/features/leave/ui/MyLeaveHome';
import { dot, plural, rupees } from '@/features/pages/format';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { DayStepper } from '@/shared/ui/DayStepper';
import {
  IconTile,
  ListRow,
  Note,
  Pill,
  SectionTitle,
  Stats,
  Tiles,
  type Shortcut,
} from '@/shared/ui/kit';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { homeApi } from '../api';
import { PERSON_LOOK, peopleHint, type PeopleToday } from '../model';
import { EventRow } from './ComingUp';
import { HomeShell } from './HomeShell';
import { MyDayCard } from './MyDayCard';

const call = (mobile: string) =>
  void Linking.openURL(`tel:${mobile.replace(/\D/g, '').slice(-10)}`);

/** Who came today: present, late and half day. */
const cameIn = (c: { present: number; late: number; half_day?: number }) =>
  c.present + c.late + (c.half_day ?? 0);

/** Teachers or staff today: who is not in first. */
function People({ title, d }: { title: string; d: PeopleToday }) {
  const order: Record<string, number> = {
    not_in: 0,
    absent: 1,
    leave: 2,
    half_day: 3,
    late: 4,
    present: 5,
  };
  const people = [...d.people]
    .sort((a, b) => order[a.status] - order[b.status])
    .slice(0, 8);
  return (
    <>
      <SectionTitle title={title} />
      {people.map(person => {
        const look = PERSON_LOOK[person.status];
        return (
          <ListRow
            key={person.id}
            lead={<IconTile icon="user" tone={look.tone} />}
            title={person.name}
            sub={dot(
              person.post,
              person.time && clock12(person.time),
              person.lateBy ? `${person.lateBy} min late` : null,
            )}
            right={<Pill text={look.label} tone={look.tone} />}
          />
        );
      })}
    </>
  );
}

export function ReceptionHome({
  onProfile,
  onLeave,
}: {
  onProfile: () => void;
  onLeave: () => void;
}) {
  const navigation = useRootNavigation();
  const open = (title: string) => () => openPage(navigation, title);
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const isToday = date === today;
  const query = useQuery({
    queryKey: ['dashboard', 'reception', date],
    queryFn: () => homeApi.reception(date),
  });
  const d = query.data;

  const tiles: Shortcut[] = [
    {
      label: 'Inquiry',
      icon: 'chat',
      tone: 'amber',
      page: 'Inquiries',
      onPress: () => navigation.navigate('AddInquiry'),
    },
    {
      label: 'Students',
      icon: 'users',
      tone: 'blue',
      onPress: () => navigation.navigate('Students'),
    },
    { label: 'My leave', icon: 'file', tone: 'sky', page: 'My leave', onPress: onLeave },
    {
      label: 'Calendar',
      icon: 'cal',
      tone: 'violet',
      page: 'Calendar',
      onPress: () => navigation.navigate('Calendar'),
    },
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyDayCard who="staff" />
      <Tiles items={tiles} />
      <MyLeaveCards />
      <DayStepper date={date} today={today} onChange={setDate} />
      {query.isPending ? (
        <Skeleton height={140} />
      ) : !d ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {(d.day.holiday || !d.day.working) && (
            <Note
              text={
                d.day.holiday
                  ? `Holiday: ${d.day.holiday}`
                  : isToday
                  ? 'No school today.'
                  : 'No school on this day.'
              }
              tone="violet"
              icon="cal"
            />
          )}
          <Stats
            items={[
              ...(d.students
                ? [
                    {
                      label: 'Students present',
                      value: `${cameIn(d.students.counts)} / ${
                        d.students.total
                      }`,
                      note: `${d.students.counts.absent} absent`,
                      icon: 'usercheck' as const,
                    },
                  ]
                : []),
              ...(d.teachers
                ? [
                    {
                      label: 'Teachers in',
                      value: `${cameIn(d.teachers.counts)} / ${
                        d.teachers.total
                      }`,
                      note: peopleHint(d.teachers),
                      icon: 'users' as const,
                      tone: 'violet' as const,
                    },
                  ]
                : []),
              ...(d.staff
                ? [
                    {
                      label: 'Staff in',
                      value: `${cameIn(d.staff.counts)} / ${d.staff.total}`,
                      note: peopleHint(d.staff),
                      icon: 'users' as const,
                      tone: 'sky' as const,
                    },
                  ]
                : []),
              ...(d.fees
                ? [
                    {
                      label: isToday ? 'Fees today' : 'Fees taken',
                      value: rupees(d.fees.collected),
                      note: plural(d.fees.receipts, 'receipt'),
                      icon: 'wallet' as const,
                      tone: 'green' as const,
                    },
                  ]
                : []),
              ...(d.inquiries
                ? [
                    {
                      label: 'New inquiries',
                      value: String(d.inquiries.today),
                      icon: 'chat' as const,
                      tone: 'amber' as const,
                    },
                  ]
                : []),
            ]}
          />
          {d.students && d.students.notTaken.length > 0 && (
            <Note
              text={`Not marked yet: ${d.students.notTaken.join(', ')}`}
              tone="amber"
              icon="usercheck"
            />
          )}
          {d.students && d.students.absent.length > 0 && (
            <>
              <SectionTitle
                title="Absent children"
                link="Attendance"
                onPress={open('Student attendance')}
              />
              {d.students.absent.map(child => (
                <ListRow
                  key={child.id}
                  lead={<IconTile icon="userx" tone="red" />}
                  title={`${child.name} · ${child.className}`}
                  sub={
                    child.parent
                      ? dot(
                          `${child.parent.relation}: ${child.parent.name}`,
                          child.parent.mobile,
                          child.reason,
                        )
                      : child.reason
                  }
                  right={
                    child.parent?.mobile ? (
                      <Pill text="Call" tone="green" />
                    ) : (
                      <></>
                    )
                  }
                  onPress={
                    child.parent?.mobile
                      ? () => call(child.parent!.mobile!)
                      : undefined
                  }
                />
              ))}
            </>
          )}
          {d.inquiries && d.inquiries.followUps.length > 0 && (
            <>
              <SectionTitle
                title={`Calls to make (${d.inquiries.followUpsDue})`}
                link="Inquiries"
                onPress={open('Inquiries')}
              />
              {d.inquiries.followUps.map(f => (
                <ListRow
                  key={f.id}
                  lead={<IconTile icon="phone" tone="sky" />}
                  title={`${f.parentName} · ${f.childName}`}
                  sub={dot(
                    f.className,
                    f.mobile,
                    `Due ${shortDay(f.nextFollowUp)}`,
                  )}
                  right={<Pill text="Call" tone="green" />}
                  onPress={() => call(f.mobile)}
                />
              ))}
            </>
          )}
          {d.teachers && d.teachers.total > 0 && (
            <People title={isToday ? 'Teachers today' : 'Teachers'} d={d.teachers} />
          )}
          {d.staff && d.staff.total > 0 && (
            <People title={isToday ? 'Staff today' : 'Staff'} d={d.staff} />
          )}
          {d.upcoming && d.upcoming.length > 0 && (
            <>
              <SectionTitle
                title="Coming up"
                link="Calendar"
                onPress={() => navigation.navigate('Calendar')}
              />
              {d.upcoming.slice(0, 3).map(item => (
                <EventRow key={item.title + item.startDate} item={item} />
              ))}
            </>
          )}
        </>
      )}
    </HomeShell>
  );
}
