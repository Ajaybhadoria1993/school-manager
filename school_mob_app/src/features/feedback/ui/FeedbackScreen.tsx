/** Feedback: the children of my class; a tap opens one child's notes. */
import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { initialsOf } from '@/core/utils/dates';
import { myClassApi } from '@/features/myclass/api';
import { unitKey, type MyClassRef } from '@/features/myclass/model';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppText } from '@/shared/ui/AppText';
import { ClassChips } from '@/shared/ui/filters';
import { ListRow } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { StudentTags } from '@/features/students/ui/StudentTags';

export function FeedbackScreen({
  onBack,
  onOpen,
}: {
  onBack?: () => void;
  onOpen: (student: { id: string; name: string }) => void;
}) {
  const [chosen, setChosen] = useState<MyClassRef | null>(null);
  const query = useQuery({
    queryKey: queryKeys.myClass(chosen ? unitKey(chosen) : ''),
    queryFn: () => myClassApi.roster(chosen),
    placeholderData: keepPreviousData,
  });
  const classes = query.data?.classes ?? [];
  const open = query.data?.open ?? null;

  return (
    <PageScreen
      title="Feedback"
      sub={open?.label}
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : classes.length === 0 || !open ? (
        <EmptyCard icon="users" text="No class is given to you yet." />
      ) : (
        <>
          {classes.length > 1 && (
            <ClassChips
              allLabel={null}
              classes={classes.map(c => ({ id: unitKey(c), name: c.label }))}
              value={unitKey(open)}
              onChange={id =>
                setChosen(classes.find(c => unitKey(c) === id) ?? null)
              }
            />
          )}
          {open.students.length === 0 ? (
            <EmptyCard icon="users" text="No child is in this class yet." />
          ) : (
            <>
              <AppText size={12.5} color={colors.muted}>
                {`${open.students.length} ${
                  open.students.length === 1 ? 'student' : 'students'
                }`}
              </AppText>
              {open.students.map(s => (
                <ListRow
                  key={s.id}
                  lead={<Avatar text={initialsOf(s.name)} />}
                  title={s.name}
                  beside={<StudentTags id={s.id} />}
                  sub={[
                    s.place?.rollNumber ? `Roll ${s.place.rollNumber}` : null,
                    s.admissionNumber,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  onPress={() => onOpen({ id: s.id, name: s.name })}
                />
              ))}
            </>
          )}
        </>
      )}
    </PageScreen>
  );
}
