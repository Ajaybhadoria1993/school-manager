/** This year's students: tabs, search, class, and the next page as the list is scrolled. */
import React, { useState } from 'react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { useUser } from '@/core/session/sessionStore';
import { initialsOf } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import {
  ClassChips,
  SearchBox,
  Segments,
  useSettled,
} from '@/shared/ui/filters';
import { ListRow, Pill } from '@/shared/ui/kit';
import { HeaderButton, PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { studentsApi } from '../api';
import {
  classLabel,
  type InactiveStudent,
  type StudentRow,
  type StudentTab,
} from '../model';
import { Avatar } from './Avatar';
import { FacePhoto } from '@/shared/ui/FacePhoto';
import { StudentTags } from '@/features/students/ui/StudentTags';

/** All students (no chip picked), or only the RTE, BPL, hosteler or tuition ones: as on the website's Students page. */
const MARKS = [
  { id: 'rte', name: 'RTE students' },
  { id: 'bpl', name: 'BPL students' },
  { id: 'hosteler', name: 'Hostelers' },
  { id: 'tuition', name: 'Tuition only' },
];

function subLine(student: StudentRow | InactiveStudent) {
  const label =
    'place' in student
      ? classLabel(
          student.place?.className ?? null,
          student.place?.sectionName ?? null,
          student.place?.sectionCount ?? 0,
        )
      : classLabel(
          student.className,
          student.sectionName,
          student.sectionCount,
        );
  const form = 'formNumber' in student && student.formNumber ? ` · Form ${student.formNumber}` : '';
  return `${label} · ${student.admissionNumber}${form}`;
}

export function StudentsScreen({
  onBack,
  tab,
}: {
  onBack?: () => void;
  /** Shown as a page of the bottom bar. */
  tab?: boolean;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const [which, setWhich] = useState<StudentTab>('active');
  const [typed, setTyped] = useState('');
  const [classId, setClassId] = useState<string | null>(null);
  const [mark, setMark] = useState<string | null>(null);
  const search = useSettled(typed);
  const shownClass = which === 'inactive' ? null : classId;
  const shownMark = which === 'inactive' ? null : mark;

  const counts = useQuery({
    queryKey: queryKeys.studentCounts,
    queryFn: studentsApi.counts,
  });
  const classes = useQuery({
    queryKey: queryKeys.studentClasses,
    queryFn: studentsApi.classes,
  });
  const list = useInfiniteQuery({
    queryKey: queryKeys.studentList(which, search.trim(), shownClass, shownMark),
    queryFn: ({ pageParam }) =>
      studentsApi.list(which, search, shownClass, pageParam, shownMark),
    initialPageParam: 1,
    getNextPageParam: last =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });

  const totals = counts.data?.totals;
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const more = () => {
    if (list.hasNextPage && !list.isFetching && !list.isError) {
      // Many scroll events arrive at once: keep the request already on its way.
      void list.fetchNextPage({ cancelRefetch: false });
    }
  };
  const reload = () => {
    void counts.refetch();
    void classes.refetch();
    void list.refetch();
  };

  const tabs: { key: StudentTab; label: string }[] = [
    { key: 'active', label: 'Active' },
    { key: 'new', label: 'New admissions' },
    ...(canOnSchool(user, 'students.status')
      ? [{ key: 'inactive' as const, label: 'Inactive' }]
      : []),
  ];

  return (
    <PageScreen
      title="Students"
      sub={totals ? `${totals.students} active` : undefined}
      onBack={onBack}
      action={
        canOnSchool(user, 'students.add') ? (
          <HeaderButton
            label="Add student"
            onPress={() => navigation.navigate('AdmitStudent')}
          />
        ) : undefined
      }
      tab={tab}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={reload}
      onEndReached={more}
    >
      <TopOn value={`${which}-${classId ?? ''}-${mark ?? ''}`} />
      <Segments items={tabs} value={which} onChange={setWhich} />
      <SearchBox
        value={typed}
        onChange={setTyped}
        placeholder="Search name, admission or form no."
      />
      {which !== 'inactive' && (
        <>
          <ClassChips
            classes={classes.data ?? []}
            value={classId}
            onChange={setClassId}
          />
          <ClassChips
            allLabel="All students"
            classes={MARKS}
            value={mark}
            onChange={setMark}
          />
        </>
      )}
      {list.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : list.isError && items.length === 0 ? (
        <ErrorCard error={list.error} onRetry={reload} />
      ) : items.length === 0 ? (
        <EmptyCard icon="users" text="No students here." />
      ) : (
        <>
          {items.map(student => (
            <ListRow
              key={student.id}
              lead={
                <FacePhoto
                  photo={'photo' in student ? student.photo : null}
                  name={student.name}
                  fallback={<Avatar text={initialsOf(student.name)} />}
                />
              }
              title={student.name}
              beside={<StudentTags id={student.id} />}
              sub={subLine(student)}
              right={
                'missingCount' in student && student.missingCount ? (
                  <Pill text={`${student.missingCount} to fill in`} tone="amber" />
                ) : undefined
              }
              onPress={() => navigation.navigate('Student', { id: student.id })}
            />
          ))}
          {list.isFetchingNextPage ? (
            <Skeleton />
          ) : list.hasNextPage ? (
            <AppButton
              title="Show more"
              ghost
              onPress={() => void list.fetchNextPage()}
            />
          ) : null}
        </>
      )}
    </PageScreen>
  );
}
