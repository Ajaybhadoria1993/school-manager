/**
 * Add student, step by step like the website: Personal, Academic, Parents and the steps the school added. What each step asks comes
 * from the school's own rules (Students > Fields). Next checks the step's boxes; Admit checks all of them, then sends one admission.
 * The server's refusals (a full section, a student who looks the same, a parent already in the school) are asked about here.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors, tones } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Segments } from '@/shared/ui/filters';
import {
  ChoiceField,
  DateField,
  ToggleRow,
  type Choice,
} from '@/shared/ui/forms';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn, useScrollTop, useToWrong } from '@/shared/ui/scrollTop';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { inquiryApi } from '@/features/inquiries/api';
import { FamilyRelationField } from '../../ui/FamilyRelationField';
import { SchoolBusFields } from '../../ui/SchoolBusFields';
import {
  admitApi,
  refusalOf,
  type AdmitSetup,
  type FormNumberHolder,
} from '../api';
import {
  afterParents,
  BLOOD_GROUPS,
  CATEGORIES,
  check,
  customFor,
  DISABILITIES,
  effectiveRules,
  emptyValues,
  GENDERS,
  isMobile,
  keysInStep,
  answeredElsewhere,
  ownDetails,
  childrenOf,
  newGuardian,
  numberTaken,
  placementsOf,
  RECORD_KEYS,
  PRIMARY_MEANS,
  RELATIONS,
  RELIGIONS,
  NATIONALITIES,
  STATES,
  stepOfPath,
  stepsOf,
  toAdmission,
  inquiryChildOf,
  valuesFromInquiry,
  type CustomFieldDef,
  type Draft,
  type Errors,
  type FieldMode,
  type Flags,
  type RecordKey,
  type Relation,
  type Values,
} from '../model';

const LABELS: Record<string, string> = {
  bloodGroup: 'Blood group',
  srNumber: 'SR / Scholar number',
  formNumber: 'Form number',
  pen: 'PEN (UDISE+)',
  aadhaarNumber: 'Aadhaar number',
  emergencyMobile: 'Emergency / WhatsApp number',
  rteSeat: 'RTE seat',
  bpl: 'BPL family',
  hosteler: 'Hosteler',
  tuitionOnly: 'Tuition only (not admitted)',
  religion: 'Religion',
  samagraId: 'Samagra ID',
  apaarId: 'APAAR ID',
  nationality: 'Nationality',
  disability: 'Disability (CWSN)',
  medicalNotes: 'Medical conditions / allergy',
  feeConcession: 'Fee concession',
  transportRoute: 'Student pickup (Bus)',
  transportStop: 'Student drop (Bus)',
};

const choices = (list: readonly string[]): Choice[] =>
  list.map(id => ({ id, label: id }));
const MAX_GUARDIANS = 4;
const NUMBERS = new Set(['aadhaarNumber', 'samagraId', 'apaarId', 'pen']);
/** How many characters a box takes (a number box stops at its digits). */
const LENGTH: Record<string, number> = {
  aadhaarNumber: 12,
  samagraId: 9,
  apaarId: 12,
  pen: 11,
  emergencyMobile: 10,
  srNumber: 30,
  formNumber: 20,
  nationality: 40,
  medicalNotes: 300,
};

export function AdmitStudentScreen({
  inquiryId,
  inquiryChildId,
  onBack,
  onDone,
}: {
  /** Admit on an inquiry: the form starts with what the family said, and the inquiry is closed once the child is admitted. */
  inquiryId?: string;
  /** Which child of the inquiry (2026-12-29: an inquiry may name several). */
  inquiryChildId?: string;
  onBack: () => void;
  onDone: (id: string) => void;
}) {
  const setup = useQuery({
    queryKey: ['students', 'admit-setup', inquiryId ?? ''],
    queryFn: () => admitApi.setup(inquiryId),
    staleTime: 60_000,
  });
  return (
    <PageScreen
      title="Add student"
      sub={setup.data?.year ? `Academic year ${setup.data.year}` : undefined}
      onBack={onBack}
    >
      {setup.isPending ? (
        <>
          <Skeleton height={90} />
          <Skeleton height={160} />
        </>
      ) : !setup.data ? (
        <ErrorCard error={setup.error} onRetry={() => void setup.refetch()} />
      ) : !setup.data.year ? (
        <Card>
          <AppText size={14} weight={700}>
            Your school has no current academic year yet
          </AppText>
          <AppText size={13} color={colors.muted}>
            A student is admitted into a class and section of an academic year.
            Set the year up on the website first.
          </AppText>
        </Card>
      ) : (
        <Form setup={setup.data} inquiryChildId={inquiryChildId} onDone={onDone} />
      )}
    </PageScreen>
  );
}

function Form({
  setup,
  inquiryChildId,
  onDone,
}: {
  setup: AdmitSetup;
  inquiryChildId?: string;
  onDone: (id: string) => void;
}) {
  const client = useQueryClient();
  const toTop = useScrollTop();
  const toWrong = useToWrong();
  const { settings, classes, inquiry } = setup;
  const [values, setValues] = useState<Values>(() => {
    const empty = emptyValues(settings.fields);
    return inquiry
      ? valuesFromInquiry(empty, inquiry, classes, inquiryChildId)
      : empty;
  });
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [at, setAt] = useState(0);
  const [furthest, setFurthest] = useState(0);
  const [sending, setSending] = useState(false);
  const raise = useRef<{ key: string; to: number } | null>(null);

  const klass = classes.find(c => c.id === values.classId);
  const rules = useMemo(
    () => effectiveRules(settings.fields, klass?.name),
    [settings.fields, klass?.name],
  );
  const custom = useMemo(
    () =>
      customFor(settings.customFields, klass?.name).filter(
        f => f.mode !== 'hidden',
      ),
    [settings.customFields, klass?.name],
  );
  const defs = useMemo(() => afterParents(settings.steps), [settings.steps]);
  const placements = useMemo(
    () => placementsOf(settings, defs),
    [settings, defs],
  );
  const steps = useMemo(
    () => stepsOf(rules, custom, placements, defs),
    [rules, custom, placements, defs],
  );
  const step = steps[Math.min(at, steps.length - 1)];
  const last = at >= steps.length - 1;

  const set = useCallback((patch: Partial<Values>) => {
    setValues(v => ({ ...v, ...patch }));
    setFormError(null);
  }, []);
  const clear = (...paths: string[]) =>
    setErrors(e => {
      const rest = { ...e };
      for (const p of paths) {
        delete rest[p];
      }
      return rest;
    });
  const setGuardian = (i: number, patch: Partial<Draft>) => {
    setValues(v => ({
      ...v,
      guardians: v.guardians.map((g, n) => (n === i ? { ...g, ...patch } : g)),
    }));
    setFormError(null);
  };
  // The form number: once it stops changing for a moment, one request asks whether another student has it.
  const formNumber = values.formNumber.trim();
  const [holder, setHolder] = useState<{
    number: string;
    who: FormNumberHolder | null;
  } | null>(null);
  useEffect(() => {
    if (!formNumber) {
      return;
    }
    let current = true;
    const wait = setTimeout(() => {
      admitApi
        .formNumberHolder(formNumber)
        .then(who => current && setHolder({ number: formNumber, who }))
        .catch(() => current && setHolder(null));
    }, 500);
    return () => {
      current = false;
      clearTimeout(wait);
    };
  }, [formNumber]);
  const err = (path: string) => errors[path] ?? null;
  const mode = (key: string): FieldMode => rules[key] ?? 'hidden';
  const asks = (key: string) => mode(key) !== 'hidden';
  const star = (label: string, key: string) =>
    mode(key) === 'required' ? `${label} *` : label;

  /** Every box checked; the messages of `only` are shown (all of them when it is not given). */
  const problems = () =>
    check(values, { rules, custom, hasSections: !!klass?.sections.length });

  function showStep(key: string | null) {
    const index = steps.findIndex(s => s.key === key);
    if (index >= 0) {
      setAt(index);
      setFurthest(f => Math.max(f, index));
    }
  }

  function next() {
    setFormError(null);
    const all = problems();
    const mine = Object.fromEntries(
      Object.entries(all).filter(
        ([p]) => stepOfPath(p, placements) === step.key,
      ),
    );
    if (Object.keys(mine).length > 0) {
      setErrors(mine);
      setFormError('Some boxes need a change: see the messages in red.');
      toWrong(true);
      return;
    }
    setErrors({});
    setAt(at + 1);
    setFurthest(f => Math.max(f, at + 1));
  }

  async function send(flags: Flags) {
    setSending(true);
    setFormError(null);
    try {
      const body = toAdmission(values, flags, custom);
      const done = await admitApi.admit(body);
      if (inquiry) {
        // The child is admitted whatever happens here: an inquiry left open is closed by hand.
        try {
          await inquiryApi.admitted(
            inquiry.id,
            done.id,
            inquiryChildOf(inquiry, inquiryChildId)?.id,
          );
        } catch {
          showToast(
            `${done.name} admitted, but the inquiry is still open: close it under Inquiries.`,
            true,
          );
          void client.invalidateQueries({ queryKey: ['students'] });
          onDone(done.id);
          return;
        }
        void client.invalidateQueries({ queryKey: ['page'] });
      }
      showToast(`${done.name} admitted`);
      void client.invalidateQueries({ queryKey: ['students'] });
      void client.invalidateQueries({ queryKey: ['dashboard'] });
      onDone(done.id);
    } catch (e) {
      const refusal = refusalOf(e);
      const first = refusal.details[0] as Record<string, unknown> | undefined;
      if (
        (refusal.code === 'SECTION_FULL' || refusal.code === 'CLASS_FULL') &&
        typeof first?.capacity === 'number'
      ) {
        const seats = first.capacity;
        const enrolled =
          typeof first.enrolled === 'number' ? first.enrolled : seats;
        Alert.alert(
          'No seat left',
          `${enrolled} of ${seats} seats are taken. Add a seat and admit this student?`,
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Add a seat and admit',
              onPress: () =>
                void send({
                  ...flags,
                  raiseSeatsTo: Math.max(seats, enrolled) + 1,
                }),
            },
          ],
        );
      } else if (refusal.code === 'DUPLICATE_STUDENT') {
        Alert.alert('Already in your school?', refusal.message, [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Admit anyway',
            onPress: () => void send({ ...flags, confirmNotDuplicate: true }),
          },
        ]);
      } else if (refusal.code === 'GUARDIAN_EXISTS' && first?.guardian) {
        const index = Number(
          /^guardians\.(\d+)\./.exec(String(first.path))?.[1] ?? 0,
        );
        setGuardian(index, {
          match: first.guardian as Draft['match'],
          lookedUp: values.guardians[index]?.mobile ?? null,
        });
        setFormError(
          `${
            (first.guardian as { name: string }).name
          } is already in your school with this mobile number. Say whether this child is related to theirs, then press Admit again.`,
        );
        showStep('parents');
        toTop();
      } else if (
        refusal.details.some(d => typeof d.path === 'string' && d.path)
      ) {
        const mine: Errors = {};
        for (const d of refusal.details) {
          if (
            typeof d.path === 'string' &&
            d.path &&
            typeof d.message === 'string' &&
            !mine[d.path]
          ) {
            mine[d.path] = d.message;
          }
        }
        setErrors(mine);
        setFormError('Some boxes need a change: see the messages in red.');
        toWrong(true);
        showStep(stepOfPath(Object.keys(mine)[0], placements));
      } else {
        setFormError(refusal.message);
        toTop();
      }
    } finally {
      setSending(false);
    }
  }

  function admit() {
    const all = problems();
    if (Object.keys(all).length > 0) {
      setErrors(all);
      setFormError('Some boxes need a change: see the messages in red.');
      toWrong(true);
      const firstStep = steps.find(s =>
        Object.keys(all).some(p => stepOfPath(p, placements) === s.key),
      );
      showStep(firstStep?.key ?? null);
      return;
    }
    setErrors({});
    const r = raise.current;
    void send({
      allowOverCapacity: false,
      confirmNotDuplicate: false,
      ...(r ? { raiseSeatsTo: r.to } : {}),
    });
  }

  // --- the boxes -----------------------------------------------------------------------------------------------------------
  const text = (
    label: string,
    key: string,
    value: string,
    onChange: (t: string) => void,
    path: string,
    extra: object = {},
  ) => (
    <AppTextInput
      label={star(label, key)}
      value={value}
      onChangeText={t => {
        onChange(t);
        clear(path);
      }}
      error={err(path)}
      {...extra}
    />
  );

  const recordBox = (key: RecordKey) => {
    const label = LABELS[key];
    if (key === 'religion') {
      return (
        <ChoiceField
          key={key}
          label={star(label, key)}
          value={values.religion}
          options={choices(RELIGIONS)}
          clearable={mode(key) !== 'required'}
          error={err(key)}
          onChange={id => {
            set({ religion: id });
            clear(key);
          }}
        />
      );
    }
    if (key === 'nationality') {
      return (
        <ChoiceField
          key={key}
          label={star(label, key)}
          value={values.nationality}
          options={choices(NATIONALITIES)}
          clearable={mode(key) !== 'required'}
          error={err(key)}
          onChange={id => {
            set({ nationality: id });
            clear(key);
          }}
        />
      );
    }
    if (key === 'disability') {
      return (
        <ChoiceField
          key={key}
          label={star(label, key)}
          value={values.disability}
          options={choices(DISABILITIES)}
          clearable={mode(key) !== 'required'}
          error={err(key)}
          onChange={id => {
            set({ disability: id });
            clear(key);
          }}
        />
      );
    }
    const taken = key === 'formNumber' && holder?.number === formNumber ? holder.who : null;
    return (
      <View key={key}>
        {text(
          label,
          key,
          values[key],
          t =>
            set({
              [key]:
                NUMBERS.has(key) || key === 'emergencyMobile'
                  ? t.replace(/D/g, '')
                  : t,
            } as Partial<Values>),
          key,
          {
            keyboardType:
              NUMBERS.has(key) || key === 'emergencyMobile'
                ? 'number-pad'
                : 'default',
            maxLength: LENGTH[key] ?? 80,
          },
        )}
        {taken && !err(key) ? (
          <AppText size={12} weight={700} color={colors.orange}>
            {`Form number ${formNumber} is already ${taken.name}'s (${taken.admissionNumber})${taken.inactive ? ', who is inactive' : ''}. Use another number`}
          </AppText>
        ) : null}
      </View>
    );
  };

  const customBox = (f: CustomFieldDef) => {
    const path = `custom.${f.key}`;
    const value = values.custom[f.key];
    const put = (v: string | boolean) => {
      set({ custom: { ...values.custom, [f.key]: v } });
      clear(path);
    };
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
          options={choices(f.options)}
          clearable={f.mode !== 'required'}
          error={err(path)}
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
          error={err(path)}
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
        error={err(path)}
        keyboardType={f.type === 'number' ? 'numeric' : 'default'}
        maxLength={200}
      />
    );
  };

  /** The details the school placed in this step. */
  const placed = (key: string) =>
    keysInStep(key, rules, custom, placements).map(k => {
      const own = custom.find(f => f.key === k);
      if (own) {
        return customBox(own);
      }
      if (k === 'rteSeat' || k === 'bpl' || k === 'hosteler' || k === 'tuitionOnly') {
        return (
          <ToggleRow
            key={k}
            label={LABELS[k]}
            value={values[k]}
            onChange={on => set({ [k]: on } as Partial<Values>)}
          />
        );
      }
      if (k === 'bloodGroup') {
        return (
          <ChoiceField
            key={k}
            label={star(LABELS[k], k)}
            value={values.bloodGroup}
            options={choices(BLOOD_GROUPS)}
            clearable={mode(k) !== 'required'}
            error={err(k)}
            onChange={id => {
              set({ bloodGroup: id });
              clear(k);
            }}
          />
        );
      }
      // The bus pickup and drop are under the school bus, while it is on (2026-12-27, owner).
      if (k === 'transportRoute' || k === 'transportStop') {
        return null;
      }
      return RECORD_KEYS.includes(k as RecordKey)
        ? recordBox(k as RecordKey)
        : null;
    });

  const personal = (
    <>
      {text(
        'First name *',
        'firstName',
        values.firstName,
        t => set({ firstName: t }),
        'firstName',
        { autoCapitalize: 'words', maxLength: 50 },
      )}
      {asks('lastName') &&
        text(
          'Last name',
          'lastName',
          values.lastName,
          t => set({ lastName: t }),
          'lastName',
          { autoCapitalize: 'words', maxLength: 50 },
        )}
      {asks('gender') && (
        <ChoiceField
          label={star('Gender', 'gender')}
          value={values.gender}
          options={choices(GENDERS)}
          clearable={mode('gender') !== 'required'}
          error={err('gender')}
          onChange={id => {
            set({ gender: id });
            clear('gender');
          }}
        />
      )}
      {asks('dateOfBirth') && (
        <DateField
          label={star('Date of birth', 'dateOfBirth')}
          value={values.dateOfBirth}
          error={err('dateOfBirth')}
          onChange={d => {
            set({ dateOfBirth: d });
            clear('dateOfBirth');
          }}
        />
      )}
      {asks('category') && (
      <ChoiceField
        label={star('Category', 'category')}
        value={values.category}
        options={choices(CATEGORIES)}
        clearable={mode('category') !== 'required'}
        error={err('category')}
        onChange={id => {
          set({ category: id });
          clear('category');
        }}
      />
      )}
      <SectionTitle title="Address" />
      {asks('addressLine1') &&
        text(
          'House and street',
          'addressLine1',
          values.address.line1,
          t => set({ address: { ...values.address, line1: t } }),
          'address.line1',
          { maxLength: 200 },
        )}
      {asks('addressArea') &&
        text(
          'Area or landmark',
          'addressArea',
          values.address.line2,
          t => set({ address: { ...values.address, line2: t } }),
          'address.line2',
          { maxLength: 200 },
        )}
      {asks('addressCity') &&
        text(
          'City or village',
          'addressCity',
          values.address.city,
          t => set({ address: { ...values.address, city: t } }),
          'address.city',
          { maxLength: 80 },
        )}
      {asks('addressState') && (
        <ChoiceField
          label={star('State', 'addressState')}
          value={values.address.state}
          options={choices(STATES)}
          clearable={mode('addressState') !== 'required'}
          error={err('address.state')}
          onChange={id => {
            set({ address: { ...values.address, state: id } });
            clear('address.state');
          }}
        />
      )}
      {asks('addressPincode') &&
        text(
          'PIN code',
          'addressPincode',
          values.address.pincode,
          t =>
            set({
              address: { ...values.address, pincode: t.replace(/\D/g, '') },
            }),
          'address.pincode',
          { keyboardType: 'number-pad', maxLength: 6 },
        )}
      {placed('personal')}
    </>
  );

  const academic = (
    <>
      <ChoiceField
        label="Class *"
        value={values.classId}
        options={classes.map(c => ({ id: c.id, label: c.name }))}
        error={err('classId')}
        onChange={id => {
          const only = classes.find(c => c.id === id)?.sections;
          set({ classId: id, sectionId: only?.length === 1 ? only[0].id : '' });
          clear('classId', 'sectionId');
        }}
      />
      {/* The only section of a class is picked on its own and not named; it stands here only when it is not picked or is refused. */}
      {!!klass?.sections.length &&
        (klass.sections.length > 1 || !values.sectionId || !!err('sectionId')) && (
        <ChoiceField
          label="Section *"
          value={values.sectionId}
          options={klass.sections.map(s => ({ id: s.id, label: s.name }))}
          error={err('sectionId')}
          onChange={id => {
            set({ sectionId: id });
            clear('sectionId');
          }}
        />
      )}
      {text(
        'Roll number',
        'rollNumber',
        values.rollNumber,
        t => set({ rollNumber: t.replace(/\D/g, '') }),
        'rollNumber',
        { keyboardType: 'number-pad', maxLength: 3 },
      )}
      <ChoiceField
        label="Student"
        value={values.studentType}
        options={[
          { id: 'new', label: 'New student' },
          { id: 'old', label: 'Already in the school' },
        ]}
        onChange={id => set({ studentType: id === 'old' ? 'old' : 'new' })}
      />
      {asks('admissionDate') && (
        <DateField
          label={star('Admission date', 'admissionDate')}
          value={values.admissionDate}
          error={err('admissionDate')}
          onChange={d => {
            set({ admissionDate: d });
            clear('admissionDate');
          }}
        />
      )}
      <SectionTitle title="Previous school" />
      {asks('previousSchoolName') &&
        text(
          'School name',
          'previousSchoolName',
          values.previousSchool.name,
          t => set({ previousSchool: { ...values.previousSchool, name: t } }),
          'previousSchool.name',
          { maxLength: 150 },
        )}
      {asks('previousSchoolLastClass') &&
        text(
          'Last class there',
          'previousSchoolLastClass',
          values.previousSchool.lastClass,
          t =>
            set({ previousSchool: { ...values.previousSchool, lastClass: t } }),
          'previousSchool.lastClass',
          { maxLength: 40 },
        )}
      {asks('previousSchoolTcNumber') &&
        text(
          'TC number',
          'previousSchoolTcNumber',
          values.previousSchool.tcNumber,
          t =>
            set({ previousSchool: { ...values.previousSchool, tcNumber: t } }),
          'previousSchool.tcNumber',
          { maxLength: 40 },
        )}
      {asks('previousSchoolTcDate') && (
        <DateField
          label={star('TC date', 'previousSchoolTcDate')}
          value={values.previousSchool.tcDate}
          error={err('previousSchool.tcDate')}
          onChange={d => {
            set({ previousSchool: { ...values.previousSchool, tcDate: d } });
            clear('previousSchool.tcDate');
          }}
        />
      )}
      <SchoolBusFields
        on={values.busOn}
        routeId={values.busRouteId}
        error={err('busRouteId')}
        onChange={bus => {
          set({
            busOn: bus.on,
            busRouteId: bus.routeId,
            ...(bus.on ? {} : { transportRoute: '', transportStop: '' }),
          });
          clear('busRouteId');
        }}
      />
      {values.busOn && asks('transportRoute') && recordBox('transportRoute')}
      {values.busOn && asks('transportStop') && recordBox('transportStop')}
      {placed('academic')}
    </>
  );

  const lookUp = async (i: number, mobile: string) => {
    setGuardian(i, { lookedUp: mobile });
    try {
      const found = await admitApi.lookup(mobile);
      if (found) {
        setGuardian(i, {
          match: found,
          lookedUp: mobile,
          name: found.name,
          alternateMobile: found.alternateMobile ?? '',
          email: found.email ?? '',
          occupation: found.occupation ?? '',
        });
      }
    } catch {
      // The admission asks again: a parent already in the school is told then.
    }
  };
  // The parents an inquiry brought (the one who came, or a brother's or sister's): their numbers are looked up once, as if typed.
  const lookedUpFirst = useRef(false);
  useEffect(() => {
    if (lookedUpFirst.current || !inquiry) {
      return;
    }
    lookedUpFirst.current = true;
    values.guardians.forEach((g, i) => {
      if (isMobile(g.mobile) && g.mobile !== g.lookedUp) {
        void lookUp(i, g.mobile);
      }
    });
    // Once, as the form opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** A parent's Name, Alternate mobile, Email and Occupation: for a new parent, or for a relative's child that keeps its own parent. */
  const detailBoxes = (g: Draft, i: number) => {
    const at_ = (f: string) => `guardians.${i}.${f}`;
    return (
      <>
      <AppTextInput
        label={star('Name', 'guardianName')}
        value={g.name}
        autoCapitalize="words"
        maxLength={80}
        error={err(at_('name'))}
        onChangeText={t => {
          setGuardian(i, { name: t });
          clear(at_('name'));
        }}
      />
      <AppTextInput
        label="Alternate mobile"
        value={g.alternateMobile}
        keyboardType="number-pad"
        maxLength={10}
        error={err(at_('alternateMobile'))}
        onChangeText={t => {
          setGuardian(i, { alternateMobile: t.replace(/\D/g, '') });
          clear(at_('alternateMobile'));
        }}
      />
      <AppTextInput
        label="Email"
        value={g.email}
        keyboardType="email-address"
        autoCapitalize="none"
        error={err(at_('email'))}
        onChangeText={t => {
          setGuardian(i, { email: t.toLowerCase() });
          clear(at_('email'));
        }}
      />
      {asks('guardianOccupation') && (
        <AppTextInput
          label={star('Occupation', 'guardianOccupation')}
          value={g.occupation}
          maxLength={60}
          error={err(at_('occupation'))}
          onChangeText={t => {
            setGuardian(i, { occupation: t });
            clear(at_('occupation'));
          }}
        />
      )}
      </>
    );
  };

  const guardian = (g: Draft, i: number) => {
    const at_ = (f: string) => `guardians.${i}.${f}`;
    return (
      <Card key={g.key} style={g.isPrimary ? { ...styles.group, ...styles.primaryCard } : styles.group}>
        <View style={styles.head}>
          <AppText size={14} weight={700} style={styles.flex}>
            {g.isPrimary ? 'Primary parent' : `Parent ${i + 1}`}
          </AppText>
          {i > 0 && (
            <AppButton
              title="Remove"
              ghost
              onPress={() =>
                setValues(v => ({
                  ...v,
                  guardians: v.guardians.filter((_, n) => n !== i),
                }))
              }
            />
          )}
        </View>
        <ChoiceField
          label="Relation *"
          value={g.relation}
          options={choices(RELATIONS)}
          error={err(at_('relation'))}
          onChange={id => {
            setGuardian(i, { relation: id as Relation });
            clear(at_('relation'));
          }}
        />
        <AppTextInput
          label={g.isPrimary ? star('Mobile number', 'guardianMobile') : 'Mobile number'}
          value={g.mobile}
          keyboardType="number-pad"
          maxLength={10}
          error={g.match && g.sibling === false ? numberTaken(g.match) : err(at_('mobile'))}
          onChangeText={t => {
            const mobile = t.replace(/\D/g, '');
            setGuardian(i, {
              mobile,
              sibling: undefined,
              familyRelation: undefined,
              ...(g.match && mobile !== g.match.mobile ? { match: null, name: '', alternateMobile: '', email: '', occupation: '' } : {}),
            });
            clear(at_('mobile'));
            if (isMobile(mobile) && mobile !== g.lookedUp) {
              void lookUp(i, mobile);
            }
          }}
        />
        {/* What Primary means, in one line, as on the website (2026-12-27, owner). */}
        {g.isPrimary && (
          <View style={styles.primaryNote}>
            <Icon name="phone" size={15} color={tones.blue[0]} />
            <AppText size={12} weight={700} color={tones.blue[0]} style={styles.flex}>
              {PRIMARY_MEANS}
            </AppText>
          </View>
        )}
        {g.match ? (
          <View style={styles.found}>
            <AppText size={13} weight={700}>
              {g.match.name} is already in your school
            </AppText>
            <AppText size={12} color={colors.muted}>
              {g.match.children.length
                ? `Parent of ${g.match.children
                    .map(c => c.name)
                    .join(', ')}.`
                : 'Their details are kept as they are.'}
            </AppText>
            {g.match.children.length > 0 && !answeredElsewhere(values.guardians, i) && (
              <>
                <ChoiceField
                  label={`Is this child related to ${childrenOf(g.match)}? *`}
                  value={g.sibling === undefined ? '' : g.sibling ? 'Yes' : 'No'}
                  options={choices(['Yes', 'No'])}
                  onChange={id => {
                    setGuardian(i, { sibling: id === 'Yes', familyRelation: undefined });
                    clear(at_('mobile'));
                  }}
                />
                {g.sibling && (
                  <FamilyRelationField
                    value={g.familyRelation ?? ''}
                    error={err(at_('familyRelation'))}
                    onChange={relation => {
                      setGuardian(i, { familyRelation: relation });
                      clear(at_('familyRelation'));
                    }}
                  />
                )}
              </>
            )}
            <AppButton
              title="Not this person"
              ghost
              onPress={() =>
                setGuardian(i, { match: null, name: '', alternateMobile: '', email: '', occupation: '', sibling: undefined, familyRelation: undefined })
              }
            />
          </View>
        ) : null}
        {(!g.match || ownDetails(values.guardians, i)) && detailBoxes(g, i)}
        {i > 0 && (
          <ToggleRow
            label="Primary contact"
            value={g.isPrimary}
            onChange={on =>
              setValues(v => ({
                ...v,
                guardians: v.guardians.map((x, n) => ({
                  ...x,
                  isPrimary: on
                    ? n === i
                    : n === 0
                    ? true
                    : x.isPrimary && n !== i,
                })),
              }))
            }
          />
        )}
      </Card>
    );
  };

  const parents = (
    <>
      {err('guardians') && (
        <AppText size={12} weight={600} color={colors.danger}>
          {err('guardians')}
        </AppText>
      )}
      {values.guardians.map(guardian)}
      {values.guardians.length < MAX_GUARDIANS && (
        <AppButton
          title="Add a parent or guardian"
          ghost
          icon="plus"
          onPress={() => {
            const taken = new Set(values.guardians.map(g => g.relation));
            const relation: Relation = !taken.has('Father')
              ? 'Father'
              : !taken.has('Mother')
              ? 'Mother'
              : 'Guardian';
            setValues(v => ({
              ...v,
              guardians: [...v.guardians, newGuardian(false, relation)],
            }));
          }}
        />
      )}
      {placed('parents')}
    </>
  );

  return (
    <>
      <TopOn value={step.key} />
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
          : step.key === 'academic'
          ? academic
          : step.key === 'parents'
          ? parents
          : placed(step.key)}
      </View>
      <View style={styles.actions}>
        {at > 0 && (
          <View style={styles.flex}>
            <AppButton title="Back" ghost onPress={() => setAt(at - 1)} />
          </View>
        )}
        <View style={styles.flex}>
          <AppButton
            title={last ? 'Admit' : 'Next'}
            loading={sending}
            onPress={last ? admit : next}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { gap: 12 },
  group: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  found: { gap: 6 },
  /** The primary parent's card: a blue border, as on the website. */
  primaryCard: { borderWidth: 2, borderColor: tones.blue[0] },
  primaryNote: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 8, borderWidth: 1, borderColor: '#bcd0ff', backgroundColor: tones.blue[1], paddingHorizontal: 10, paddingVertical: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 4, marginBottom: 12 },
});
