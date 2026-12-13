/**
 * Events and functions (2026-12-07, docs/events.md): the session's events, the next first, each with the money it asks and how much came in.
 * Opening one lists its children to take the money. Add event is for events.manage while the year is open.
 */
import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { fullDay, rupees } from '@/features/pages/format';
import { AppText } from '@/shared/ui/AppText';
import { Card, Pill, Progress, Stats } from '@/shared/ui/kit';
import { HeaderButton, PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { eventKeys, eventsApi } from '../api';
import {
  EVENT_STATUS_LOOK,
  eventDays,
  forWhom,
  moneyWords,
  sharePaid,
  type SchoolEvent,
} from '../model';

export function EventCard({
  event: e,
  onPress,
}: {
  event: SchoolEvent;
  onPress: () => void;
}) {
  const look = EVENT_STATUS_LOOK[e.status];
  const f = e.figures;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={e.title}
    >
      <Card style={styles.card}>
        <View style={styles.head}>
          <View style={styles.flex}>
            <AppText size={15} weight={700} numberOfLines={1}>
              {e.title}
            </AppText>
            <AppText size={12} color={colors.muted}>
              {`${eventDays(e)} · ${forWhom(e)}`}
            </AppText>
          </View>
          <Pill text={look.label} tone={look.tone} />
        </View>
        <AppText size={13} weight={600}>
          {moneyWords(e)}
          {e.charge?.dueDate ? ` · Pay by ${fullDay(e.charge.dueDate)}` : ''}
        </AppText>
        {e.charge ? (
          <>
            <Progress
              label={`${rupees(f.collected)} of ${rupees(f.expected)}`}
              value={`${sharePaid(f)}%`}
              percent={sharePaid(f)}
            />
            <AppText size={12} color={colors.muted}>
              {`Paid ${f.paid} of ${f.paid + f.part + f.due}`}
              {e.participation === 'optional' && f.notAsked > 0
                ? ` · ${f.notAsked} not asked`
                : ''}
            </AppText>
          </>
        ) : (
          <AppText size={12} color={colors.muted}>
            {e.participation === 'optional'
              ? `${f.joining} joining · ${f.notAsked} not asked`
              : `${f.students} children`}
          </AppText>
        )}
      </Card>
    </Pressable>
  );
}

export function EventsScreen({
  onBack,
  onOpen,
  onAdd,
}: {
  onBack: () => void;
  onOpen: (id: string) => void;
  onAdd: () => void;
}) {
  const user = useUser();
  const res = useQuery({ queryKey: eventKeys.list, queryFn: eventsApi.list });
  const items = res.data?.items;
  const open = !res.data?.year || res.data.year.status === 'active';
  const mayMake = canOnSchool(user, 'events.manage') && open;
  const coming = items?.filter(e => e.status !== 'over').length ?? 0;
  const collected = items?.reduce((s, e) => s + e.figures.collected, 0) ?? 0;
  const left = items?.reduce((s, e) => s + e.figures.left, 0) ?? 0;

  return (
    <PageScreen
      title="Events & functions"
      sub={res.data?.year?.name}
      onBack={onBack}
      action={
        mayMake ? <HeaderButton label="Add event" onPress={onAdd} /> : undefined
      }
      refreshing={res.isRefetching}
      onRefresh={() => void res.refetch()}
    >
      {res.isPending ? (
        <>
          <Skeleton height={78} />
          <Skeleton height={140} />
        </>
      ) : !items ? (
        <ErrorCard error={res.error} onRetry={() => void res.refetch()} />
      ) : items.length === 0 ? (
        <EmptyCard
          icon="cal"
          text="No event yet. An annual function, a picnic, a sports day: its money is kept apart from the fees."
        />
      ) : (
        <>
          <Stats
            items={[
              { value: coming, label: 'Coming up' },
              { value: rupees(collected), label: 'Collected', tone: 'green' },
              { value: rupees(left), label: 'Still to collect', tone: 'amber' },
            ]}
          />
          {items.map(e => (
            <EventCard key={e.id} event={e} onPress={() => onOpen(e.id)} />
          ))}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  flex: { flex: 1, gap: 2 },
});
