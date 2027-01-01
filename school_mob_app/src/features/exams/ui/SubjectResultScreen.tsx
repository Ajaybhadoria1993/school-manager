/**
 * One subject of the class teacher's class (2026-12-31, the owner: "Dance par click karun to list aa jaye; main number na daal sakun, bas dekh sakun;
 * upar kitno ke aa gaye, kitno ke nahi, kitne absent"): read only.
 */
import React, { useState } from 'react';
import { colors } from '@/core/theme/theme';
import { dot, nearDay } from '@/features/pages/format';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox } from '@/shared/ui/filters';
import { ListRow, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import {
  findChildren,
  subjectChildren,
  teachersOf,
  type MarkState,
} from '../subjectResult';
import { useHeldClass } from '../useHeldClass';
import { MARK_TONE, MarkCards } from './MarkCards';
import { StudentTags } from '@/features/students/ui/StudentTags';

export interface SubjectResultPlace {
  examId: string;
  classId: string;
  sectionId: string | null;
  paperId: string;
  /** The subject and the class, known before anything is read. */
  title: string;
  label: string;
}

export function SubjectResultScreen({
  examId,
  classId,
  sectionId,
  paperId,
  title,
  label,
  onBack,
}: SubjectResultPlace & { onBack: () => void }) {
  const [typed, setTyped] = useState('');
  const [only, setOnly] = useState<MarkState | null>(null);
  const { query, held } = useHeldClass(examId, classId, sectionId);
  const paper = held?.papers.find(p => p.id === paperId);
  const children = held ? subjectChildren(held, paperId) : [];
  const shown = findChildren(children, typed, only);
  // Someone else than its teacher entered them (the school, a second teacher).
  const others = (paper?.enteredBy ?? []).some(
    name => !paper?.teachers?.includes(name),
  );

  return (
    <PageScreen
      title={title}
      sub={label}
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : !paper ? (
        <EmptyCard icon="file" text="This paper is not in the exam any more." />
      ) : (
        <>
          <MarkCards of={children} value={only} onChange={setOnly} />
          <AppText size={12.5} weight={600} color={colors.muted}>
            {dot(
              teachersOf(paper),
              nearDay(paper.date),
              others ? `Entered by ${paper.enteredBy?.join(', ')}` : '',
            )}
          </AppText>
          {!paper.held && (
            <Note text="This paper is not held yet." tone="amber" />
          )}
          <SearchBox
            value={typed}
            onChange={setTyped}
            placeholder="Search student"
          />
          {shown.length === 0 && (
            <EmptyCard
              icon="users"
              text={
                children.length === 0
                  ? 'No children in this class yet.'
                  : 'No student here.'
              }
            />
          )}
          {shown.map(c => (
            <ListRow
              key={c.id}
              title={c.name}
              beside={<StudentTags id={c.id} />}
              sub={c.rollNumber != null ? `Roll ${c.rollNumber}` : undefined}
              right={<Pill text={c.words} tone={MARK_TONE[c.state]} />}
            />
          ))}
        </>
      )}
    </PageScreen>
  );
}
