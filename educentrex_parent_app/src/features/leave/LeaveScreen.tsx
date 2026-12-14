/** The child's leave: apply, see the school's answer, take back one still waiting. */
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, type Tone } from '@/core/theme/theme';
import { longDay, todayInIndia } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { CalendarWindow } from '@/shared/ui/CalendarWindow';
import { CardAction } from '@/shared/ui/CardAction';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard } from '@/shared/ui/states';
import { useApplyLeave, useCancelLeave, useLeaves } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary, Leave, LeaveStatus } from '../child/types';

const STATE: Record<LeaveStatus, { label: string; tone: Tone }> = {
  pending: { label: 'Waiting', tone: 'amber' },
  approved: { label: 'Approved', tone: 'green' },
  declined: { label: 'Declined', tone: 'red' },
  cancelled: { label: 'Taken back', tone: 'grey' },
};

const days = (from: string, to: string) =>
  from === to ? longDay(from) : `${longDay(from)} – ${longDay(to)}`;

function DayBox({
  label,
  value,
  onPress,
}: {
  label: string;
  value: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${longDay(value)}`}
      style={styles.dayBox}
    >
      <AppText size={11} color={colors.muted}>
        {label}
      </AppText>
      <View style={styles.dayValue}>
        <Icon name="cal" size={15} color={colors.link} />
        <AppText size={14} weight={700}>
          {longDay(value)}
        </AppText>
      </View>
    </Pressable>
  );
}

function ApplySheet({
  childId,
  onClose,
}: {
  childId: string;
  onClose: () => void;
}) {
  const today = todayInIndia();
  const apply = useApplyLeave(childId);
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [reason, setReason] = useState('');
  const [tried, setTried] = useState(false);
  const [choosing, setChoosing] = useState<'from' | 'to' | null>(null);
  const missing = !reason.trim();

  const send = () => {
    setTried(true);
    if (missing || apply.isPending) {
      return;
    }
    apply.mutate(
      { fromDate: from, toDate: to, reason: reason.trim() },
      { onSuccess: onClose },
    );
  };

  return (
    <>
      <SheetWindow title="Apply leave" onClose={onClose}>
        <View style={styles.dates}>
          <DayBox
            label="From"
            value={from}
            onPress={() => setChoosing('from')}
          />
          <DayBox label="To" value={to} onPress={() => setChoosing('to')} />
        </View>
        <AppTextInput
          label="Reason"
          value={reason}
          onChangeText={setReason}
          placeholder="Why will your child be away?"
          multiline
          maxLength={300}
          error={tried && missing ? 'Write the reason.' : null}
        />
        {apply.isError ? (
          <Note text={apiErrorMessage(apply.error)} tone="red" icon="shield" />
        ) : null}
        <AppButton title="Send" onPress={send} loading={apply.isPending} />
      </SheetWindow>
      {choosing && (
        <CalendarWindow
          title={choosing === 'from' ? 'First day' : 'Last day'}
          days={choosing === 'from' ? { from, to: from } : { from: to, to }}
          today={today}
          min={choosing === 'from' ? today : from}
          single
          onPick={picked => {
            if (choosing === 'from') {
              setFrom(picked.from);
              setTo(last => (last < picked.from ? picked.from : last));
            } else {
              setTo(picked.from);
            }
            setChoosing(null);
          }}
          onClose={() => setChoosing(null)}
        />
      )}
    </>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const query = useLeaves(child.id);
  const cancel = useCancelLeave(child.id);
  const [applying, setApplying] = useState(false);

  const takeBack = (leave: Leave) =>
    Alert.alert('Take back leave?', days(leave.fromDate, leave.toDate), [
      { text: 'No', style: 'cancel' },
      { text: 'Take back', onPress: () => cancel.mutate(leave.id) },
    ]);

  return (
    <>
      <AppButton
        title="Apply leave"
        icon="plus"
        onPress={() => setApplying(true)}
      />
      <Loaded query={query}>
        {data =>
          data.items.length === 0 ? (
            <EmptyCard icon="file" text="No leave applied yet." />
          ) : (
            data.items.map(leave => (
              <Card key={leave.id} style={styles.card}>
                <View style={styles.head}>
                  <AppText size={14} weight={700} style={styles.flex}>
                    {days(leave.fromDate, leave.toDate)}
                  </AppText>
                  <Pill
                    text={STATE[leave.status].label}
                    tone={STATE[leave.status].tone}
                  />
                </View>
                <AppText size={13} color={colors.muted}>
                  {leave.reason}
                </AppText>
                {leave.note ? (
                  <AppText size={12.5} weight={600}>
                    {`School: ${leave.note}`}
                  </AppText>
                ) : null}
                {leave.status === 'pending' && (
                  <View style={styles.actions}>
                    <CardAction
                      title="Take back"
                      onPress={() => takeBack(leave)}
                    />
                  </View>
                )}
              </Card>
            ))
          )
        }
      </Loaded>
      {applying && (
        <ApplySheet childId={child.id} onClose={() => setApplying(false)} />
      )}
    </>
  );
}

export function LeaveScreen() {
  return <ChildPage title="Leave">{child => <Body child={child} />}</ChildPage>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  dates: { flexDirection: 'row', gap: 10 },
  dayBox: {
    flex: 1,
    gap: 4,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  dayValue: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { gap: 6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end' },
});
