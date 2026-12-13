/** My leave: apply for days off, see the school's answer, take a leave back. */
import React, { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { colors, font } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { Card, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { leaveApi } from '../api';
import { leaveDays, STATUS_TONE, STATUS_WORD, type StaffLeave } from '../model';

const NEEDS_REASON = 'Write why you need the leave';

function Apply() {
  const client = useQueryClient();
  const today = todayInIndia();
  const [from, setFrom] = useState(today);
  // `null` is one day: the website sends no last day then.
  const [to, setTo] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const apply = useMutation({
    mutationFn: () =>
      leaveApi.apply({ fromDate: from, toDate: to, reason: reason.trim() }),
    onSuccess: () => {
      showToast('Your leave is sent to the school.');
      setFrom(today);
      setTo(null);
      setReason('');
      void client.invalidateQueries({ queryKey: queryKeys.myLeaves });
      void client.invalidateQueries({ queryKey: ['attendance'] });
    },
    onError: e => setError(apiErrorMessage(e)),
  });

  const changeFrom = (day: string) => {
    setFrom(day);
    // The last day never comes before the first.
    setTo(to && to > day ? to : null);
  };
  const changeTo = (day: string) => setTo(day > from ? day : null);

  return (
    <Card style={styles.apply}>
      <AppText size={13} weight={700}>
        First day
      </AppText>
      <DayStepper
        name="First day"
        date={from}
        today={today}
        min={today}
        future
        onChange={changeFrom}
      />
      <AppText size={13} weight={700}>
        Last day
      </AppText>
      <DayStepper
        name="Last day"
        date={to ?? from}
        today={today}
        min={from}
        future
        onChange={changeTo}
      />
      <AppText size={13} weight={700}>
        Reason
      </AppText>
      <TextInput
        value={reason}
        onChangeText={text => {
          setReason(text);
          setError(null);
        }}
        placeholder="Why do you need the leave?"
        placeholderTextColor={colors.chevron}
        accessibilityLabel="Reason"
        multiline
        maxLength={300}
        maxFontSizeMultiplier={1.3}
        style={styles.reason}
      />
      {error ? (
        <AppText size={12} weight={600} color={colors.danger}>
          {error}
        </AppText>
      ) : null}
      <AppButton
        title="Apply for leave"
        loading={apply.isPending}
        onPress={() => {
          if (!reason.trim()) {
            setError(NEEDS_REASON);
            return;
          }
          apply.mutate();
        }}
      />
    </Card>
  );
}

function Application({ leave }: { leave: StaffLeave }) {
  const client = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => leaveApi.cancel(leave.id),
    onSuccess: () => {
      showToast('Your leave is taken back.');
      void client.invalidateQueries({ queryKey: queryKeys.myLeaves });
      void client.invalidateQueries({ queryKey: ['attendance'] });
      void client.invalidateQueries({ queryKey: ['timetable'] });
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  return (
    <Card style={styles.item}>
      <View style={styles.itemHead}>
        <AppText size={14} weight={700} style={styles.flex}>
          {leaveDays(leave)}
        </AppText>
        <Pill
          text={STATUS_WORD[leave.status]}
          tone={STATUS_TONE[leave.status]}
        />
      </View>
      <AppText size={13}>{leave.reason}</AppText>
      {leave.note ? (
        <AppText size={12} color={colors.muted}>
          {leave.decidedBy ? `${leave.decidedBy.name}: ` : ''}
          {leave.note}
        </AppText>
      ) : null}
      {leave.canCancel && (
        <AppButton
          title="Take it back"
          ghost
          loading={cancel.isPending}
          onPress={() => cancel.mutate()}
        />
      )}
    </Card>
  );
}

export function MyLeaveScreen({
  onBack,
  tab,
}: {
  onBack?: () => void;
  tab?: boolean;
}) {
  const query = useQuery({
    queryKey: queryKeys.myLeaves,
    queryFn: leaveApi.mine,
  });
  return (
    <PageScreen
      title="My leave"
      onBack={onBack}
      tab={tab}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    >
      <Apply />
      <SectionTitle title="My applications" />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !query.data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.length === 0 ? (
        <EmptyCard icon="file" text="You have not applied for leave yet." />
      ) : (
        query.data.map(leave => <Application key={leave.id} leave={leave} />)
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  apply: { gap: 10 },
  reason: {
    ...font(400),
    fontSize: 14,
    color: colors.ink,
    minHeight: 80,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  item: { gap: 8 },
  itemHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
});
