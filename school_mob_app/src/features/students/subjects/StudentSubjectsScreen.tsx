/**
 * Student subjects on the phone (the web's StudentSubjectsDialog; docs/exams.md "Who takes which subject"): which child of a class takes which
 * subject. A phone has no room for the web's table, so one subject is looked at at a time: the chips on top are the class's choices ("Third
 * language") and the subjects only some children may take; under the chosen one, a dropdown (a choice) or a tick (a subject) per child. What is
 * changed is kept across the chips and sent together with Save. The server says who may change it (`canWrite`); anyone else only reads.
 */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones, layout } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { ClassChips } from '@/shared/ui/filters';
import { ChoiceField } from '@/shared/ui/forms';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import {
  changedOf,
  groupOptions,
  groupValue,
  NOT_CHOSEN,
  saidOf,
  splitSubjects,
  subjectChoicesApi,
  takesSingle,
  withGroup,
  withSingle,
  type ChoiceStudent,
  type Said,
  type SubjectChoices,
} from './model';
import { TaggedName } from '@/features/students/ui/StudentTags';

const keyOf = (classId: string, sectionId: string | null) => [
  'page',
  'subject-choices',
  classId,
  sectionId,
];

/** "3. Asha Verma", or the name alone when the child has no roll number. */
const childName = (c: ChoiceStudent) =>
  c.rollNumber !== null ? `${c.rollNumber}. ${c.name}` : c.name;

function Choices({
  data,
  label,
  onBack,
  refreshing,
  onRefresh,
}: {
  data: SubjectChoices;
  label: string;
  onBack: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Record<string, Said>>({});
  const [failed, setFailed] = useState<string | null>(null);
  const { groups, single } = useMemo(() => splitSubjects(data.subjects), [data.subjects]);
  const said = (c: ChoiceStudent) => draft[c.id] ?? saidOf(c);
  const changed = changedOf(data.students, draft);

  // Opens on the first choice, else on a subject somebody already does not take, else on nothing (a hint says what to do).
  const chips = [
    ...groups.map(g => ({ id: `g:${g.name}`, name: g.name })),
    ...single.map(s => ({ id: `s:${s.id}`, name: s.name })),
  ];
  const firstDiffering = single.find(s => data.students.some(c => c.notTaking.includes(s.id)));
  const [lens, setLens] = useState<string | null>(
    groups[0] ? `g:${groups[0].name}` : firstDiffering ? `s:${firstDiffering.id}` : null,
  );
  const group = groups.find(g => `g:${g.name}` === lens) ?? null;
  const subject = single.find(s => `s:${s.id}` === lens) ?? null;

  const save = useMutation({
    mutationFn: () =>
      subjectChoicesApi.save({ classId: data.classId, sectionId: data.sectionId }, changed),
    onSuccess: saved => {
      client.setQueryData(keyOf(data.classId, data.sectionId), saved);
      // Marks sheets, report cards and results follow who takes what.
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(`Subjects of ${label} are saved.`);
      onBack();
    },
    onError: e => setFailed(apiErrorMessage(e)),
  });

  const put = (next: Record<string, Said>) => {
    setDraft(all => ({ ...all, ...next }));
    setFailed(null);
  };
  const busy = save.isPending;
  const writes = data.canWrite && !busy;

  const empty =
    data.subjects.length === 0
      ? "Set what this class studies first, on its Timetable & teachers page on the website."
      : data.students.length === 0
      ? 'No student is in this class yet.'
      : null;

  const footer =
    data.canWrite && changed.length > 0 ? (
      <View style={styles.foot}>
        {failed ? (
          <AppText size={13} weight={600} color={colors.danger} accessibilityRole="alert">
            {failed}
          </AppText>
        ) : (
          <AppText size={12.5} color={colors.muted}>
            {`${changed.length} ${changed.length === 1 ? 'child' : 'children'} changed`}
          </AppText>
        )}
        <View style={styles.footButtons}>
          <View style={styles.flex}>
            <AppButton
              title="Cancel"
              ghost
              disabled={busy}
              onPress={() => {
                setDraft({});
                setFailed(null);
              }}
            />
          </View>
          <View style={styles.flex}>
            <AppButton title="Save" icon="check" loading={busy} onPress={() => save.mutate()} />
          </View>
        </View>
      </View>
    ) : undefined;

  return (
    <PageScreen
      title="Student subjects"
      sub={label}
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={footer}
    >
      {empty ? (
        <EmptyCard icon="book" text={empty} />
      ) : (
        <>
          <Card>
            <AppText size={13} color={colors.muted}>
              Every child takes every subject of the class unless said here. Marks already entered are never removed.
            </AppText>
          </Card>
          {!data.canWrite && (
            <Note tone="blue" icon="eye" text="Only the school or the class teacher changes these. You can read them." />
          )}
          <ClassChips allLabel={null} classes={chips} value={lens} onChange={setLens} />
          {group ? (
            <>
              <AppText size={12.5} color={colors.muted}>
                {`${
                  data.students.filter(c => groupValue(said(c), group.members) === NOT_CHOSEN).length
                } of ${data.students.length} not chosen yet`}
              </AppText>
              {data.canWrite && (
                // Fills only the children whose choice is still open: a choice already made is never changed from here.
                <ChoiceField
                  label={`Set the rest to (${group.name})`}
                  placeholder="Choose for those not chosen"
                  value=""
                  options={group.members.map(m => ({ id: m.id, label: m.name }))}
                  onChange={value =>
                    put(
                      Object.fromEntries(
                        data.students
                          .filter(c => groupValue(said(c), group.members) === NOT_CHOSEN)
                          .map(c => [c.id, withGroup(said(c), group.members, value)]),
                      ),
                    )
                  }
                />
              )}
              <Card style={styles.list}>
                {data.students.map(c => {
                  const value = groupValue(said(c), group.members);
                  const words = groupOptions(group).find(o => o.id === value)?.label ?? '';
                  return (
                    <View key={c.id} style={styles.child}>
                      {writes ? (
                        <ChoiceField
                          label={childName(c)}
                          value={value}
                          options={groupOptions(group)}
                          onChange={v => put({ [c.id]: withGroup(said(c), group.members, v) })}
                        />
                      ) : (
                        <View style={styles.readRow}>
                          <AppText size={14} weight={600} style={styles.flex} numberOfLines={1}>
                            {childName(c)}
                          </AppText>
                          <Pill text={words} tone={value === NOT_CHOSEN ? 'amber' : 'blue'} />
                        </View>
                      )}
                    </View>
                  );
                })}
              </Card>
            </>
          ) : subject ? (
            <>
              <AppText size={12.5} color={colors.muted}>
                {`${data.students.filter(c => takesSingle(said(c), subject.id)).length} of ${
                  data.students.length
                } take ${subject.name}`}
              </AppText>
              {data.canWrite && (
                <View style={styles.quick}>
                  <AppButton
                    title="All"
                    ghost
                    disabled={busy}
                    accessibilityLabel={`Everyone takes ${subject.name}`}
                    onPress={() =>
                      put(Object.fromEntries(data.students.map(c => [c.id, withSingle(said(c), subject.id, true)])))
                    }
                  />
                  <AppButton
                    title="None"
                    ghost
                    disabled={busy}
                    accessibilityLabel={`Nobody takes ${subject.name}`}
                    onPress={() =>
                      put(Object.fromEntries(data.students.map(c => [c.id, withSingle(said(c), subject.id, false)])))
                    }
                  />
                </View>
              )}
              <Card style={styles.list}>
                {data.students.map(c => {
                  const on = takesSingle(said(c), subject.id);
                  return (
                    <Pressable
                      key={c.id}
                      onPress={() => put({ [c.id]: withSingle(said(c), subject.id, !on) })}
                      disabled={!writes}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on, disabled: !writes }}
                      accessibilityLabel={`${c.name} takes ${subject.name}`}
                      style={[styles.child, styles.readRow]}
                    >
                      <View style={[styles.box, on && styles.boxOn, !data.canWrite && styles.boxOff]}>
                        {on && <Icon name="check" size={14} color={colors.white} />}
                      </View>
                      <View style={styles.flex}>
                        <TaggedName id={c.id}>
                          <AppText size={14} weight={600} numberOfLines={1}>
                            {childName(c)}
                          </AppText>
                        </TaggedName>
                        <AppText size={12} color={colors.muted} numberOfLines={1}>
                          {c.admissionNumber}
                        </AppText>
                      </View>
                      <AppText size={12.5} weight={700} color={on ? tones.green[0] : colors.muted}>
                        {on ? 'Takes' : 'Does not take'}
                      </AppText>
                    </Pressable>
                  );
                })}
              </Card>
            </>
          ) : (
            <EmptyCard
              icon="book"
              text={
                chips.length > 0
                  ? 'Everyone takes every subject. Pick above a subject only some children take.'
                  : 'Everyone takes every subject.'
              }
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

export function StudentSubjectsScreen({
  classId,
  sectionId,
  label,
  onBack,
}: {
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: keyOf(classId, sectionId),
    queryFn: () => subjectChoicesApi.get({ classId, sectionId }),
    // Always read afresh: the website may have changed them.
    refetchOnMount: 'always',
  });
  if (query.data) {
    return (
      <Choices
        // Read again (pulled down, or a live change): only the children changed here keep what was typed; the rest show the server's answer.
        data={query.data}
        label={label}
        onBack={onBack}
        refreshing={query.isRefetching}
        onRefresh={() => void query.refetch()}
      />
    );
  }
  return (
    <PageScreen title="Student subjects" sub={label} onBack={onBack}>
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
  child: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  readRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  quick: { flexDirection: 'row', gap: 8 },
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
  boxOff: { opacity: 0.5 },
  foot: {
    gap: 10,
    paddingHorizontal: layout.side,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: colors.page,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  footButtons: { flexDirection: 'row', gap: 10 },
});
