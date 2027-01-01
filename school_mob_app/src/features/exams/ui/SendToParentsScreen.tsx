/**
 * Sending a class's results to the parent app, from the phone (the web's SendToParentsDialog; docs/exams.md "Send to parent app"). Since 2026-12-22 a parent
 * sees their child's marks and report card only once the school sends that child: every child with what is due on their fees, and the school (admin, principal
 * or whoever it gave the permission) picks whom to send. Send asks first (2026-12-31, the owner): the children with fees due are named there with a blank box
 * each, and only the ones ticked go too.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones, layout } from '@/core/theme/theme';
import { shortDay, todayInIndia } from '@/core/utils/dates';
import { rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { askFirst } from '@/shared/ui/askFirst';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '../api';
import {
  clearOf,
  noPaperLine,
  owingOf,
  type ReleaseChild,
  type ReleaseSheet,
} from '../model';
import { StudentTags, TaggedName } from '@/features/students/ui/StudentTags';

/** "Sent 22 Dec by Anita Rao", with what was due that day when it was sent anyway. */
const sentWords = (sent: NonNullable<ReleaseChild['sent']>) =>
  `Sent ${shortDay(todayInIndia(new Date(sent.at)))} by ${sent.by}${
    sent.withDues > 0 ? `, with ${rupees(sent.withDues)} due` : ''
  }`;

function Box({ on, off }: { on: boolean; off?: boolean }) {
  return (
    <View style={[styles.box, on && styles.boxOn, off && styles.boxOff]}>
      {on && <Icon name="check" size={14} color={colors.white} />}
    </View>
  );
}

function ChildRow({
  child,
  picked,
  canPick,
  canTakeBack,
  busy,
  onFlip,
  onTakeBack,
  seenByAll,
}: {
  child: ReleaseChild;
  picked: boolean;
  canPick: boolean;
  canTakeBack: boolean;
  busy: boolean;
  onFlip: () => void;
  onTakeBack: () => void;
  seenByAll: boolean;
}) {
  const due = child.fees.dueNow > 0;
  // A child with fees due has no box here: the window of Send asks about them by name.
  const asked = due && !child.sent;
  const tickable = canPick && !child.sent && !asked && !busy;
  return (
    <View style={styles.child}>
      <Pressable
        onPress={onFlip}
        disabled={!tickable}
        accessibilityRole={asked ? undefined : 'checkbox'}
        accessibilityState={
          asked ? undefined : { checked: picked, disabled: !tickable }
        }
        accessibilityLabel={asked ? undefined : `Send ${child.name}`}
        style={styles.childMain}
      >
        {child.sent ? (
          <View style={[styles.box, styles.boxDone]}>
            <Icon name="check" size={14} color={tones.green[0]} />
          </View>
        ) : asked ? (
          <View style={styles.noBox} />
        ) : (
          <Box on={picked} off={!canPick} />
        )}
        <View style={styles.flex}>
          <TaggedName id={child.id}>
            <AppText size={14} weight={600} numberOfLines={1}>
              {child.rollNumber !== null ? `${child.rollNumber}. ${child.name}` : child.name}
            </AppText>
          </TaggedName>
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {child.sent
              ? sentWords(child.sent)
              : seenByAll
              ? `${child.admissionNumber} · Seen by the parents`
              : child.marksChanged
              ? `${child.admissionNumber} · Marks changed, send again`
              : asked
              ? `${child.admissionNumber} · Asked when you send`
              : `${child.admissionNumber} · Not sent`}
          </AppText>
        </View>
        <Pill
          text={due ? `${rupees(child.fees.dueNow)} due` : child.fees.hasAccount ? 'No due' : 'No fees'}
          tone={due ? 'amber' : 'green'}
        />
      </Pressable>
      {child.sent && canTakeBack && (
        <AppButton
          title="Take back"
          icon="out"
          ghost
          disabled={busy}
          accessibilityLabel={`Take back ${child.name}`}
          onPress={onTakeBack}
        />
      )}
    </View>
  );
}

/** The word before the results go: how many children, and those with fees due by name, each with a box that starts blank. */
function AskSend({
  label,
  clear,
  owing,
  noPaper,
  busy,
  failed,
  onClose,
  onSend,
}: {
  label: string;
  /** The children with no due who were ticked in the list. */
  clear: string[];
  owing: ReleaseChild[];
  /** A subject whose paper was never made is not waited for: said here, before it is too late. */
  noPaper?: string[];
  busy: boolean;
  failed: string | null;
  onClose: () => void;
  onSend: (ids: string[], allowDues: boolean) => void;
}) {
  const [also, setAlso] = useState<ReadonlySet<string>>(new Set());
  const [missed, setMissed] = useState(false);
  const dues = owing.filter(c => also.has(c.id)).map(c => c.id);
  const ids = [...clear, ...dues];
  const every = dues.length === owing.length;
  const flip = (id: string) => {
    const next = new Set(also);
    if (!next.delete(id)) {
      next.add(id);
    }
    setAlso(next);
  };
  const problem =
    failed ??
    (missed && ids.length === 0 ? 'Tick at least one child to send.' : null);
  return (
    <SheetWindow
      title={`Send results of ${label}?`}
      onClose={() => !busy && onClose()}
      footer={
        <View style={styles.askFoot}>
          {!!problem && (
            <AppText
              size={13}
              weight={600}
              color={colors.danger}
              accessibilityRole="alert"
            >
              {problem}
            </AppText>
          )}
          <AppButton
            title={ids.length === 0 ? 'Send' : `Send ${ids.length}`}
            icon="send"
            loading={busy}
            disabled={busy}
            onPress={() =>
              ids.length === 0
                ? setMissed(true)
                : onSend(ids, dues.length > 0)
            }
          />
          <AppButton title="Cancel" ghost disabled={busy} onPress={onClose} />
        </View>
      }
    >
      {noPaper && <Note text={noPaperLine(noPaper)} />}
      <AppText size={14} color={colors.muted}>
        {ids.length === 0
          ? 'No child is chosen yet.'
          : `The marks and report card of ${
              ids.length === 1 ? '1 child' : `${ids.length} children`
            } will go to their parents' app.`}
      </AppText>
      {owing.length > 0 && (
        <>
          <View style={styles.dueHead}>
            <AppText size={14} weight={700} style={styles.flex}>
              {`Fees due: ${
                owing.length === 1 ? '1 child' : `${owing.length} children`
              }. Tick to send them too.`}
            </AppText>
            {owing.length > 1 && (
              <AppButton
                title={every ? 'Clear all' : 'Select all'}
                ghost
                disabled={busy}
                onPress={() =>
                  setAlso(new Set(every ? [] : owing.map(c => c.id)))
                }
              />
            )}
          </View>
          <View>
            {owing.map(c => (
              <Pressable
                key={c.id}
                onPress={() => flip(c.id)}
                disabled={busy}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: also.has(c.id), disabled: busy }}
                accessibilityLabel={`Send ${c.name}`}
                style={[styles.child, styles.childMain]}
              >
                <Box on={also.has(c.id)} />
                <AppText
                  size={14}
                  weight={600}
                  numberOfLines={1}
                  style={styles.flex}
                >
                  {c.name}
                </AppText>
                <StudentTags id={c.id} />
                <Pill text={`${rupees(c.fees.dueNow)} due`} tone="amber" />
              </Pressable>
            ))}
          </View>
        </>
      )}
    </SheetWindow>
  );
}

function Sheet({
  data,
  place,
  refreshing,
  onRefresh,
  onBack,
  onPreview,
  label,
}: {
  data: ReleaseSheet;
  place: { examId: string; classId: string; sectionId: string | null };
  refreshing: boolean;
  onRefresh: () => void;
  onBack: () => void;
  onPreview: () => void;
  label: string;
}) {
  const client = useQueryClient();
  // The children with no due are ticked to begin with: the usual case is one press.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clearOf(data.children)));
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // A child sent or taken back elsewhere (pulled down to read again) is no longer one to send.
  useEffect(() => {
    setPicked(now => new Set([...now].filter(id => data.children.some(c => c.id === id && !c.sent))));
  }, [data]);

  const unit = { classId: place.classId, sectionId: place.sectionId };
  const after = (sheet: ReleaseSheet) => {
    client.setQueryData(['page', 'release', place.examId, place.classId, place.sectionId], sheet);
    // The report cards row says how many are sent.
    void client.invalidateQueries({ queryKey: ['page'] });
  };
  const send = useMutation({
    mutationFn: (v: { ids: string[]; allowDues: boolean }) =>
      examsApi.sendToParents(place.examId, unit, v.ids, v.allowDues),
    onSuccess: (sheet, v) => {
      setAsking(false);
      after(sheet);
      showToast(
        `${v.ids.length === 1 ? '1 child is' : `${v.ids.length} children are`} sent to the parent app.`,
      );
      onBack();
    },
    onError: e => {
      setFailed(apiErrorMessage(e));
      // A fee may have fallen due meanwhile: the list is read again, so the child is asked about.
      onRefresh();
    },
  });
  const takeBack = useMutation({
    mutationFn: (child: ReleaseChild) =>
      examsApi.takeBackFromParents(place.examId, unit, [child.id]),
    onSuccess: (sheet, child) => {
      after(sheet);
      showToast(`${child.name} is taken back from the parent app.`);
    },
    onError: e => setFailed(apiErrorMessage(e)),
  });

  const busy = send.isPending || takeBack.isPending;
  const clear = clearOf(data.children);
  const owing = owingOf(data.children);
  // Nothing can be sent until every mark is in, nor while every parent already sees the class.
  const shut = !data.ready || data.everyoneSees;
  const sentCount = data.children.filter(c => c.sent).length;
  // Read from the list as it is now: a child whose fee fell due meanwhile is asked about, not sent.
  const chosen = clear.filter(id => picked.has(id));

  const flip = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setPicked(next);
  };

  const footer =
    data.children.length > 0 && !shut ? (
      <View style={styles.foot}>
        {!!failed && !asking && (
          <AppText size={13} weight={600} color={colors.danger} accessibilityRole="alert">
            {failed}
          </AppText>
        )}
        <AppButton
          title="Send to parent app"
          icon="send"
          disabled={busy || (chosen.length === 0 && owing.length === 0)}
          onPress={() => {
            setFailed(null);
            setAsking(true);
          }}
        />
      </View>
    ) : undefined;

  return (
    <PageScreen
      title="Send to parent app"
      sub={label}
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={footer}
    >
      <Card>
        <AppText size={14} weight={700}>
          {data.exam.name}
        </AppText>
        <AppText size={13} color={colors.muted}>
          {`Parents see their child's marks and report card only after you send it. ${sentCount} of ${data.children.length} sent so far.`}
        </AppText>
        {(data.ready || !!data.published) && (
          <AppButton title="Preview report cards" icon="file" ghost onPress={onPreview} />
        )}
      </Card>
      {data.everyoneSees && (
        <Note
          tone="blue"
          text="Every parent of this class already sees the report cards (they were published before children could be sent one by one). Take the class back from the Result page to choose child by child."
        />
      )}
      {!data.ready && (
        <Note
          text={`Marks still to come: ${data.waiting
            .map(w => `${w.subject} (${w.left} left)`)
            .join(', ')}. Children can be sent once every mark is in.`}
        />
      )}
      {/* With no foot (nothing to send) a take back that failed says so here. */}
      {failed && shut && (
        <AppText size={13} weight={600} color={colors.danger} accessibilityRole="alert">
          {failed}
        </AppText>
      )}
      {data.children.length === 0 ? (
        <EmptyCard icon="users" text="No student is in this class yet." />
      ) : (
        <>
          {!shut && clear.length > 1 && (
            <View style={styles.quick}>
              <AppButton
                title={chosen.length === clear.length ? 'Clear all' : 'Select all'}
                ghost
                disabled={busy}
                onPress={() => setPicked(new Set(chosen.length === clear.length ? [] : clear))}
              />
            </View>
          )}
          <Card style={styles.list}>
            {data.children.map(c => (
              <ChildRow
                key={c.id}
                child={c}
                picked={picked.has(c.id)}
                canPick={!shut}
                canTakeBack={!data.everyoneSees}
                busy={busy}
                seenByAll={data.everyoneSees}
                onFlip={() => flip(c.id)}
                onTakeBack={() =>
                  askFirst(
                    `The parents of ${c.name} will no longer see this result in the parent app.`,
                    'Yes, take back',
                    () => {
                      setFailed(null);
                      takeBack.mutate(c);
                    },
                    { danger: true },
                  )
                }
              />
            ))}
          </Card>
        </>
      )}
      {asking && (
        <AskSend
          label={label}
          clear={chosen}
          owing={owing}
          noPaper={data.noPaper}
          busy={send.isPending}
          failed={failed}
          onClose={() => {
            setAsking(false);
            setFailed(null);
          }}
          onSend={(ids, allowDues) => {
            setFailed(null);
            send.mutate({ ids, allowDues });
          }}
        />
      )}
    </PageScreen>
  );
}

export function SendToParentsScreen({
  examId,
  classId,
  sectionId,
  label,
  onBack,
  onPreview,
}: {
  examId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
  /** Opens the class's report cards, to check them before sending. */
  onPreview: () => void;
}) {
  const place = { examId, classId, sectionId };
  const query = useQuery({
    queryKey: ['page', 'release', examId, classId, sectionId],
    queryFn: () => examsApi.release(examId, { classId, sectionId }),
    // Always read afresh: the website may have sent children since.
    refetchOnMount: 'always',
  });
  if (query.data) {
    return (
      <Sheet
        data={query.data}
        place={place}
        label={label}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
        onBack={onBack}
        onPreview={onPreview}
      />
    );
  }
  return (
    <PageScreen title="Send to parent app" sub={label} onBack={onBack}>
      {query.isPending ? (
        <Skeleton />
      ) : (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { gap: 0, paddingVertical: 4 },
  quick: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  child: {
    gap: 6,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  childMain: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  noBox: { width: 24 },
  askFoot: { gap: 8 },
  dueHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  boxOn: { backgroundColor: colors.navy, borderColor: colors.navy },
  boxOff: { opacity: 0.4 },
  boxDone: { borderColor: tones.green[1], backgroundColor: tones.green[1] },
  foot: {
    gap: 10,
    paddingHorizontal: layout.side,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
});
