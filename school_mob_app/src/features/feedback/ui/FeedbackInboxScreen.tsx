/**
 * Feedback Inbox: for the school admin and the principal, every note written about a child, newest first. They also write here (2026-12-30): Write
 * feedback, the child, the note; it goes to that child's class teacher. Filters (2026-12-30): a class, and who wrote it; each note shows its replies,
 * and the school replies under it.
 */
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { useSession } from '@/core/session/sessionStore';
import { FULL_ACCESS_ROLES } from '@/core/utils/permissions';
import { HeaderButton } from '@/shared/ui/Screen';
import { ChoiceField } from '@/shared/ui/forms';
import { ClassChips } from '@/shared/ui/filters';
import { studentsApi } from '@/features/students/api';
import { NoteReplies } from './NoteReplies';
import { feedbackApi } from '../api';
import {
  feedbackBy,
  type FeedbackInboxItem,
  type FeedbackInboxPage,
  type InboxFilter,
} from '../model';
import { TaggedName } from '@/features/students/ui/StudentTags';

export function FeedbackInboxScreen({
  onBack,
  onWrite,
}: {
  onBack?: () => void;
  onWrite?: () => void;
}) {
  const role = useSession(s => s.user?.role);
  // Writing is the school's own (a staff member given the Inbox only reads it).
  const writes = !!role && FULL_ACCESS_ROLES.includes(role) && !!onWrite;
  const [filter, setFilter] = useState<InboxFilter>({});
  const first = useQuery({
    queryKey: [...queryKeys.feedbackInbox, filter.classId ?? '', filter.by ?? ''],
    queryFn: () => feedbackApi.inbox(undefined, filter),
  });
  const classes = useQuery({
    queryKey: ['students', 'classes'],
    queryFn: studentsApi.classes,
    staleTime: 5 * 60_000,
  });
  const teachers = useQuery({
    queryKey: ['classroom', 'feedback', 'all-teachers'],
    queryFn: feedbackApi.allTeachers,
    staleTime: 5 * 60_000,
  });
  // The pages read after the first stay below it, for as long as that first page is the one they were read after (a note added since moves it: they
  // are dropped, or a note that slid off its end would be in neither); the last one says whether there is more.
  const [extraOf, setExtraOf] = useState<{
    head: FeedbackInboxPage;
    items: FeedbackInboxItem[];
    more: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);

  const head = first.data;
  const extra = extraOf && extraOf.head === head ? extraOf : null;
  const items = head ? [...head.items, ...(extra?.items ?? [])] : [];
  const more = extra ? extra.more : head?.more ?? false;

  const showOlder = async () => {
    const last = items.at(-1);
    if (!last || !head) {
      return;
    }
    setLoading(true);
    try {
      const page = await feedbackApi.inbox(last, filter);
      setExtraOf(now => ({
        head,
        items: [...(now?.head === head ? now.items : []), ...page.items],
        more: page.more,
      }));
    } catch (e) {
      showToast(apiErrorMessage(e), true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <PageScreen
      title="Feedback Inbox"
      onBack={onBack}
      action={
        writes ? (
          <HeaderButton icon="plus" label="Write feedback" onPress={onWrite!} />
        ) : undefined
      }
      refreshing={first.isRefetching}
      onRefresh={() => {
        setExtraOf(null);
        void first.refetch();
      }}
    >
      <ClassChips
        classes={classes.data ?? []}
        value={filter.classId ?? null}
        onChange={id => setFilter(f => ({ ...f, classId: id ?? undefined }))}
      />
      <ChoiceField
        label="Written by"
        value={filter.by ?? ''}
        placeholder="Anyone"
        clearable
        options={[
          { id: 'school', label: 'The school' },
          ...[...(teachers.data ?? [])]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(t => ({ id: t.id, label: t.name })),
        ]}
        onChange={id => setFilter(f => ({ ...f, by: id || undefined }))}
      />
      {first.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !head ? (
        <ErrorCard error={first.error} onRetry={() => void first.refetch()} />
      ) : items.length === 0 ? (
        <EmptyCard
          icon="chat"
          text={
            filter.classId || filter.by ? 'Nothing matches.' : 'No feedback yet.'
          }
        />
      ) : (
        <>
          {items.map(note => (
            <Card key={note.id} style={{ gap: 6 }}>
              <TaggedName id={note.student.id}>
                <AppText size={14} weight={700}>
                  {note.student.name}
                </AppText>
              </TaggedName>
              {note.classLabel ? (
                <AppText size={12} color={colors.muted}>
                  {note.classLabel}
                </AppText>
              ) : null}
              <AppText size={14}>{note.text}</AppText>
              <AppText size={11.5} color={colors.muted}>
                {`${feedbackBy(note.author)} · ${stamp(note.createdAt)}`}
              </AppText>
              <NoteReplies
                noteId={note.id}
                replies={note.replies}
                sharedWith={note.sharedWith}
                canReply={writes}
              />
            </Card>
          ))}
          {more ? (
            <AppButton
              title="Show older"
              loading={loading}
              onPress={() => void showOlder()}
            />
          ) : null}
        </>
      )}
    </PageScreen>
  );
}
