/**
 * The receptionist's home on the phone, the same as the website's (2026-12-07, owner: "reception ke dashboard me batao kaun se bachche aaye, teacher
 * staff sab ka dikhe"): today only, in one read. Who came (children, teachers, staff), the absent children with the parent to call, the classes
 * not marked yet, the follow-up calls due, the fees taken today and what is coming up. A part she may not open is not there (the server sends null).
 */
import React from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { shortDay } from '@/core/utils/dates';
import { dot, rupees } from '@/features/pages/format';
import { openPage, useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import {
  Card,
  IconTile,
  ListRow,
  Note,
  Pill,
  SectionTitle,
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

function Figure({
  label,
  value,
  sub,
}: {
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <Card style={styles.figure}>
      <AppText size={11.5} color={colors.muted}>
        {label}
      </AppText>
      <AppText size={18} weight={700}>
        {value}
      </AppText>
      {sub ? (
        <AppText size={11} color={colors.muted} numberOfLines={1}>
          {sub}
        </AppText>
      ) : null}
    </Card>
  );
}

/** Teachers or staff today: who is not in first. */
function People({ title, d }: { title: string; d: PeopleToday }) {
  const order: Record<string, number> = {
    not_in: 0,
    absent: 1,
    leave: 2,
    late: 3,
    present: 4,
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
              person.time,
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
  const query = useQuery({
    queryKey: ['dashboard', 'reception'],
    queryFn: homeApi.reception,
  });
  const d = query.data;

  const tiles: Shortcut[] = [
    {
      label: 'Inquiry',
      icon: 'chat',
      tone: 'amber',
      onPress: () => navigation.navigate('AddInquiry'),
    },
    {
      label: 'Students',
      icon: 'users',
      tone: 'blue',
      onPress: () => navigation.navigate('Students'),
    },
    { label: 'My leave', icon: 'file', tone: 'sky', onPress: onLeave },
    {
      label: 'Calendar',
      icon: 'cal',
      tone: 'violet',
      onPress: () => navigation.navigate('Calendar'),
    },
  ];

  return (
    <HomeShell onProfile={onProfile}>
      <MyDayCard who="staff" />
      <Tiles items={tiles} />
      {query.isPending ? (
        <Skeleton height={140} />
      ) : !d ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          {(d.day.holiday || !d.day.working) && (
            <Note
              text={
                d.day.holiday ? `Holiday: ${d.day.holiday}` : 'No school today.'
              }
              tone="violet"
              icon="cal"
            />
          )}
          <View style={styles.figures}>
            {d.students && (
              <Figure
                label="Students present"
                value={`${
                  d.students.counts.present + d.students.counts.late
                } / ${d.students.total}`}
                sub={`${d.students.counts.absent} absent`}
              />
            )}
            {d.teachers && (
              <Figure
                label="Teachers in"
                value={`${
                  d.teachers.counts.present + d.teachers.counts.late
                } / ${d.teachers.total}`}
                sub={peopleHint(d.teachers)}
              />
            )}
          </View>
          <View style={styles.figures}>
            {d.staff && (
              <Figure
                label="Staff in"
                value={`${d.staff.counts.present + d.staff.counts.late} / ${
                  d.staff.total
                }`}
                sub={peopleHint(d.staff)}
              />
            )}
            {d.fees && (
              <Figure
                label="Fees today"
                value={rupees(d.fees.collected)}
                sub={`${d.fees.receipts} receipts`}
              />
            )}
            {d.inquiries && (
              <Figure label="New inquiries" value={String(d.inquiries.today)} />
            )}
          </View>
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
            <People title="Teachers today" d={d.teachers} />
          )}
          {d.staff && d.staff.total > 0 && (
            <People title="Staff today" d={d.staff} />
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

const styles = StyleSheet.create({
  figures: { flexDirection: 'row', gap: 10 },
  figure: { flex: 1, gap: 3, paddingVertical: 12 },
});
