/**
 * My own attendance: what today is, and the way to mark it. With the button (2026-12-08): asked first with a tick, a second one on a day of
 * leave, and "Marked by mistake?" for 30 minutes after. With the school's QR: one tap opens the scanner (the leave ticks first on a day of
 * leave); there is no button.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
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
import {
  MarkPresentWindow,
  UndoPresentWindow,
  indiaClock,
} from './PresentWindows';

/** The screens with a name and what they open with (the context is untyped: a test may have none). */
interface Navigate {
  navigate: (name: string, params?: object) => void;
}

export function useMyDay(who: MyDayOf) {
  return useQuery({
    queryKey: queryKeys.myDay,
    queryFn: () => homeApi.myDay(who),
  });
}

export function MyDayCard({ who }: { who: MyDayOf }) {
  const client = useQueryClient();
  const navigation = useContext(NavigationContext);
  const query = useMyDay(who);
  const [asking, setAsking] = useState(false);
  const [undoing, setUndoing] = useState(false);
  const mark = useMutation({
    mutationFn: (evenOnLeave: boolean) => homeApi.markPresent(who, evenOnLeave),
    onSuccess: day => {
      client.setQueryData(queryKeys.myDay, day);
      setAsking(false);
      showToast(
        day.alreadyMarked
          ? 'Today was already marked.'
          : 'Marked present. Marked by mistake? You can take it back for 30 minutes.',
      );
    },
    onError: e => {
      setAsking(false);
      showToast(apiErrorMessage(e), true);
      void query.refetch();
    },
  });
  const undo = useMutation({
    mutationFn: (reason: string) => homeApi.undoPresent(who, reason),
    onSuccess: day => {
      client.setQueryData(queryKeys.myDay, day);
      setUndoing(false);
      showToast('Your present is taken back. The school sees why.');
    },
    onError: e => {
      setUndoing(false);
      showToast(apiErrorMessage(e), true);
      void query.refetch();
    },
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
  const byQr = day.method === 'qr';
  const openScanner = () => navigation?.navigate('QrScan' as never);
  const scanOrMark = () => {
    // A tap on Scan goes straight to the camera; only a day of leave asks first.
    if (byQr && !day.onLeave) {
      openScanner();
      return;
    }
    setAsking(true);
  };

  return (
    <FeatureGate
      features={[who === 'teacher' ? 'teacherAttendance' : 'staffAttendance']}
    >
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
          title={byQr ? 'Scan QR code' : 'I am present'}
          icon={byQr ? 'qr' : 'check'}
          onPress={scanOrMark}
          loading={mark.isPending}
        />
      ) : null}
      {/* With the QR, a scan on the way out once they came. */}
      {byQr &&
      !day.canCheckIn &&
      day.scanOut &&
      day.checkedInTime &&
      !day.checkedOutTime ? (
        <AppButton
          title="Scan when leaving"
          icon="qr"
          ghost
          onPress={openScanner}
        />
      ) : null}
      <AppButton
        title="Session summary"
        icon="cal"
        ghost
        onPress={() =>
          (navigation as unknown as Navigate | undefined)?.navigate('AttendanceSummary', {
            kind: 'me',
            id: '',
            name: 'My attendance',
          })
        }
      />
      {day.undoUntil ? (
        <AppButton
          title={`Marked by mistake? Until ${indiaClock(day.undoUntil)}`}
          ghost
          onPress={() => setUndoing(true)}
        />
      ) : null}
      {asking && (
        <MarkPresentWindow
          day={day}
          busy={mark.isPending}
          action={byQr ? 'Open scanner' : 'I am present'}
          onClose={() => setAsking(false)}
          onConfirm={evenOnLeave => {
            if (byQr) {
              setAsking(false);
              openScanner();
            } else {
              mark.mutate(evenOnLeave);
            }
          }}
        />
      )}
      {undoing && (
        <UndoPresentWindow
          day={day}
          busy={undo.isPending}
          onClose={() => setUndoing(false)}
          onConfirm={reason => undo.mutate(reason)}
        />
      )}
    </Card>
    </FeatureGate>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  words: { flex: 1, gap: 1 },
});
