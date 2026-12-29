/**
 * Who changed what, and when (docs/history.md): the page's own history, or the whole school's. Each line says who (their name and their
 * role then), the time, what they did, and on asking, each field as it was and as it became.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { colors, tones } from '@/core/theme/theme';
import { chatDay, chatTime, initialsOf } from '@/core/utils/dates';
import { ROLE_LABELS } from '@/core/utils/permissions';
import type { UserRole } from '@/core/session/types';
import { AppText } from '@/shared/ui/AppText';
import { Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { useHistory, type HistoryItem } from '../api';
import { fieldLabel, type HistoryScope } from '../scope';

const roleOf = (by: HistoryItem['by']) =>
  by.roleLabel ?? ROLE_LABELS[by.role as UserRole] ?? by.role;

function Line({ item, showArea }: { item: HistoryItem; showArea: boolean }) {
  const [open, setOpen] = useState(false);
  const diffs = item.changes ?? [];
  const count = diffs.length > 0 ? diffs.length : item.fields.length;
  const manyKinds = new Set(diffs.map(c => c.model)).size > 1;
  const under = [item.detail, showArea ? item.areaLabel : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <View style={styles.line}>
      <View style={styles.avatar}>
        <AppText size={12} weight={800} color={colors.navy}>
          {initialsOf(item.by.name)}
        </AppText>
      </View>
      <View style={styles.flex}>
        <View style={styles.who}>
          <AppText size={14} weight={700} numberOfLines={1} style={styles.name}>
            {item.by.name}
          </AppText>
          <Pill text={roleOf(item.by)} tone="grey" />
          <AppText size={11.5} color={colors.muted} style={styles.time}>
            {chatTime(item.at)}
          </AppText>
        </View>
        <AppText size={13.5}>{item.did}</AppText>
        {under ? (
          <AppText size={12} color={colors.muted}>
            {under}
          </AppText>
        ) : null}
        {count > 0 && (
          <Pressable
            onPress={() => setOpen(!open)}
            accessibilityRole="button"
            accessibilityLabel={`Changes (${count})`}
            accessibilityState={{ expanded: open }}
            hitSlop={8}
            style={styles.more}
          >
            <AppText size={12.5} weight={700} color={colors.link}>
              Changes ({count})
            </AppText>
            <Icon name={open ? 'back' : 'next'} size={13} color={colors.link} />
          </Pressable>
        )}
        {open && (
          <View style={styles.box}>
            {diffs.length > 0
              ? diffs.map((c, i) => (
                  <View key={`${c.model}-${c.key}-${i}`} style={styles.change}>
                    <AppText size={11.5} color={colors.muted}>
                      {manyKinds
                        ? `${c.model} · ${fieldLabel(c.key)}`
                        : fieldLabel(c.key)}
                    </AppText>
                    <View style={styles.fromTo}>
                      <AppText
                        size={12.5}
                        color={tones.red[0]}
                        style={styles.was}
                      >
                        {c.from ?? 'Empty'}
                      </AppText>
                      <AppText size={12.5} color={colors.muted}>
                        →
                      </AppText>
                      <AppText size={12.5} weight={700} color={tones.green[0]}>
                        {c.to ?? 'Empty'}
                      </AppText>
                    </View>
                  </View>
                ))
              : item.fields.map(f => (
                  <View key={f.key} style={styles.change}>
                    <AppText size={11.5} color={colors.muted}>
                      {fieldLabel(f.key)}
                    </AppText>
                    <AppText size={12.5} weight={600}>
                      {f.value ?? 'Emptied'}
                    </AppText>
                  </View>
                ))}
          </View>
        )}
      </View>
    </View>
  );
}

export function HistoryScreen({
  scope,
  onBack,
}: {
  scope: HistoryScope;
  onBack: () => void;
}) {
  const ownPage = !!(scope.areas?.length || scope.record);
  const [tab, setTab] = useState<'page' | 'school'>(
    ownPage ? 'page' : 'school',
  );
  const whole = tab === 'school';
  const query = useHistory(
    whole ? {} : { areas: scope.areas, record: scope.record },
  );
  const items = query.data?.pages.flatMap(p => p.items) ?? [];

  const days: { title: string; rows: HistoryItem[] }[] = [];
  for (const item of items) {
    const title = chatDay(item.at);
    const last = days[days.length - 1];
    if (last?.title === title) {
      last.rows.push(item);
    } else {
      days.push({ title, rows: [item] });
    }
  }

  return (
    <PageScreen
      title="History"
      sub={whole ? 'Whole school' : scope.label}
      onBack={onBack}
      refreshing={query.isRefetching && !query.isFetchingNextPage}
      onRefresh={() => void query.refetch()}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage();
        }
      }}
    >
      <TopOn value={tab} />
      {ownPage && (
        <Segments
          items={[
            { key: 'page', label: scope.label },
            { key: 'school', label: 'Whole school' },
          ]}
          value={tab}
          onChange={setTab}
        />
      )}
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : query.isError ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : items.length === 0 ? (
        <EmptyCard icon="history" text="Nothing changed yet." />
      ) : (
        <>
          {days.map(day => (
            <View key={day.title} style={styles.day}>
              <AppText
                size={12}
                weight={800}
                color={colors.muted}
                style={styles.dayTitle}
              >
                {day.title.toUpperCase()}
              </AppText>
              <Card style={styles.card}>
                {day.rows.map((item, i) => (
                  <View key={item.id} style={i > 0 ? styles.rule : undefined}>
                    <Line item={item} showArea={whole || !!scope.record} />
                  </View>
                ))}
              </Card>
            </View>
          ))}
          {query.isFetchingNextPage && <Skeleton />}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 3 },
  day: { gap: 6 },
  dayTitle: { paddingHorizontal: 4, letterSpacing: 0.6 },
  card: { paddingVertical: 4 },
  rule: { borderTopWidth: 1, borderTopColor: colors.border },
  line: { flexDirection: 'row', gap: 10, paddingVertical: 10 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.blue[1],
  },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { flexShrink: 1 },
  time: { marginLeft: 'auto' },
  more: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  box: {
    marginTop: 6,
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.page,
  },
  change: { gap: 2 },
  fromTo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  was: { textDecorationLine: 'line-through' },
});
