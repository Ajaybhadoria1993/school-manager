/**
 * Requests (docs/requests.md): for the school admin (and the principal when the admin allows it). Who asks to change what, and why; the newest
 * on top. Accept lets the asker change it once, and writes the new marks a request for marks carries; Decline keeps it as it is.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { stamp } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { askFirst } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { Segments } from '@/shared/ui/filters';
import { Card, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { requestsApi } from '../api';
import { KIND_WORD, ROLE_WORD, type ChangeRequest } from '../model';

/** What a request can be about, as the top of the screen lists it (the website says the same, 2026-12-27, owner). */
const WHAT_COMES = [
  'Student documents',
  'Teacher and staff documents',
  'CW/HW photos',
  'Exam marks',
  'Class test marks',
  'Exam syllabus',
];

const STATUS: Record<
  ChangeRequest['status'],
  { text: string; tone: 'amber' | 'green' | 'red' | 'grey' }
> = {
  pending: { text: 'Waiting', tone: 'amber' },
  approved: { text: 'Accepted', tone: 'green' },
  declined: { text: 'Declined', tone: 'red' },
  used: { text: 'Changed', tone: 'grey' },
};

function RequestCard({ request }: { request: ChangeRequest }) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (approve: boolean) => requestsApi.decide(request.id, approve),
    onSuccess: (answered, approve) => {
      showToast(
        approve && request.newMarks
          ? `Accepted. The marks are now ${answered.newMarks?.to ?? request.newMarks.to}.`
          : approve
          ? `Accepted. ${request.requestedBy.name} can change it once.`
          : 'Declined.',
      );
      void client.invalidateQueries({ queryKey: ['requests'] });
      if (approve && request.newMarks) {
        void client.invalidateQueries({ queryKey: ['exams'] });
        void client.invalidateQueries({ queryKey: ['classtests'] });
      }
    },
    onError: e => {
      void client.invalidateQueries({ queryKey: ['requests'] });
      showToast(apiErrorMessage(e), true);
    },
  });
  const status = STATUS[request.status];
  const askDecline = () =>
    askFirst(
      `The request "${request.title}" will be declined.`,
      'Yes, decline',
      () => decide.mutate(false),
      { danger: true },
    );
  const askAccept = () =>
    askFirst(
      request.newMarks
        ? `${request.title}: ${request.newMarks.from} will become ${request.newMarks.to} at once.`
        : `${request.requestedBy.name} will be able to change "${request.title}" one time.`,
      'Yes, accept',
      () => decide.mutate(true),
    );
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <AppText size={11.5} weight={700} color={colors.link}>
          {KIND_WORD[request.kind]}
        </AppText>
        <Pill text={status.text} tone={status.tone} />
      </View>
      <AppText size={14.5} weight={700}>
        {request.title}
      </AppText>
      {!!request.detail && (
        <AppText size={12} color={colors.muted}>
          {request.detail}
        </AppText>
      )}
      {request.newMarks && (
        <AppText size={16} weight={800} color={colors.link}>
          {`${request.newMarks.from} → ${request.newMarks.to}`}
        </AppText>
      )}
      <AppText size={13}>{`Reason: ${request.reason}`}</AppText>
      <AppText size={11.5} color={colors.muted}>
        {`${request.requestedBy.name} (${
          ROLE_WORD[request.requestedBy.role] ?? request.requestedBy.role
        }) · ${stamp(request.createdAt)}`}
      </AppText>
      {request.decidedBy && request.decidedAt && (
        <AppText size={11.5} color={colors.muted}>
          {`${status.text} by ${request.decidedBy.name} · ${stamp(
            request.decidedAt,
          )}`}
        </AppText>
      )}
      {request.status === 'pending' && (
        <View style={styles.buttons}>
          <View style={styles.flex}>
            <AppButton
              title="Decline"
              ghost
              disabled={decide.isPending}
              accessibilityLabel={`Decline ${request.title}`}
              onPress={askDecline}
            />
          </View>
          <View style={styles.flex}>
            <AppButton
              title="Accept"
              icon="check"
              loading={decide.isPending}
              accessibilityLabel={`Accept ${request.title}`}
              onPress={askAccept}
            />
          </View>
        </View>
      )}
    </Card>
  );
}

export function RequestsScreen({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<'pending' | 'all'>('pending');
  const query = useQuery({
    queryKey: ['requests', 'list', status],
    queryFn: () => requestsApi.list(status),
  });
  const data = query.data;
  return (
    <PageScreen title="Requests" onBack={onBack}>
      {/* What this screen is for: what a request is, what Accept and Decline do, and what it can be about. */}
      <Card style={styles.card}>
        <AppText size={14} weight={700}>
          Requests to change something already given
        </AppText>
        <AppText size={12.5} color={colors.muted}>
          A teacher or staff member can change these for 15 minutes, then they are locked. To change one after that, they send a request with a reason. Accept lets them change it one time (new marks are saved at once); Decline keeps it as it is.
        </AppText>
        <View style={styles.kinds}>
          {WHAT_COMES.map(k => (
            <Pill key={k} text={k} tone="grey" />
          ))}
        </View>
      </Card>
      <Segments
        items={[
          {
            key: 'pending',
            label: data ? `Waiting (${data.pending})` : 'Waiting',
          },
          { key: 'all', label: 'All' },
        ]}
        value={status}
        onChange={setStatus}
      />
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data.items.length === 0 ? (
        <EmptyCard
          icon="lock"
          text={
            status === 'pending' ? 'No request is waiting.' : 'No request yet.'
          }
        />
      ) : (
        data.items.map(r => <RequestCard key={r.id} request={r} />)
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 6 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  buttons: { flexDirection: 'row', gap: 10, marginTop: 6 },
  kinds: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  flex: { flex: 1 },
});
