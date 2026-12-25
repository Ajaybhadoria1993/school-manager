/**
 * Sending a class's results to the parent app, from the phone (the web's SendToParentsDialog; docs/exams.md "Send to parent app"). Since 2026-12-22 a parent
 * sees their child's marks and report card only once the school sends that child: every child with what is due on their fees, and the school (admin or
 * principal; the server refuses anyone else) picks whom to send. A child with fees due goes only when the school ticks that it decided so.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones, layout } from '@/core/theme/theme';
import { shortDay, todayInIndia } from '@/core/utils/dates';
import { rupees } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { ToggleRow } from '@/shared/ui/forms';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '../api';
import {
  clearOf,
  owingIn,
  unsentOf,
  type ReleaseChild,
  type ReleaseSheet,
} from '../model';

/** "Sent 22 Dec by Anita Rao", with what was due that day when it was sent anyway. */
const sentWords = (sent: NonNullable<ReleaseChild['sent']>) =>
  `Sent ${shortDay(todayInIndia(new Date(sent.at)))} by ${sent.by}${
    sent.withDues > 0 ? `, with ${rupees(sent.withDues)} due` : ''
  }`;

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
  const tickable = canPick && !child.sent && !busy;
  return (
    <View style={styles.child}>
      <Pressable
        onPress={onFlip}
        disabled={!tickable}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: picked, disabled: !tickable }}
        accessibilityLabel={`Send ${child.name}`}
        style={styles.childMain}
      >
        {child.sent ? (
          <View style={[styles.box, styles.boxDone]}>
            <Icon name="check" size={14} color={tones.green[0]} />
          </View>
        ) : (
          <View
            style={[
              styles.box,
              picked && styles.boxOn,
              !canPick && styles.boxOff,
            ]}
          >
            {picked && <Icon name="check" size={14} color={colors.white} />}
          </View>
        )}
        <View style={styles.flex}>
          <AppText size={14} weight={600} numberOfLines={1}>
            {child.rollNumber !== null ? `${child.rollNumber}. ${child.name}` : child.name}
          </AppText>
          <AppText size={12} color={colors.muted} numberOfLines={2}>
            {child.sent
              ? sentWords(child.sent)
              : seenByAll
              ? `${child.admissionNumber} · Seen by the parents`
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

function Sheet({
  data,
  place,
  refreshing,
  onRefresh,
  onBack,
  label,
}: {
  data: ReleaseSheet;
  place: { examId: string; classId: string; sectionId: string | null };
  refreshing: boolean;
  onRefresh: () => void;
  onBack: () => void;
  label: string;
}) {
  const client = useQueryClient();
  // The children with no due are ticked to begin with: the usual case is one press.
  const [picked, setPicked] = useState<Set<string>>(() => new Set(clearOf(data.children)));
  const [anyway, setAnyway] = useState(false);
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
      after(sheet);
      showToast(
        `${v.ids.length === 1 ? '1 child is' : `${v.ids.length} children are`} sent to the parent app.`,
      );
      onBack();
    },
    onError: e => setFailed(apiErrorMessage(e)),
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
  const owing = owingIn(data.children, picked);
  // Nothing can be sent until every mark is in, nor while every parent already sees the class.
  const shut = !data.ready || data.everyoneSees;
  const sentCount = data.children.filter(c => c.sent).length;
  const toSend = data.children.filter(c => picked.has(c.id) && !c.sent);

  const choose = (ids: string[]) => {
    setPicked(new Set(ids));
    setAnyway(false);
    setFailed(null);
  };
  const flip = (id: string) => {
    const next = new Set(picked);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    choose([...next]);
  };

  const footer =
    data.children.length > 0 && !shut ? (
      <View style={styles.foot}>
        {failed ? (
          <AppText size={13} weight={600} color={colors.danger} accessibilityRole="alert">
            {failed}
          </AppText>
        ) : owing.length > 0 ? (
          <ToggleRow
            label={`Fees are due for ${owing.length} of the children ticked. I decide to send them anyway.`}
            value={anyway}
            onChange={setAnyway}
          />
        ) : null}
        <AppButton
          title={toSend.length === 0 ? 'Send' : `Send ${toSend.length} to parent app`}
          icon="send"
          loading={send.isPending}
          disabled={busy || toSend.length === 0 || (owing.length > 0 && !anyway)}
          onPress={() => {
            setFailed(null);
            send.mutate({ ids: toSend.map(c => c.id), allowDues: owing.length > 0 && anyway });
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
          {!shut && (
            <View style={styles.quick}>
              <AppButton title="No due" ghost disabled={busy} onPress={() => choose(clearOf(data.children))} accessibilityLabel="Select children with no due" />
              <AppButton title="All not sent" ghost disabled={busy} onPress={() => choose(unsentOf(data.children))} accessibilityLabel="Select everyone not sent" />
              <AppButton title="Clear" ghost disabled={busy} onPress={() => choose([])} />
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
                onTakeBack={() => {
                  setFailed(null);
                  takeBack.mutate(c);
                }}
              />
            ))}
          </Card>
        </>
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
}: {
  examId: string;
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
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
