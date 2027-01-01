/** What was reported in chat, for the admin and the principal: the ones that wait first. A press on a name opens the chat with them. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { chatDay, chatTime } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import type { ChatReport, ChatReportAction, ChatReportPerson } from '../model';
import { useActOnReport, useChatReports } from '../safety';

const when = (iso: string) => `${chatDay(iso)}, ${chatTime(iso)}`;

/** " (Parent of Asha Verma, Class 5A)": no brackets inside the brackets. */
const roleOf = ({ roleLabel }: ChatReportPerson) =>
  ` (${roleLabel.replace(/ \((.+?)\)/g, ', $1')})`;

interface Act {
  action: ChatReportAction;
  label: string;
  /** What is said once it is done. */
  done: string;
}

/** What can be done about a report now. */
function actsOf(report: ChatReport): Act[] {
  const { who, message, removed, stopped, canStop, doneAt } = report;
  const acts: Act[] = [];
  if (message) {
    acts.push(
      removed
        ? {
            action: 'restore',
            label: 'Put the message back',
            done: 'The message is back.',
          }
        : {
            action: 'remove',
            label: 'Remove the message',
            done: 'The message is removed for both of them.',
          },
    );
  }
  if (canStop) {
    acts.push(
      stopped
        ? {
            action: 'allow',
            label: 'Allow their chat',
            done: `${who.name} can chat again.`,
          }
        : {
            action: 'stop',
            label: 'Stop their chat',
            done: `${who.name} can now write only to the admin and the principal.`,
          },
    );
  }
  if (!doneAt) {
    acts.push({
      action: 'close',
      label: 'Nothing to do',
      done: 'The report is closed.',
    });
  }
  return acts;
}

/** A name in the sentence; a press opens the chat with them. */
function Name({ person }: { person: ChatReportPerson }) {
  const me = useUser().id;
  const navigation = useRootNavigation();
  const { userId, name, roleLabel } = person;
  if (userId === me) {
    return (
      <AppText size={14} weight={700}>
        You
      </AppText>
    );
  }
  if (!roleLabel) {
    return (
      <AppText size={14} weight={700}>
        {name}
      </AppText>
    );
  }
  return (
    <>
      <AppText
        size={14}
        weight={700}
        color={colors.link}
        accessibilityRole="link"
        onPress={() => navigation.navigate('ChatThread', { userId, name })}
      >
        {name}
      </AppText>
      {roleOf(person)}
    </>
  );
}

function ReportCard({ report }: { report: ChatReport }) {
  const act = useActOnReport(report.id);
  const { by, who, reason, note, message, at, doneAt, doneBy } = report;
  const run = ({ action, done }: Act) =>
    act.mutate(action, {
      onSuccess: () => showToast(done),
      onError: e => showToast(apiErrorMessage(e), true),
    });
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <Pill text={reason} tone={doneAt ? 'grey' : 'red'} />
        <AppText size={11.5} color={colors.muted}>
          {when(at)}
        </AppText>
      </View>
      <AppText size={14}>
        <Name person={by} />
        {message ? ' reported a message from ' : ' reported '}
        <Name person={who} />
      </AppText>
      {message && (
        <View style={styles.quote}>
          <AppText size={13.5} selectable>
            {message.text}
          </AppText>
          <AppText size={11.5} color={colors.muted}>
            {`Written: ${when(message.at)}`}
          </AppText>
        </View>
      )}
      {note && <AppText size={13.5}>{`They added: ${note}`}</AppText>}
      {doneAt && (
        <AppText size={12} weight={600} color={colors.muted}>
          {[
            `Looked at by ${doneBy ?? 'the school'}, ${when(doneAt)}`,
            report.removed && 'Message removed',
            report.stopped && 'Chat stopped',
          ]
            .filter(Boolean)
            .join(' · ')}
        </AppText>
      )}
      {actsOf(report).map(one => (
        <AppButton
          key={one.action}
          title={one.label}
          ghost
          loading={act.isPending && act.variables === one.action}
          disabled={act.isPending}
          onPress={() => run(one)}
        />
      ))}
    </Card>
  );
}

export function ChatReportsScreen({ onBack }: { onBack: () => void }) {
  const query = useChatReports();
  return (
    <PageScreen
      title="Reports"
      sub="Messages and people somebody reported"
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
      ) : query.data.length === 0 ? (
        <EmptyCard icon="flag" text="Nothing is reported." />
      ) : (
        query.data.map(report => <ReportCard key={report.id} report={report} />)
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 16 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  quote: {
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    backgroundColor: colors.page,
  },
});
