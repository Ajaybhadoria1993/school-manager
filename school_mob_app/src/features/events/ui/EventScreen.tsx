/**
 * One event (docs/events.md): what it is, the money that came in, its children (who paid, who owes, who said yes or no) and its receipts.
 * Take money (events.collect) and Yes / No for an event children choose; Change and Take off for events.manage. All children are read once and
 * filtered on the phone.
 */
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, authedApi } from '@/core/network/apiClient';
import { useSession, useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { PaperButtons } from '@/features/accounts/ui/PaperButtons';
import { askReason } from '@/features/accounts/asks';
import { dot, fullDay, rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AskWindow, type AskSpec } from '@/shared/ui/AskWindow';
import { ClassChips, SearchBox, Segments } from '@/shared/ui/filters';
import { Card, IconTile, ListRow, Pill, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { eventKeys, eventsApi } from '../api';
import {
  ROW_LOOK,
  canTakeFrom,
  eventDays,
  forWhom,
  modeName,
  moneyWords,
  owes,
  pickChildren,
  showChoices,
  type EventShow,
  type EventStudent,
  type SchoolEvent,
} from '../model';
import { TaggedName } from '@/features/students/ui/StudentTags';

export interface TakeMoney {
  eventId: string;
  title: string;
  studentId: string;
  name: string;
  owed: number;
  mobile: string | null;
}

type Tab = 'children' | 'receipts';
/** A whole school is many children: the first ones show, the search and the class find the rest. */
const SHOWN = 60;

export function EventScreen({
  id,
  onBack,
  onChange,
  onTake,
}: {
  id: string;
  onBack: () => void;
  onChange: (id: string) => void;
  onTake: (p: TakeMoney) => void;
}) {
  const user = useUser();
  const client = useQueryClient();
  const event = useQuery({
    queryKey: eventKeys.one(id),
    queryFn: () => eventsApi.one(id),
  });
  const [tab, setTab] = useState<Tab>('children');
  const manages = canOnSchool(user, 'events.manage');
  const e = event.data;

  const remove = useMutation({
    mutationFn: () => eventsApi.remove(id),
    onSuccess: () => {
      showToast('Event taken off.');
      void client.invalidateQueries({ queryKey: ['events'] });
      void client.invalidateQueries({ queryKey: ['calendar'] });
      onBack();
    },
    onError: err => showToast(apiErrorMessage(err), true),
  });

  const askRemove = () =>
    Alert.alert(
      `Take off ${e?.title ?? 'this event'}?`,
      'It goes from the events and the calendar.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Take off',
          style: 'destructive',
          onPress: () => remove.mutate(),
        },
      ],
    );

  return (
    <PageScreen
      title={e?.title ?? 'Event'}
      sub={e ? eventDays(e) : undefined}
      onBack={onBack}
      refreshing={event.isRefetching}
      onRefresh={() => void client.invalidateQueries({ queryKey: ['events'] })}
    >
      {event.isPending ? (
        <Skeleton height={160} />
      ) : !e ? (
        <ErrorCard error={event.error} onRetry={() => void event.refetch()} />
      ) : (
        <>
          <Card style={styles.card}>
            <AppText size={13} color={colors.muted}>
              {forWhom(e)}
            </AppText>
            <AppText size={14} weight={700}>
              {moneyWords(e)}
              {e.charge?.dueDate
                ? ` · Pay by ${fullDay(e.charge.dueDate)}`
                : ''}
            </AppText>
            {e.note ? <AppText size={13}>{e.note}</AppText> : null}
            {manages && (
              <View style={styles.buttons}>
                <View style={styles.flex}>
                  <AppButton
                    title="Change"
                    icon="pencil"
                    ghost
                    onPress={() => onChange(e.id)}
                  />
                </View>
                {e.figures.collected === 0 && (
                  <View style={styles.flex}>
                    <AppButton
                      title="Take off"
                      icon="close"
                      ghost
                      loading={remove.isPending}
                      onPress={askRemove}
                    />
                  </View>
                )}
              </View>
            )}
          </Card>
          <Figures event={e} />
          {e.charge && (
            <Segments
              items={[
                { key: 'children', label: 'Children' },
                { key: 'receipts', label: 'Receipts' },
              ]}
              value={tab}
              onChange={setTab}
            />
          )}
          {tab === 'receipts' && e.charge ? (
            <Receipts id={e.id} />
          ) : (
            <Children event={e} onTake={onTake} />
          )}
        </>
      )}
    </PageScreen>
  );
}

function Figures({ event: e }: { event: SchoolEvent }) {
  const f = e.figures;
  if (e.charge) {
    return (
      <Stats
        items={[
          { value: rupees(f.collected), label: 'Collected', tone: 'green' },
          { value: rupees(f.left), label: 'Still to collect', tone: 'amber' },
          {
            value: `${f.paid}/${f.paid + f.part + f.due}`,
            label: 'Paid',
            tone: 'blue',
          },
        ]}
      />
    );
  }
  return (
    <Stats
      items={
        e.participation === 'optional'
          ? [
              { value: f.joining, label: 'Joining', tone: 'green' },
              { value: f.notJoining, label: 'Not joining', tone: 'grey' },
              { value: f.notAsked, label: 'Not asked', tone: 'sky' },
            ]
          : [{ value: f.students, label: 'Children' }]
      }
    />
  );
}

function Children({
  event: e,
  onTake,
}: {
  event: SchoolEvent;
  onTake: (p: TakeMoney) => void;
}) {
  const user = useUser();
  const client = useQueryClient();
  const collects = canOnSchool(user, 'events.collect', 'events.manage');
  const rows = useQuery({
    queryKey: eventKeys.children(e.id),
    queryFn: () => eventsApi.children(e.id),
  });
  const [show, setShow] = useState<EventShow>('all');
  const [classId, setClassId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const choose = useMutation({
    mutationFn: (p: { studentId: string; joining: boolean }) =>
      eventsApi.choose(e.id, p.studentId, p.joining),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['events'] }),
    onError: err => showToast(apiErrorMessage(err), true),
  });

  if (rows.isPending) return <Skeleton height={200} />;
  if (!rows.data)
    return <ErrorCard error={rows.error} onRetry={() => void rows.refetch()} />;

  const classes = [
    ...new Map(
      rows.data.map(r => [r.classId, { id: r.classId, name: r.classLabel }]),
    ).values(),
  ];
  const shown = pickChildren(rows.data, show, classId, search);
  const chips = showChoices(e);

  return (
    <>
      <SearchBox
        value={search}
        onChange={setSearch}
        placeholder="Search a child"
      />
      {chips.length > 1 && (
        <ClassChips
          classes={chips.map(c => ({ id: c.id, name: c.label }))}
          value={show}
          allLabel={null}
          onChange={v => setShow((v ?? 'all') as EventShow)}
        />
      )}
      {classes.length > 1 && (
        <ClassChips classes={classes} value={classId} onChange={setClassId} />
      )}
      {shown.length === 0 ? (
        <EmptyCard icon="users" text="No child here." />
      ) : (
        shown.slice(0, SHOWN).map(r => (
          <ChildRow
            key={r.studentId}
            row={r}
            event={e}
            collects={collects}
            busy={
              choose.isPending && choose.variables?.studentId === r.studentId
            }
            onChoose={joining =>
              choose.mutate({ studentId: r.studentId, joining })
            }
            onTake={() =>
              onTake({
                eventId: e.id,
                title: e.title,
                studentId: r.studentId,
                name: r.name,
                owed: owes(r, e),
                mobile: r.guardian?.mobile ?? null,
              })
            }
          />
        ))
      )}
      {shown.length > SHOWN && (
        <AppText size={12} color={colors.muted} style={styles.more}>
          {`${SHOWN} of ${shown.length} shown. Search or pick a class for the rest.`}
        </AppText>
      )}
    </>
  );
}

function ChildRow({
  row: r,
  event: e,
  collects,
  busy,
  onChoose,
  onTake,
}: {
  row: EventStudent;
  event: SchoolEvent;
  collects: boolean;
  busy: boolean;
  onChoose: (joining: boolean) => void;
  onTake: () => void;
}) {
  const look = ROW_LOOK[r.status];
  const money = e.charge
    ? r.paid > 0
      ? `Paid ${rupees(r.paid)}${r.due > 0 ? ` · ${rupees(r.due)} to pay` : ''}`
      : r.status === 'not_joining'
      ? null
      : `${rupees(owes(r, e))} to pay`
    : null;
  const optional = e.participation === 'optional';
  return (
    <Card style={styles.row}>
      <View style={styles.head}>
        <View style={styles.flex}>
          <TaggedName id={r.studentId}>
            <AppText size={14} weight={700} numberOfLines={1}>
              {r.name}
            </AppText>
          </TaggedName>
          <AppText size={12} color={colors.muted} numberOfLines={1}>
            {dot(r.classLabel, r.admissionNumber, r.left && 'Left')}
          </AppText>
          {money ? (
            <AppText size={12.5} weight={600}>
              {money}
            </AppText>
          ) : null}
        </View>
        <Pill text={look.label} tone={look.tone} />
      </View>
      {collects && (optional || canTakeFrom(r, e)) && (
        <View style={styles.buttons}>
          {optional && r.choice !== 'yes' && (
            <View style={styles.flex}>
              <AppButton
                title="Yes"
                ghost
                disabled={busy}
                accessibilityLabel={`${r.name} is joining`}
                onPress={() => onChoose(true)}
              />
            </View>
          )}
          {optional && r.choice !== 'no' && r.paid === 0 && (
            <View style={styles.flex}>
              <AppButton
                title="No"
                ghost
                disabled={busy}
                accessibilityLabel={`${r.name} is not joining`}
                onPress={() => onChoose(false)}
              />
            </View>
          )}
          {canTakeFrom(r, e) && (
            <View style={styles.flex}>
              <AppButton
                title={`Take ${rupees(owes(r, e))}`}
                icon="rupee"
                accessibilityLabel={`Take money from ${r.name}`}
                onPress={onTake}
              />
            </View>
          )}
        </View>
      )}
    </Card>
  );
}

/** The receipts of an event, each with its Download; one written wrongly is cancelled with a reason (events.manage), as on the website. */
function Receipts({ id }: { id: string }) {
  const user = useSession(s => s.user);
  const manages = !!user && canOnSchool(user, 'events.manage');
  const client = useQueryClient();
  const [asking, setAsking] = useState<AskSpec | null>(null);
  const receipts = useQuery({
    queryKey: eventKeys.receipts(id),
    queryFn: () => eventsApi.receipts(id),
  });
  if (receipts.isPending) return <Skeleton height={160} />;
  if (!receipts.data)
    return (
      <ErrorCard
        error={receipts.error}
        onRetry={() => void receipts.refetch()}
      />
    );
  if (receipts.data.length === 0)
    return <EmptyCard icon="file" text="No money taken yet." />;
  return (
    <>
      {receipts.data.map(r => (
        <View key={r.id} style={styles.receipt}>
          <ListRow
            lead={
              <IconTile
                icon="file"
                tone={r.status === 'cancelled' ? 'grey' : 'green'}
              />
            }
            title={`${r.number} · ${rupees(r.amount)}`}
            sub={
              r.cancelled
                ? dot(r.studentName, `Cancelled: ${r.cancelled.reason}`)
                : dot(
                    r.studentName,
                    fullDay(r.paidOn),
                    modeName(r.mode),
                    r.reference,
                  )
            }
            right={
              r.status === 'cancelled' ? (
                <Pill text="Cancelled" tone="grey" />
              ) : undefined
            }
          />
          <PaperButtons
            paper={{ kind: 'event-receipt', id: r.id, number: r.number }}
          >
            {manages && r.status !== 'cancelled' ? (
              <AppButton
                title="Cancel receipt"
                ghost
                accessibilityLabel={`Cancel receipt ${r.number}`}
                onPress={() =>
                  setAsking(
                    askReason({
                      title: `Cancel receipt ${r.number}?`,
                      note: `${rupees(r.amount)} of ${
                        r.studentName
                      } is to be paid again. The receipt stays, marked cancelled.`,
                      label: 'Why',
                      missing: 'Write the reason',
                      save: 'Cancel receipt',
                      keep: 'Keep it',
                      done: 'Receipt cancelled',
                      send: reason =>
                        authedApi.post(
                          `/school-events/${id}/receipts/${r.id}/cancel`,
                          {
                            reason,
                          },
                        ),
                    }),
                  )
                }
              />
            ) : null}
          </PaperButtons>
        </View>
      ))}
      {asking && (
        <AskWindow
          spec={asking}
          onClose={() => setAsking(null)}
          onDone={() => void client.invalidateQueries({ queryKey: ['events'] })}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8 },
  receipt: { gap: 6 },
  row: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  flex: { flex: 1, gap: 2 },
  buttons: { flexDirection: 'row', gap: 8 },
  more: { textAlign: 'center' },
});
