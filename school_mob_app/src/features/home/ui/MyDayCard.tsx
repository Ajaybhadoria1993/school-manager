/** My own attendance: what today is, and one button while it can be marked. */
import React from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, errorCode } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors } from '@/core/theme/theme';
import { weekdayDay } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile } from '@/shared/ui/kit';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { homeApi, type MyDayOf } from '../api';
import { dayLook, dayWords } from '../model';

export function useMyDay(who: MyDayOf) {
  return useQuery({
    queryKey: queryKeys.myDay,
    queryFn: () => homeApi.myDay(who),
  });
}

export function MyDayCard({ who }: { who: MyDayOf }) {
  const client = useQueryClient();
  const query = useMyDay(who);
  const mark = useMutation({
    mutationFn: () => homeApi.markPresent(who),
    onSuccess: day => {
      client.setQueryData(queryKeys.myDay, day);
      showToast(
        day.alreadyMarked ? 'Today was already marked.' : 'Marked present.',
      );
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  // A login that is not on the staff list has no attendance of its own.
  if (query.isError && errorCode(query.error) === 'NOT_STAFF_MEMBER') {
    return null;
  }
  if (query.isPending) {
    return <Skeleton height={124} />;
  }
  if (query.isError) {
    return (
      <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
    );
  }

  const day = query.data;
  const words = dayWords(day);
  const ask = () =>
    Alert.alert('Mark yourself present?', 'The time is kept for the school.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'I am present', onPress: () => mark.mutate() },
    ]);

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <IconTile icon="usercheck" tone={dayLook(day.status).tone} size={48} />
        <View style={styles.words}>
          <AppText size={12} color={colors.muted}>
            {weekdayDay(day.date)}
          </AppText>
          <AppText size={17} weight={800}>
            {words.title}
          </AppText>
          {words.detail ? (
            <AppText size={12} color={colors.muted}>
              {words.detail}
            </AppText>
          ) : null}
        </View>
      </View>
      {day.canCheckIn ? (
        <AppButton
          title="I am present"
          icon="check"
          onPress={ask}
          loading={mark.isPending}
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, gap: 1 },
});
