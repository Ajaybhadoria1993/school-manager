/**
 * Attendance > Paid leave on the phone (the web's pages/attendance/PaidLeave.tsx): the school's own rule for the leave it pays. Teachers and staff (a
 * role may have its own) get days a year and, when the school wants, the most one month pays; one person may get extra days; and a half day costs
 * what the school says. Each teacher's and staff member's attendance then says how much of their leave was paid. Changed with Save.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, font, tones, layout } from '@/core/theme/theme';
import { STAFF_ROLES } from '@/features/staff/add/model';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { ChoiceField, ToggleRow } from '@/shared/ui/forms';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { Card, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import {
  BAD_DRAFT,
  draftOf,
  gives,
  HALF_DAY_CUTS,
  inputOf,
  MAX_MONTH,
  MAX_YEAR,
  paidLeaveApi,
  stepDays,
  type Draft,
  type PaidLeaveRule,
} from '../paidLeave';

const KEY = ['page', 'paid-leave'];

/** A number of days with a minus and a plus beside it. A box that may be empty says what empty means ("No limit"). */
function Days({
  label,
  value,
  onChange,
  max,
  empty,
}: {
  label: string;
  value: string;
  onChange: (next: string) => void;
  max: number;
  empty?: string;
}) {
  const n = value === '' ? null : Number(value);
  return (
    <View style={styles.days}>
      <AppText size={12.5} weight={700}>
        {label}
      </AppText>
      <View style={styles.stepper}>
        <Pressable
          onPress={() => onChange(stepDays(value, -1, max))}
          disabled={n === null || n <= 0}
          accessibilityRole="button"
          accessibilityLabel={`Fewer ${label.toLowerCase()}`}
          style={[styles.step, (n === null || n <= 0) && styles.stepOff]}
        >
          <AppText size={20} weight={700} color={colors.navy}>
            −
          </AppText>
        </Pressable>
        <TextInput
          value={value}
          onChangeText={t => onChange(t.replace(/[^\d]/g, ''))}
          keyboardType="number-pad"
          maxLength={3}
          placeholder={empty}
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
          style={styles.number}
        />
        <Pressable
          onPress={() => onChange(stepDays(value, 1, max))}
          disabled={n !== null && n >= max}
          accessibilityRole="button"
          accessibilityLabel={`More ${label.toLowerCase()}`}
          style={[styles.step, n !== null && n >= max && styles.stepOff]}
        >
          <AppText size={20} weight={700} color={colors.navy}>
            +
          </AppText>
        </Pressable>
      </View>
    </View>
  );
}

/** One part of the rule: its icon, name and a line of what it gives, then its boxes. */
function Section({
  icon,
  title,
  summary,
  children,
}: {
  icon: IconName;
  title: string;
  summary?: string;
  children: React.ReactNode;
}) {
  return (
    <Card style={styles.section}>
      <View style={styles.sectionHead}>
        <View style={styles.sectionIcon}>
          <Icon name={icon} size={18} color={tones.blue[0]} />
        </View>
        <AppText size={15} weight={800} style={styles.flex}>
          {title}
        </AppText>
        {summary ? <Pill text={summary} tone="blue" /> : null}
      </View>
      {children}
    </Card>
  );
}

function RemoveButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={styles.remove}
    >
      <Icon name="close" size={16} color={colors.danger} />
      <AppText size={12.5} weight={700} color={colors.danger}>
        Remove
      </AppText>
    </Pressable>
  );
}

/** The boxes as typed, what Save sends, and the foot with Cancel and Save. */
function usePaidLeaveForm(rule: PaidLeaveRule) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft>(() => draftOf(rule));
  const [problem, setProblem] = useState<string | null>(null);
  // Read again (pulled down, or saved): the boxes show what the server holds.
  useEffect(() => setDraft(draftOf(rule)), [rule]);
  const people = useQuery({ queryKey: ['page', 'paid-leave', 'people'], queryFn: paidLeaveApi.people });
  const options = useMemo(() => {
    const listed = people.data ?? [];
    // A person kept in the rule who has since left is still named, so the row is not blank.
    const known = new Set(listed.map(p => p.id));
    return [
      ...listed,
      ...rule.extras
        .filter(e => !known.has(`${e.personType}:${e.personId}`))
        .map(e => ({ id: `${e.personType}:${e.personId}`, label: e.name || 'Left the school' })),
    ];
  }, [people.data, rule.extras]);

  const save = useMutation({
    mutationFn: paidLeaveApi.save,
    onSuccess: saved => {
      client.setQueryData(KEY, saved);
      showToast('Paid leave is saved.');
    },
    onError: e => setProblem(apiErrorMessage(e)),
  });

  const changed = JSON.stringify(draft) !== JSON.stringify(draftOf(rule));
  const set = (next: Partial<Draft>) => {
    setDraft({ ...draft, ...next });
    setProblem(null);
  };
  const usedRoles = draft.roles.map(r => r.role);
  const usedPeople = draft.extras.map(e => e.person);

  const submit = () => {
    const input = inputOf(draft);
    if (!input) {
      setProblem(BAD_DRAFT);
      return;
    }
    setProblem(null);
    save.mutate(input);
  };

  const footer = changed ? (
    <View style={styles.foot}>
      {problem ? (
        <AppText size={13} weight={600} color={colors.danger} accessibilityRole="alert">
          {problem}
        </AppText>
      ) : null}
      <View style={styles.footButtons}>
        <View style={styles.flex}>
          <AppButton
            title="Cancel"
            ghost
            disabled={save.isPending}
            onPress={() => {
              setDraft(draftOf(rule));
              setProblem(null);
            }}
          />
        </View>
        <View style={styles.flex}>
          <AppButton title="Save" icon="check" loading={save.isPending} onPress={submit} />
        </View>
      </View>
    </View>
  ) : undefined;

  return { draft, set, usedRoles, usedPeople, options, footer, loadingPeople: people.isPending };
}

export function PaidLeaveScreen({ onBack }: { onBack: () => void }) {
  const query = useQuery({ queryKey: KEY, queryFn: paidLeaveApi.get });
  if (!query.data) {
    return (
      <PageScreen title="Paid leave" onBack={onBack}>
        {query.isPending ? (
          <Skeleton height={300} />
        ) : (
          <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
        )}
      </PageScreen>
    );
  }
  return (
    <RuleScreen
      rule={query.data}
      onBack={onBack}
      refreshing={query.isRefetching}
      onRefresh={() => void query.refetch()}
    />
  );
}

function RuleScreen({
  rule,
  onBack,
  refreshing,
  onRefresh,
}: {
  rule: PaidLeaveRule;
  onBack: () => void;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const { draft, set, usedRoles, usedPeople, options, footer, loadingPeople } = usePaidLeaveForm(rule);
  return (
    <PageScreen
      title="Paid leave"
      onBack={onBack}
      refreshing={refreshing}
      onRefresh={onRefresh}
      footer={footer}
    >
      {!rule.set && (
        <Note
          tone="blue"
          text="No paid leave rule is saved yet. Until it is, attendance says nothing of paid leave and the salary keeps the paid leaves a month it already had."
        />
      )}
      <Section icon="school" title="Teachers" summary={gives(draft.teacherDays, draft.teacherPerMonth)}>
        <View style={styles.pair}>
          <Days label="Paid leave a year" value={draft.teacherDays} onChange={v => set({ teacherDays: v })} max={MAX_YEAR} />
          <Days label="Most in one month" value={draft.teacherPerMonth} onChange={v => set({ teacherPerMonth: v })} max={MAX_MONTH} empty="No limit" />
        </View>
      </Section>

      <Section icon="users" title="Staff" summary={gives(draft.staffDays, draft.staffPerMonth)}>
        <View style={styles.pair}>
          <Days label="Paid leave a year" value={draft.staffDays} onChange={v => set({ staffDays: v })} max={MAX_YEAR} />
          <Days label="Most in one month" value={draft.staffPerMonth} onChange={v => set({ staffPerMonth: v })} max={MAX_MONTH} empty="No limit" />
        </View>
        <View style={styles.rule} />
        <AppText size={13} weight={700}>
          Different for some roles
        </AppText>
        {draft.roles.map((r, i) => (
          <View key={i} style={styles.item}>
            <ChoiceField
              label="Role"
              placeholder="Choose a role"
              value={r.role}
              options={STAFF_ROLES.filter(x => x.id === r.role || !usedRoles.includes(x.id))}
              onChange={role => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, role } : x)) })}
            />
            <View style={styles.pair}>
              <Days label="A year" value={r.days} onChange={v => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, days: v } : x)) })} max={MAX_YEAR} />
              <Days label="Most in a month" value={r.perMonth} onChange={v => set({ roles: draft.roles.map((x, j) => (j === i ? { ...x, perMonth: v } : x)) })} max={MAX_MONTH} empty="No limit" />
            </View>
            <RemoveButton label="Remove this role" onPress={() => set({ roles: draft.roles.filter((_, j) => j !== i) })} />
          </View>
        ))}
        <AppButton
          title="Add a role"
          icon="plus"
          ghost
          disabled={usedRoles.length >= STAFF_ROLES.length}
          onPress={() => set({ roles: [...draft.roles, { role: '', days: draft.staffDays, perMonth: draft.staffPerMonth }] })}
        />
      </Section>

      <Section
        icon="userplus"
        title="Extra for one person"
        summary={draft.extras.length > 0 ? `${draft.extras.length} ${draft.extras.length === 1 ? 'person' : 'people'}` : undefined}
      >
        {draft.extras.map((e, i) => (
          <View key={i} style={styles.item}>
            <ChoiceField
              label="Person"
              placeholder={loadingPeople ? 'Loading…' : 'Choose a person'}
              value={e.person}
              options={options.filter(x => x.id === e.person || !usedPeople.includes(x.id))}
              onChange={person => set({ extras: draft.extras.map((x, j) => (j === i ? { ...x, person } : x)) })}
            />
            <Days label="Extra days a year" value={e.days} onChange={v => set({ extras: draft.extras.map((x, j) => (j === i ? { ...x, days: v } : x)) })} max={MAX_YEAR} />
            <RemoveButton label="Remove this person" onPress={() => set({ extras: draft.extras.filter((_, j) => j !== i) })} />
          </View>
        ))}
        <AppButton
          title="Add a person"
          icon="plus"
          ghost
          onPress={() => set({ extras: [...draft.extras, { person: '', days: '' }] })}
        />
      </Section>

      <Section icon="clock" title="Half day" summary={HALF_DAY_CUTS.find(c => c.cut === draft.halfDayCut)?.label}>
        <ChoiceField
          label="Pay cut for a half day"
          value={String(draft.halfDayCut)}
          options={HALF_DAY_CUTS}
          onChange={id => set({ halfDayCut: HALF_DAY_CUTS.find(c => c.id === id)?.cut ?? 0 })}
        />
        <ToggleRow
          label="A half day takes half a day of paid leave first"
          value={draft.halfDayUsesLeave}
          onChange={on => set({ halfDayUsesLeave: on })}
        />
      </Section>
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: 12 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sectionIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.blue[1],
  },
  pair: { flexDirection: 'row', gap: 10 },
  days: { flex: 1, gap: 5 },
  stepper: {
    flexDirection: 'row',
    alignItems: 'stretch',
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    overflow: 'hidden',
  },
  step: { width: 42, alignItems: 'center', justifyContent: 'center' },
  stepOff: { opacity: 0.35 },
  number: {
    flex: 1,
    minWidth: 0,
    textAlign: 'center',
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: colors.border,
    ...font(600),
    fontSize: 16,
    color: colors.ink,
    paddingVertical: 0,
  },
  rule: { height: 1, backgroundColor: colors.border },
  item: {
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
  },
  remove: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-end', paddingVertical: 4 },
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
