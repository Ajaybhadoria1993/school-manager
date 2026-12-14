/** Attendance, exams and tests together: where the child stands. */
import React from 'react';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { todayInIndia } from '@/core/utils/dates';
import {
  Card,
  Progress,
  SectionTitle,
  Stats,
  type StatItem,
} from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useAttendance, useExams, useTests } from '../child/api';
import { ChildPage } from '../child/ChildPage';
import type { ChildSummary } from '../child/types';
import { bySubject } from './model';

function Body({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const attendance = useAttendance(
    child.id,
    todayInIndia().slice(0, 7),
    may(user, 'child.attendance'),
  );
  const exams = useExams(child.id, may(user, 'child.exams'));
  const tests = useTests(child.id, may(user, 'child.diary'));
  const failed = [exams, tests, attendance].find(q => q.isError && !q.data);

  if (failed) {
    return (
      <ErrorCard error={failed.error} onRetry={() => void failed.refetch()} />
    );
  }
  if (exams.isLoading || tests.isLoading || attendance.isLoading) {
    return (
      <>
        <Skeleton />
        <Skeleton />
      </>
    );
  }

  const subjects = bySubject(exams.data, tests.data);
  const results = (exams.data?.items ?? []).filter(e => e.summary);
  const stats: StatItem[] = [];
  const present = attendance.data?.year.percent;
  if (present !== undefined && present !== null) {
    stats.push({
      label: 'Attendance this year',
      value: `${present}%`,
      tone: 'blue',
    });
  }
  const average = tests.data?.average;
  if (average !== undefined && average !== null) {
    stats.push({
      label: 'Class test average',
      value: `${average}%`,
      tone: 'violet',
    });
  }

  if (stats.length + subjects.length + results.length === 0) {
    return <EmptyCard icon="activity" text="Nothing to show yet." />;
  }
  return (
    <>
      {stats.length > 0 && <Stats items={stats} />}
      {results.length > 0 && (
        <>
          <SectionTitle title="Exams" />
          <Card>
            {results.map(e => (
              <Progress
                key={e.id}
                label={e.name}
                value={`${e.summary!.percent}%`}
                percent={e.summary!.percent}
              />
            ))}
          </Card>
        </>
      )}
      {subjects.length > 0 && (
        <>
          <SectionTitle title="Subjects" />
          <Card>
            {subjects.map(s => (
              <Progress
                key={s.subject}
                label={s.subject}
                value={`${s.percent}%`}
                percent={s.percent}
              />
            ))}
          </Card>
        </>
      )}
    </>
  );
}

export function PerformanceScreen() {
  return (
    <ChildPage title="Performance">{child => <Body child={child} />}</ChildPage>
  );
}
