/**
 * Add staff (2026-12-07, owner: a button on the Staff list like Add student and Add teacher): the person, their address and their role,
 * on one page like the website. "Give login access" is on as it opens: their email is the login and an invitation goes to it.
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
import {
  ChipsField,
  ChoiceField,
  DateField,
  ToggleRow,
} from '@/shared/ui/forms';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { useScrollTop, useToWrong } from '@/shared/ui/scrollTop';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { OwnFieldBox } from '@/features/teachers/add/ui/OwnFieldBox';
import { personBusApi } from '@/features/personbus/api';
import { PersonBusFields } from '@/features/personbus/ui/PersonBusFields';
import { staffAddApi, type AddedStaff, type StaffSetup } from '../api';
import { RoleAboveSheet } from './RoleAboveSheet';
import {
  allAccess,
  check,
  emptyStaff,
  keyOfPath,
  LEADER_ROLES,
  toggleAccess,
  MAX_ROLE_OTHER,
  NON_TEACHING_ROLES,
  STAFF_ROLES,
  staffModeOf,
  staffOwnAsked,
  toInput,
  type StaffDetail,
  type StaffProblems,
  type StaffValues,
} from '../model';

const NO_ROUTE = 'Choose the school bus route, or switch the bus off.';
const GENDERS = ['Male', 'Female', 'Other'].map(id => ({ id, label: id }));
const WRONG = 'Some boxes need a change: see the messages in red.';

export function AddStaffScreen({ onBack }: { onBack: () => void }) {
  const setup = useQuery({
    queryKey: ['staff', 'add-staff-setup'],
    queryFn: staffAddApi.setup,
    staleTime: 60_000,
  });
  return (
    <PageScreen title="Add staff" onBack={onBack}>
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

function Form({ setup, onBack }: { setup: StaffSetup; onBack: () => void }) {
  const client = useQueryClient();
  const toTop = useScrollTop();
  const toWrong = useToWrong();
  const [values, setValues] = useState<StaffValues>(emptyStaff);
  const [problems, setProblems] = useState<StaffProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<AddedStaff | null>(null);
  const [bus, setBus] = useState({ on: false, routeId: '' });
  const [asking, setAsking] = useState(false);

  // The school's own roles before Other, as on the website.
  const roles = useMemo(
    () => [
      // The people who run the school are offered only to someone above them.
      ...STAFF_ROLES.filter(
        r =>
          r.id !== 'other' &&
          (!LEADER_ROLES.includes(r.id) ||
            setup.leaders?.roles.some(l => l.key === r.id)),
      ),
      ...setup.named.map(r => ({ id: r.key, label: r.label })),
      { id: 'other', label: 'Other (write the name)' },
    ],
    [setup.named, setup.leaders],
  );
  // What one of them may do: everything until a box is turned off.
  const access = setup.leaders?.roles.some(r => r.key === values.role)
    ? setup.leaders
    : null;
  const all = access ? allAccess(access) : [];
  const above = setup.leaders?.adminPost
    ? setup.leaders.roles.find(r => r.key === values.role && r.above)
    : undefined;
  const ticked = values.access ?? all;

  const set = (
    patch: Partial<StaffValues>,
    ...cleared: (keyof StaffValues)[]
  ) => {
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
  const problem = (key: string) => problems[key] ?? null;
  // What the school asks (Staff > Manage fields): a detail not asked has no box, a mandatory one has the star.
  const shown = (d: StaffDetail) => staffModeOf(setup.settings, d) !== 'hidden';
  const star = (label: string, d: StaffDetail) =>
    staffModeOf(setup.settings, d) === 'required' ? `${label} *` : label;
  const own = staffOwnAsked(setup.settings);

  function submit() {
    const wrong = check(values, setup.settings);
    if (Object.keys(wrong).length > 0) {
      setProblems(wrong);
      setFormError(WRONG);
      toWrong(true);
      return;
    }
    if (values.role !== 'driver' && bus.on && !bus.routeId) {
      setFormError(NO_ROUTE);
      toWrong(true);
      return;
    }
    if (above) {
      setAsking(true);
      return;
    }
    void send();
  }

  async function send(reason?: string) {
    setAsking(false);
    setProblems({});
    setSending(true);
    setFormError(null);
    try {
      const done = await staffAddApi.add(
        toInput(values, setup.named, setup.leaders, setup.settings),
      );
      if (values.role !== 'driver' && bus.on && bus.routeId) {
        // The person is added already; a bus that did not save is said, and set from their row.
        await personBusApi
          .set('staff', done.id, bus.routeId)
          .catch(() =>
            showToast(
              'Added, but the school bus did not save. Set it from the Staff list.',
            ),
          );
      }
      // Their own role: a request that is refused is said; the person stays added.
      if (reason && above) {
        await staffAddApi
          .askRole({ role: above.label, reason })
          .then(() => showToast('Your role change request is sent to EduCentrex'))
          .catch(e => showToast(refusalOf(e).message));
      }
      void client.invalidateQueries({ queryKey: ['staff'] });
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(`${done.name} added`);
      setAdded(done);
      toTop();
    } catch (e) {
      const refusal = refusalOf(e);
      const mine: StaffProblems = {};
      for (const d of refusal.details) {
        const key = typeof d.path === 'string' ? keyOfPath(d.path) : null;
        if (key && typeof d.message === 'string') {
          mine[key] ??= d.message;
        }
      }
      if (Object.keys(mine).length > 0) {
        setProblems(mine);
        setFormError(WRONG);
        toWrong(true);
      } else {
        setFormError(refusal.message);
        toTop();
      }
    } finally {
      setSending(false);
    }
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
          title="Add another staff member"
          icon="plus"
          onPress={() => {
            setValues(emptyStaff());
            setBus({ on: false, routeId: '' });
            setProblems({});
            setAdded(null);
          }}
        />
        <AppButton title="Done" ghost onPress={onBack} />
      </>
    );
  }

  const text = (
    label: string,
    key: keyof StaffValues,
    extra: object = {},
    digits = false,
  ) => (
    <AppTextInput
      label={label}
      value={String(values[key])}
      onChangeText={t =>
        set(
          { [key]: digits ? t.replace(/\D/g, '') : t } as Partial<StaffValues>,
          key,
        )
      }
      error={problem(key)}
      {...extra}
    />
  );

  return (
    <>
      {/* Keeps the first heading clear of the header, as on the list pages. */}
      <View style={styles.top} />
      {!!formError && (
        <AppText size={13} weight={600} color={colors.danger}>
          {formError}
        </AppText>
      )}
      <View style={styles.body}>
        <SectionTitle title="Staff member" />
        {text('Name *', 'name', { autoCapitalize: 'words', maxLength: 100 })}
        {shown('mobile') &&
          text(
            star('Mobile number', 'mobile'),
            'mobile',
            { keyboardType: 'number-pad', maxLength: 10 },
            true,
          )}
        {shown('gender') && (
        <ChoiceField
          label={star('Gender', 'gender')}
          value={values.gender}
          options={GENDERS}
          clearable
          error={problem('gender')}
          onChange={id => set({ gender: id }, 'gender')}
        />
        )}
        {shown('dateOfBirth') && (
        <DateField
          label={star('Date of birth', 'dateOfBirth')}
          value={values.dateOfBirth}
          error={problem('dateOfBirth')}
          onChange={d => set({ dateOfBirth: d }, 'dateOfBirth')}
        />
        )}
        {/* A login is the email: its box stays while one is being given. */}
        {(shown('email') || values.giveLogin) &&
          text(values.giveLogin ? 'Email *' : star('Email', 'email'), 'email', {
            keyboardType: 'email-address',
            autoCapitalize: 'none',
            maxLength: 254,
          })}
        <ToggleRow
          label="Give login access"
          value={values.giveLogin}
          onChange={on => set({ giveLogin: on }, 'email')}
        />

        <SectionTitle title="Role" />
        <ChoiceField
          label="Role *"
          value={values.role}
          options={roles}
          error={problem('role')}
          onChange={id =>
            set(
              {
                role: id,
                ...(id === 'other' ? {} : { roleOther: '' }),
                // A post that does not teach cannot also be a teacher (2026-12-27, owner).
                ...(NON_TEACHING_ROLES.includes(id) ? { alsoTeacher: false, subjectIds: [] } : {}),
              },
              'role',
              'roleOther',
            )
          }
        />
        {values.role === 'other' &&
          text('Role name *', 'roleOther', {
            autoCapitalize: 'words',
            maxLength: MAX_ROLE_OTHER,
          })}
        {/* Only for staff who can teach: not for a driver, guard, peon or housekeeping, as on the website. */}
        {!NON_TEACHING_ROLES.includes(values.role) && (
          <ToggleRow
            label="Also a teacher"
            value={values.alsoTeacher}
            onChange={on => set({ alsoTeacher: on }, 'subjectIds')}
          />
        )}
        {values.alsoTeacher && setup.subjects.length > 0 && (
          <ChipsField
            label="Subjects they teach"
            options={setup.subjects.map(s => ({ id: s.id, label: s.name }))}
            values={values.subjectIds}
            error={problem('subjectIds')}
            onChange={ids => set({ subjectIds: ids }, 'subjectIds')}
          />
        )}
        {shown('designation') &&
          text(star('Designation', 'designation'), 'designation', {
            maxLength: 60,
          })}
        {shown('employeeCode') &&
          text(star('Employee code', 'employeeCode'), 'employeeCode', {
            autoCapitalize: 'characters',
            maxLength: 20,
          })}
        {shown('joiningDate') && (
          <DateField
            label={star('Joining date', 'joiningDate')}
            value={values.joiningDate}
            error={problem('joiningDate')}
            onChange={d => set({ joiningDate: d }, 'joiningDate')}
          />
        )}
        {own.length > 0 && <SectionTitle title="Your own fields" />}
        {own.map(f => (
          <OwnFieldBox
            key={f.key}
            field={f}
            value={values.own[f.key]}
            error={problem(`custom.${f.key}`)}
            onChange={v => {
              set({ own: { ...values.own, [f.key]: v } });
              setProblems(p => ({ ...p, [`custom.${f.key}`]: undefined }));
            }}
          />
        ))}

        {access && (
          <>
            <SectionTitle title="Access" />
            {access.subscription && (
              <ToggleRow
                label="Subscription: see the plan and pay"
                value={values.subscription}
                onChange={on => set({ subscription: on })}
              />
            )}
            <ToggleRow
              label="All access"
              value={ticked.length === all.length}
              onChange={on => set({ access: on ? all : [] })}
            />
            {access.groups.map(group => (
              <View key={group.key} style={styles.group}>
                <AppText size={12.5} weight={700} color={colors.muted}>
                  {group.label}
                </AppText>
                {group.items.map(item => (
                  <ToggleRow
                    key={item.key}
                    label={item.label}
                    value={ticked.includes(item.key)}
                    onChange={on =>
                      set({ access: toggleAccess(ticked, item.key, on, all) })
                    }
                  />
                ))}
              </View>
            ))}
          </>
        )}

        {/* A driver drives the bus: no School bus for them, as on the website (2026-12-27, owner). */}
        {values.role !== 'driver' && (
          <PersonBusFields
            on={bus.on}
            routeId={bus.routeId}
            error={formError === NO_ROUTE ? 'Choose the route' : null}
            onChange={next => {
              setBus(next);
              setFormError(null);
            }}
          />
        )}

        {(shown('address') ||
          shown('city') ||
          shown('state') ||
          shown('pincode')) && <SectionTitle title="Address" />}
        {shown('address') &&
          text(star('House and street', 'address'), 'addressLine1', {
            maxLength: 200,
          })}
        {shown('city') &&
          text(star('City or village', 'city'), 'city', { maxLength: 80 })}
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
          text(
            star('PIN code', 'pincode'),
            'pincode',
            { keyboardType: 'number-pad', maxLength: 6 },
            true,
          )}
      </View>
      <View style={styles.actions}>
        <AppButton
          title="Add staff"
          icon="userplus"
          loading={sending}
          onPress={submit}
        />
      </View>
      {asking && above && (
        <RoleAboveSheet
          adminPost={setup.leaders!.adminPost!}
          role={above.label}
          waiting={setup.waiting}
          onAdd={reason => void send(reason)}
          onClose={() => setAsking(false)}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  top: { height: 34 },
  body: { gap: 12 },
  group: { gap: 8 },
  actions: { marginTop: 4, marginBottom: 12 },
});
