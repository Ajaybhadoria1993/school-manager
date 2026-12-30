/**
 * Add inquiry: the family, each child they ask about (2026-12-29: up to 5, "Add another child"), the class each wants and when to ring them
 * again. Saved, it offers the next one at once, so the desk writes down as many families as come.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import { nationalNumber } from '@/features/teachers/add/model';
import { Icon } from '@/shared/ui/Icon';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ToWrong, TopOn, useRefusals } from '@/shared/ui/scrollTop';
import { showToast } from '@/shared/ui/toast';
import { confirmWhatsApp } from '@/features/accounts/confirmWhatsApp';
import { FeatureGate } from '@/shared/ui/FeatureGate';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import {
  inquiryApi,
  THANKS,
  type InquiryToChange,
  type SavedInquiry,
} from '../api';
import {
  addDays,
  check,
  childInput,
  CHILD_GENDERS,
  emptyChild,
  emptyInquiry,
  keyOfPath,
  MAX_CHILDREN,
  SOURCES,
  todayInIndia,
  toInput,
  type ChildValues,
  type InquiryProblems,
  type InquiryValues,
} from '../model';

const WRONG = 'Some boxes need a change: see the messages in red.';

/** An inquiry as its Change screen starts: what was written, each child with their id. */
function valuesOf(i: InquiryToChange): InquiryValues {
  return {
    parentName: i.parentName,
    mobile: i.mobile,
    email: i.email ?? '',
    children: i.children.map(c => ({
      key: c.id,
      id: c.id,
      name: c.name,
      dob: c.dob ?? '',
      gender: c.gender ?? '',
      classId: c.classId ?? '',
      previousSchool: c.previousSchool ?? '',
      admitted: !!c.admittedStudentId,
    })),
    session: i.session ?? '',
    source: i.source,
    notes: i.notes ?? '',
    nextFollowUp: i.nextFollowUp ?? '',
  };
}

/** Only what changed: an emptied box is sent as null; the children as the whole list when one of them changed. */
function changesOf(first: InquiryValues, now: InquiryValues) {
  const before = toInput(first);
  const after = toInput(now);
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(first) as (keyof InquiryValues)[]) {
    if (key === 'children') {
      continue;
    }
    const was = (before[key] as string | undefined) ?? '';
    const is = (after[key] as string | undefined) ?? '';
    if (was !== is) {
      out[key] = is || null;
    }
  }
  const kids = now.children.map(childInput);
  if (JSON.stringify(kids) !== JSON.stringify(first.children.map(childInput))) {
    out.children = kids;
  }
  return out;
}

/**
 * Add inquiry, and Change one (`inquiryId`, 2026-12-29): the same boxes, with what was written and each child; a child already admitted stays
 * on it (no Remove). The website's Change window does the same.
 */
export function AddInquiryScreen({
  inquiryId,
  onBack,
}: {
  inquiryId?: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const classes = useQuery({
    queryKey: ['inquiries', 'classes'],
    queryFn: inquiryApi.classes,
    staleTime: 5 * 60_000,
  });
  const current = useQuery({
    queryKey: ['inquiries', 'one', inquiryId ?? ''],
    queryFn: () => inquiryApi.one(inquiryId!),
    enabled: !!inquiryId,
    gcTime: 0,
  });
  const [values, setValues] = useState<InquiryValues>(emptyInquiry);
  // A new inquiry: once the whole number is typed, its children who already study here are named under it (one request a number).
  const typedNumber = nationalNumber(values.mobile);
  const studying = useQuery({
    queryKey: ['inquiries', 'studying', typedNumber],
    queryFn: () => inquiryApi.studyingHere(typedNumber),
    enabled: !inquiryId && /^[6-9]\d{9}$/.test(typedNumber),
    staleTime: 5 * 60_000,
  });
  const siblings =
    !inquiryId && /^[6-9]\d{9}$/.test(typedNumber) ? studying.data ?? [] : [];
  // What the inquiry had when the screen opened: only what changed from it is sent.
  const first = useRef<InquiryValues | null>(null);
  useEffect(() => {
    if (current.data && !first.current) {
      first.current = valuesOf(current.data);
      setValues(first.current);
    }
  }, [current.data]);
  const [problems, setProblems] = useState<InquiryProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [refusals, refuse] = useRefusals();
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<SavedInquiry | null>(null);
  const [thanking, setThanking] = useState(false);
  const today = todayInIndia();

  const set = (patch: Partial<InquiryValues>, key: keyof InquiryValues) => {
    setValues(v => ({ ...v, ...patch }));
    setFormError(null);
    setProblems(({ [key]: _gone, ...rest }) => rest);
  };
  const problem = (key: string) => problems[key] ?? null;
  /** One child's box changed: only their message under it goes. */
  const setChild = (n: number, patch: Partial<ChildValues>, box: string) => {
    setValues(v => ({
      ...v,
      children: v.children.map((c, i) => (i === n ? { ...c, ...patch } : c)),
    }));
    setFormError(null);
    setProblems(({ [`children.${n}.${box}`]: _gone, ...rest }) => rest);
  };
  /** A child taken off: the messages under the children's boxes go (they would point at the wrong child). */
  const removeChild = (key: string) => {
    setValues(v => ({ ...v, children: v.children.filter(c => c.key !== key) }));
    setProblems(p =>
      Object.fromEntries(
        Object.entries(p).filter(([path]) => !path.startsWith('children.')),
      ),
    );
  };

  async function save() {
    const wrong = check(values, today);
    if (Object.keys(wrong).length > 0) {
      setProblems(wrong);
      setFormError(WRONG);
      refuse();
      return;
    }
    setProblems({});
    setFormError(null);
    setSending(true);
    try {
      if (inquiryId && first.current) {
        const body = changesOf(first.current, values);
        if (Object.keys(body).length > 0) {
          await inquiryApi.change(inquiryId, body);
        }
        void client.invalidateQueries({ queryKey: ['page'] });
        showToast('Saved');
        onBack();
        return;
      }
      const done = await inquiryApi.add(toInput(values));
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(`Inquiry ${done.number} saved`);
      setSaved(done);
    } catch (e) {
      const refusal = refusalOf(e);
      const mine: InquiryProblems = {};
      for (const d of refusal.details) {
        const key = typeof d.path === 'string' ? keyOfPath(d.path) : null;
        if (key && typeof d.message === 'string') {
          mine[key] ??= d.message;
        }
      }
      setProblems(mine);
      setFormError(Object.keys(mine).length > 0 ? WRONG : refusal.message);
      refuse();
    } finally {
      setSending(false);
    }
  }

  const text = (
    label: string,
    key: Exclude<keyof InquiryValues, 'children'>,
    extra: object = {},
  ) => (
    <AppTextInput
      label={label}
      value={values[key]}
      onChangeText={t =>
        set(
          {
            [key]: key === 'mobile' ? t.replace(/[^\d+ -]/g, '') : t,
          } as Partial<InquiryValues>,
          key,
        )
      }
      error={problem(key)}
      {...extra}
    />
  );

  return (
    <PageScreen
      title={
        inquiryId
          ? `Change ${current.data?.number ?? 'inquiry'}`
          : 'Add inquiry'
      }
      onBack={onBack}
    >
      <TopOn value={saved?.id ?? null} />
      <ToWrong refusals={refusals} orTop />
      {inquiryId && !first.current ? (
        current.isError ? (
          <ErrorCard error={current.error} onRetry={() => void current.refetch()} />
        ) : (
          <>
            <Skeleton height={90} />
            <Skeleton height={160} />
          </>
        )
      ) : saved ? (
        <>
          <Card style={styles.group}>
            <AppText size={15} weight={700}>
              Inquiry {saved.number} is saved
            </AppText>
            <AppText size={13} color={colors.muted}>
              {/* "Kavya, Vivaan are ...": a name has only letters, so a comma means more than one child. */}
              {saved.childName} {saved.childName.includes(', ') ? 'are' : 'is'}{' '}
              on the Inquiries list.
            </AppText>
          </Card>
          <FeatureGate features={['whatsapp']}>
            <AppButton
              title="Send on WhatsApp"
              icon="send"
              ghost
              loading={thanking}
              onPress={() =>
                confirmWhatsApp(
                  THANKS,
                  saved.mobile,
                  () => inquiryApi.thank(saved.id),
                  setThanking,
                  saved.parentName,
                )
              }
            />
          </FeatureGate>
          <AppButton
            title="Add another inquiry"
            icon="plus"
            onPress={() => {
              setValues(emptyInquiry());
              setProblems({});
              setSaved(null);
            }}
          />
          <AppButton title="Done" ghost onPress={onBack} />
        </>
      ) : (
        <>
          {/* Keeps the first heading clear of the header, as on the list pages. */}
          <View style={styles.top} />
          {!!formError && (
            <AppText size={13} weight={600} color={colors.danger}>
              {formError}
            </AppText>
          )}
          <View style={styles.body}>
            <SectionTitle title="Family" />
            {text("Parent's name *", 'parentName', {
              autoCapitalize: 'words',
              maxLength: 80,
            })}
            {text('Mobile number *', 'mobile', {
              keyboardType: 'number-pad',
              maxLength: 16,
            })}
            {siblings.length > 0 && (
              <View style={styles.siblings} accessibilityRole="text">
                <Icon name="users" size={16} color={tones.blue[0]} />
                <AppText size={13} color={tones.blue[0]} style={styles.flex}>
                  Already studying here:{' '}
                  <AppText size={13} weight={700} color={tones.blue[0]}>
                    {siblings
                      .map(c => (c.className ? `${c.name} (${c.className})` : c.name))
                      .join(', ')}
                  </AppText>
                </AppText>
              </View>
            )}
            {text('Email', 'email', {
              keyboardType: 'email-address',
              autoCapitalize: 'none',
              maxLength: 120,
            })}

            {values.children.map((c, n) => {
              const many = values.children.length > 1;
              const at = (box: string) => `children.${n}.${box}`;
              return (
                <View key={c.key} style={styles.body}>
                  <View style={styles.childHead}>
                    <View style={styles.flex}>
                      <SectionTitle
                        title={`${many ? `Child ${n + 1}` : 'Child'}${
                          c.admitted ? ' · Admitted' : ''
                        }`}
                      />
                    </View>
                    {many && !c.admitted && (
                      <AppButton
                        title="Remove"
                        icon="close"
                        ghost
                        accessibilityLabel={`Take off ${c.name.trim() || `child ${n + 1}`}`}
                        onPress={() => removeChild(c.key)}
                      />
                    )}
                  </View>
                  <AppTextInput
                    label="Child's name *"
                    value={c.name}
                    autoCapitalize="words"
                    maxLength={80}
                    error={problem(at('name'))}
                    onChangeText={t => setChild(n, { name: t }, 'name')}
                  />
                  {(classes.data?.length ?? 0) > 0 && (
                    <ChoiceField
                      label="Class wanted"
                      value={c.classId}
                      options={(classes.data ?? []).map(k => ({
                        id: k.id,
                        label: k.name,
                      }))}
                      clearable
                      placeholder="Not decided"
                      onChange={id => setChild(n, { classId: id }, 'classId')}
                    />
                  )}
                  <DateField
                    label="Child's date of birth"
                    value={c.dob}
                    error={problem(at('dob'))}
                    onChange={d => setChild(n, { dob: d }, 'dob')}
                  />
                  <ChoiceField
                    label="Boy or girl"
                    value={c.gender}
                    options={CHILD_GENDERS}
                    clearable
                    placeholder="Not said"
                    onChange={id => setChild(n, { gender: id }, 'gender')}
                  />
                  <AppTextInput
                    label="Present school"
                    value={c.previousSchool}
                    maxLength={120}
                    error={problem(at('previousSchool'))}
                    onChangeText={t =>
                      setChild(n, { previousSchool: t }, 'previousSchool')
                    }
                  />
                </View>
              );
            })}
            {values.children.length < MAX_CHILDREN && (
              <AppButton
                title="Add another child"
                icon="plus"
                ghost
                onPress={() =>
                  setValues(v => ({
                    ...v,
                    children: [...v.children, emptyChild()],
                  }))
                }
              />
            )}
            {!!problem('children') && (
              <AppText size={13} color={colors.danger}>
                {problem('children')}
              </AppText>
            )}
            {text('For the session', 'session', {
              placeholder: '2027-2028',
              maxLength: 20,
            })}

            <SectionTitle title="Follow-up" />
            <ChoiceField
              label="Heard of the school from"
              value={values.source}
              options={SOURCES}
              onChange={id => set({ source: id }, 'source')}
            />
            <DateField
              label="Ring them again on"
              value={values.nextFollowUp}
              error={problem('nextFollowUp')}
              onChange={d => set({ nextFollowUp: d }, 'nextFollowUp')}
            />
            <View style={styles.row}>
              <View style={styles.flex}>
                <AppButton
                  title="Tomorrow"
                  ghost
                  onPress={() =>
                    set({ nextFollowUp: addDays(today, 1) }, 'nextFollowUp')
                  }
                />
              </View>
              <View style={styles.flex}>
                <AppButton
                  title="In a week"
                  ghost
                  onPress={() =>
                    set({ nextFollowUp: addDays(today, 7) }, 'nextFollowUp')
                  }
                />
              </View>
            </View>
            {text('Note', 'notes', {
              multiline: true,
              maxLength: 500,
              style: styles.note,
            })}
          </View>
          <View style={styles.actions}>
            <AppButton
              title={inquiryId ? 'Save' : 'Save inquiry'}
              loading={sending}
              onPress={() => void save()}
            />
          </View>
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  top: { height: 34 },
  body: { gap: 12 },
  group: { gap: 8 },
  row: { flexDirection: 'row', gap: 10 },
  childHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  siblings: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: tones.blue[1],
  },
  flex: { flex: 1 },
  note: { minHeight: 90, textAlignVertical: 'top' },
  actions: { marginTop: 4, marginBottom: 12 },
});
