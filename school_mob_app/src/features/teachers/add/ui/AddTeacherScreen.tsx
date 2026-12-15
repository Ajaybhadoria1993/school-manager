/**
 * Add teacher, step by step like the website: Personal (with "Give login access": their email is the login and an invitation goes to
 * it), Job details and Teaching (what they can teach, their limits and days off). What each step asks follows the school's own rules.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { STATES } from '@/features/students/admit/model';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Segments } from '@/shared/ui/filters';
import {
  ChipsField,
  ChoiceField,
  DateField,
  ToggleRow,
} from '@/shared/ui/forms';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { personBusApi } from '@/features/personbus/api';
import { PersonBusFields } from '@/features/personbus/ui/PersonBusFields';
import { teacherAddApi, type AddedTeacher, type TeacherSetup } from '../api';
import {
  check,
  DAYS,
  emptyTeacher,
  EMPLOYMENT,
  keyOfPath,
  modeOf,
  ownAsked,
  stepOfPath,
  stepsFor,
  toInput,
  type Problems,
  type TeacherDetail,
  type TeacherValues,
} from '../model';

const GENDERS = ['Male', 'Female', 'Other'].map(id => ({ id, label: id }));

export function AddTeacherScreen({ onBack }: { onBack: () => void }) {
  const setup = useQuery({
    queryKey: ['staff', 'add-teacher-setup'],
    queryFn: teacherAddApi.setup,
    staleTime: 60_000,
  });
  return (
    <PageScreen title="Add teacher" onBack={onBack}>
      {setup.isPending ? (
        <>
          <Skeleton height={90} />
          <Skeleton height={160} />
        </>
      ) : !setup.data ? (
        <ErrorCard error={setup.error} onRetry={() => void setup.refetch()} />
      ) : (
        <Form setup={setup.data} onBack={onBack} />
      )}
    </PageScreen>
  );
}

function Form({ setup, onBack }: { setup: TeacherSetup; onBack: () => void }) {
  const client = useQueryClient();
  const { settings, subjects } = setup;
  const [values, setValues] = useState<TeacherValues>(emptyTeacher);
  const [problems, setProblems] = useState<Problems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<AddedTeacher | null>(null);
  const [bus, setBus] = useState({ on: false, routeId: '' });

  const steps = useMemo(() => stepsFor(settings), [settings]);
  const step = steps[Math.min(at, steps.length - 1)];
  const last = at >= steps.length - 1;
  const own = useMemo(() => ownAsked(settings), [settings]);

  const set = (patch: Partial<TeacherValues>, ...cleared: string[]) => {
    setValues(v => ({ ...v, ...patch }));
    setFormError(null);
    if (cleared.length > 0) {
      setProblems(p => {
        const rest = { ...p };
        for (const key of cleared) {
          delete rest[key];
        }
        return rest;
      });
    }
  };
  const shown = (d: TeacherDetail) => modeOf(settings, d) !== 'hidden';
  const star = (label: string, d?: TeacherDetail) =>
    d && modeOf(settings, d) === 'required' ? `${label} *` : label;
  const problem = (key: string) => problems[key] ?? null;

  function openStep(key: string | null) {
    const index = steps.findIndex(s => s.key === key);
    if (index >= 0) {
      setAt(index);
      setFurthest(f => Math.max(f, index));
    }
  }

  function next() {
    const all = check(values, settings);
    const mine = Object.fromEntries(
      Object.entries(all).filter(([key]) => stepOfPath(key) === step.key),
    );
    if (Object.keys(mine).length > 0) {
      setProblems(mine);
      setFormError('Some boxes need a change: see the messages in red.');
      return;
    }
    setProblems({});
    setFormError(null);
    openStep(steps[at + 1].key);
  }

  async function send() {
    setSending(true);
    setFormError(null);
    try {
      const done = await teacherAddApi.add(toInput(values, settings));
      if (bus.on && bus.routeId) {
        // The teacher is added already; a bus that did not save is said, and set from their row.
        await personBusApi
          .set('teacher', done.id, bus.routeId)
          .catch(() =>
            showToast(
              'Added, but the school bus did not save. Set it from the Teachers list.',
            ),
          );
      }
      void client.invalidateQueries({ queryKey: ['staff'] });
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(`${done.name} added`);
      setAdded(done);
    } catch (e) {
      const refusal = refusalOf(e);
      const mine: Problems = {};
      for (const d of refusal.details) {
        if (
          typeof d.path === 'string' &&
          d.path &&
          typeof d.message === 'string'
        ) {
          const key = d.path.startsWith('custom.') ? d.path : keyOfPath(d.path);
          mine[key] ??= d.message;
        }
      }
      if (Object.keys(mine).length > 0) {
        setProblems(mine);
        setFormError('Some boxes need a change: see the messages in red.');
        openStep(stepOfPath(Object.keys(mine)[0]));
      } else {
        setFormError(refusal.message);
      }
    } finally {
      setSending(false);
    }
  }

  function submit() {
    const all = check(values, settings);
    if (Object.keys(all).length > 0) {
      setProblems(all);
      setFormError('Some boxes need a change: see the messages in red.');
      openStep(
        steps.find(s => Object.keys(all).some(k => stepOfPath(k) === s.key))
          ?.key ?? null,
      );
      return;
    }
    if (bus.on && !bus.routeId) {
      setFormError('Choose the school bus route, or switch the bus off.');
      openStep('teaching');
      return;
    }
    setProblems({});
    void send();
  }

  if (added) {
    return (
      <>
        <Card style={styles.group}>
          <AppText size={15} weight={700}>
            {added.name} is added
          </AppText>
          {added.invite?.email ? (
            <AppText size={13} color={colors.muted}>
              A login invitation was sent to {added.invite.email}. They choose
              their own password from it.
            </AppText>
          ) : null}
        </Card>
        <AppButton
          title="Add another teacher"
          icon="plus"
          onPress={() => {
            setValues(emptyTeacher());
            setBus({ on: false, routeId: '' });
            setProblems({});
            setAdded(null);
            setAt(0);
            setFurthest(0);
          }}
        />
        <AppButton title="Done" ghost onPress={onBack} />
      </>
    );
  }

  /** A box of numbers keeps only the digits typed. */
  const DIGITS = new Set<keyof TeacherValues>([
    'mobile',
    'pincode',
    'experienceYears',
    'maxPeriodsPerDay',
    'maxPeriodsPerWeek',
  ]);
  const text = (
    label: string,
    key: keyof TeacherValues,
    detail?: TeacherDetail,
    extra: object = {},
  ) => (
    <AppTextInput
      label={star(label, detail)}
      value={String(values[key])}
      onChangeText={t =>
        set(
          {
            [key]: DIGITS.has(key) ? t.replace(/D/g, '') : t,
          } as Partial<TeacherValues>,
          key,
        )
      }
      error={problem(key)}
      {...extra}
    />
  );

  const personal = (
    <>
      {text('Name *', 'name', undefined, {
        autoCapitalize: 'words',
        maxLength: 100,
      })}
      <ChoiceField
        label="Gender *"
        value={values.gender}
        options={GENDERS}
        error={problem('gender')}
        onChange={id => set({ gender: id }, 'gender')}
      />
      {text('Mobile number *', 'mobile', undefined, {
        keyboardType: 'number-pad',
        maxLength: 10,
      })}
      {shown('dateOfBirth') && (
        <DateField
          label={star('Date of birth', 'dateOfBirth')}
          value={values.dateOfBirth}
          error={problem('dateOfBirth')}
          onChange={d => set({ dateOfBirth: d }, 'dateOfBirth')}
        />
      )}
      {(shown('email') || values.giveLogin) &&
        text('Email', 'email', 'email', {
          keyboardType: 'email-address',
          autoCapitalize: 'none',
          maxLength: 254,
        })}
      <ToggleRow
        label="Give login access"
        value={values.giveLogin}
        onChange={on => set({ giveLogin: on }, 'email')}
      />
      {values.giveLogin && (
        <AppText size={12} color={colors.muted}>
          Their email is the login. An invitation goes to it to choose a
          password.
        </AppText>
      )}
      {(shown('address') ||
        shown('city') ||
        shown('state') ||
        shown('pincode')) && <SectionTitle title="Address" />}
      {shown('address') &&
        text('House and street', 'addressLine1', 'address', { maxLength: 200 })}
      {shown('city') &&
        text('City or village', 'city', 'city', { maxLength: 80 })}
      {shown('state') && (
        <ChoiceField
          label={star('State', 'state')}
          value={values.state}
          options={STATES.map(id => ({ id, label: id }))}
          clearable
          error={problem('state')}
          onChange={id => set({ state: id }, 'state')}
        />
      )}
      {shown('pincode') &&
        text('PIN code', 'pincode', 'pincode', {
          keyboardType: 'number-pad',
          maxLength: 6,
        })}
    </>
  );

  const ownBox = (f: (typeof own)[number]) => {
    const key = `custom.${f.key}`;
    const value = values.own[f.key];
    const put = (v: string | boolean) =>
      set({ own: { ...values.own, [f.key]: v } }, key);
    const label = f.mode === 'required' ? `${f.label} *` : f.label;
    if (f.type === 'yesNo') {
      return (
        <ToggleRow
          key={f.key}
          label={f.label}
          value={value === true}
          onChange={put}
        />
      );
    }
    if (f.type === 'choice') {
      return (
        <ChoiceField
          key={f.key}
          label={label}
          value={String(value ?? '')}
          options={f.options.map(id => ({ id, label: id }))}
          clearable={f.mode !== 'required'}
          error={problem(key)}
          onChange={put}
        />
      );
    }
    if (f.type === 'date') {
      return (
        <DateField
          key={f.key}
          label={label}
          value={String(value ?? '')}
          error={problem(key)}
          onChange={put}
        />
      );
    }
    return (
      <AppTextInput
        key={f.key}
        label={label}
        value={String(value ?? '')}
        onChangeText={put}
        error={problem(key)}
        keyboardType={f.type === 'number' ? 'numeric' : 'default'}
        maxLength={200}
      />
    );
  };

  const job = (
    <>
      {shown('employeeCode') &&
        text('Employee code', 'employeeCode', 'employeeCode', {
          autoCapitalize: 'characters',
          maxLength: 20,
        })}
      {shown('designation') &&
        text('Designation', 'designation', 'designation', { maxLength: 60 })}
      {shown('qualification') &&
        text('Qualification', 'qualification', 'qualification', {
          maxLength: 100,
        })}
      {shown('experienceYears') &&
        text('Experience (years)', 'experienceYears', 'experienceYears', {
          keyboardType: 'number-pad',
          maxLength: 2,
        })}
      {shown('joiningDate') && (
        <DateField
          label={star('Joining date', 'joiningDate')}
          value={values.joiningDate}
          error={problem('joiningDate')}
          onChange={d => set({ joiningDate: d }, 'joiningDate')}
        />
      )}
      {shown('employmentType') && (
        <ChoiceField
          label={star('Employment type', 'employmentType')}
          value={values.employmentType}
          options={EMPLOYMENT}
          clearable
          error={problem('employmentType')}
          onChange={id => set({ employmentType: id }, 'employmentType')}
        />
      )}
      {own.map(ownBox)}
    </>
  );

  const teaching = (
    <>
      {shown('subjects') && (
        <ChipsField
          label={star('Subjects they can teach', 'subjects')}
          options={subjects.map(s => ({ id: s.id, label: s.name }))}
          values={values.subjectIds}
          error={problem('subjectIds')}
          onChange={ids => set({ subjectIds: ids }, 'subjectIds')}
        />
      )}
      {text('Most periods a day', 'maxPeriodsPerDay', undefined, {
        keyboardType: 'number-pad',
        maxLength: 2,
      })}
      {text('Most periods a week', 'maxPeriodsPerWeek', undefined, {
        keyboardType: 'number-pad',
        maxLength: 2,
      })}
      <ChipsField
        label="Days off"
        options={DAYS}
        values={values.offDays}
        error={problem('offDays')}
        onChange={days => set({ offDays: days }, 'offDays')}
      />
      <PersonBusFields
        on={bus.on}
        routeId={bus.routeId}
        onChange={chosen => {
          setBus(chosen);
          setFormError(null);
        }}
      />
    </>
  );

  return (
    <>
      <Segments
        items={steps.map(s => ({ key: s.key, label: s.label }))}
        value={step.key}
        onChange={key => {
          const index = steps.findIndex(s => s.key === key);
          if (index <= furthest) {
            setAt(index);
          }
        }}
      />
      {!!formError && (
        <AppText size={13} weight={600} color={colors.danger}>
          {formError}
        </AppText>
      )}
      <View style={styles.body}>
        {step.key === 'personal'
          ? personal
          : step.key === 'job'
          ? job
          : teaching}
      </View>
      <View style={styles.actions}>
        {at > 0 && (
          <View style={styles.flex}>
            <AppButton title="Back" ghost onPress={() => setAt(at - 1)} />
          </View>
        )}
        <View style={styles.flex}>
          <AppButton
            title={last ? 'Add teacher' : 'Next'}
            loading={sending}
            onPress={last ? submit : next}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 12 },
  group: { gap: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 12 },
});
