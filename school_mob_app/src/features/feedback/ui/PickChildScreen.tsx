/**
 * Write feedback, for the school admin and the principal (2026-12-30, the owner: "admin bhi feedback de paye ... uss class k teacher ko uss bacche
 * ka feedback mille"): the children are listed at once (2026-12-30, the owner: no blank screen), all classes or the class chosen above, and the
 * search below finds a name or an admission number in it. A child opens their feedback page, where the note is written; it goes to the child's
 * class teacher. The website's Write feedback does the same.
 */
import React, { useState } from 'react';
import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { initialsOf } from '@/core/utils/dates';
import { queryKeys } from '@/core/query/keys';
import { studentsApi } from '@/features/students/api';
import { classLabel, type StudentRow } from '@/features/students/model';
import { AppButton } from '@/shared/ui/AppButton';
import { Avatar } from '@/features/students/ui/Avatar';
import { ListRow } from '@/shared/ui/kit';
import { ClassChips, SearchBox, useSettled } from '@/shared/ui/filters';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { StudentTags } from '@/features/students/ui/StudentTags';

export function PickChildScreen({
  onBack,
  onPick,
}: {
  onBack?: () => void;
  onPick: (child: { id: string; name: string }) => void;
}) {
  const [typed, setTyped] = useState('');
  const [classId, setClassId] = useState<string | null>(null);
  const search = useSettled(typed).trim();
  const classes = useQuery({
    queryKey: queryKeys.studentClasses,
    queryFn: studentsApi.classes,
  });
  const list = useInfiniteQuery({
    queryKey: ['feedback', 'pick', search, classId ?? ''],
    queryFn: ({ pageParam }) =>
      studentsApi.list('active', search, classId, pageParam),
    initialPageParam: 1,
    getNextPageParam: last =>
      last.page < last.totalPages ? last.page + 1 : undefined,
    placeholderData: keepPreviousData,
  });
  // A child with a class this year: the note goes to that class's teacher.
  const rows = (list.data?.pages.flatMap(page => page.items) ?? []).filter(
    (s): s is StudentRow => 'place' in s && s.status === 'active' && !!s.place,
  );
  const more = () => {
    if (list.hasNextPage && !list.isFetching && !list.isError) {
      void list.fetchNextPage({ cancelRefetch: false });
    }
  };

  return (
    <PageScreen
      title="Write feedback"
      sub="Choose the child"
      onBack={onBack}
      refreshing={list.isRefetching && !list.isFetchingNextPage}
      onRefresh={() => void list.refetch()}
      onEndReached={more}
    >
      <ClassChips
        classes={classes.data ?? []}
        value={classId}
        onChange={setClassId}
      />
      <SearchBox
        value={typed}
        onChange={setTyped}
        placeholder="Name or admission no."
      />
      {list.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : list.isError && rows.length === 0 ? (
        <ErrorCard error={list.error} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyCard
          icon="users"
          text={search ? 'No child found.' : 'No students here.'}
        />
      ) : (
        <>
          {rows.map(s => (
            <ListRow
              key={s.id}
              lead={<Avatar text={initialsOf(s.name)} />}
              title={s.name}
              beside={<StudentTags id={s.id} />}
              sub={[
                s.place
                  ? classLabel(
                      s.place.className,
                      s.place.sectionName,
                      s.place.sectionCount,
                    )
                  : '',
                // The father (or the primary parent) tells children of one name apart (2026-12-30).
                s.fatherName
                  ? `Father: ${s.fatherName}`
                  : s.primaryGuardian
                  ? `${s.primaryGuardian.relation}: ${s.primaryGuardian.name}`
                  : '',
                s.admissionNumber,
              ]
                .filter(Boolean)
                .join(' · ')}
              onPress={() => onPick({ id: s.id, name: s.name })}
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
