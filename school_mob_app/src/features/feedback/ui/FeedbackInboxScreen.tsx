/** Feedback Inbox: for the school admin and the principal, every note the teachers wrote about a child, newest first. */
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
import { feedbackApi } from '../api';
import type { FeedbackInboxItem, FeedbackInboxPage } from '../model';

export function FeedbackInboxScreen({ onBack }: { onBack?: () => void }) {
  const first = useQuery({
    queryKey: queryKeys.feedbackInbox,
    queryFn: () => feedbackApi.inbox(),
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
      const page = await feedbackApi.inbox(last);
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
      refreshing={first.isRefetching}
      onRefresh={() => {
        setExtraOf(null);
        void first.refetch();
      }}
    >
      {first.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !head ? (
        <ErrorCard error={first.error} onRetry={() => void first.refetch()} />
      ) : items.length === 0 ? (
        <EmptyCard icon="chat" text="No feedback yet." />
      ) : (
        <>
          {items.map(note => (
            <Card key={note.id} style={{ gap: 6 }}>
              <AppText size={14} weight={700}>
                {note.student.name}
              </AppText>
              {note.classLabel ? (
                <AppText size={12} color={colors.muted}>
                  {note.classLabel}
                </AppText>
              ) : null}
              <AppText size={14}>{note.text}</AppText>
              <AppText size={11.5} color={colors.muted}>
                {`${note.author.name} · ${stamp(note.createdAt)}`}
              </AppText>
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
