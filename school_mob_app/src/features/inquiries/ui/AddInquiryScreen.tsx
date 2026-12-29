/**
 * Add inquiry: the family, the child, the class they ask for and when to ring them again. Saved, it offers the next one at once, so the
 * desk writes down as many families as come.
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { colors } from '@/core/theme/theme';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { showToast } from '@/shared/ui/toast';
import { confirmWhatsApp } from '@/features/accounts/confirmWhatsApp';
import { FeatureGate } from '@/shared/ui/FeatureGate';
import { inquiryApi, THANKS, type SavedInquiry } from '../api';
import {
  addDays,
  check,
  CHILD_GENDERS,
  emptyInquiry,
  keyOfPath,
  SOURCES,
  todayInIndia,
  toInput,
  type InquiryProblems,
  type InquiryValues,
} from '../model';

const WRONG = 'Some boxes need a change: see the messages in red.';

export function AddInquiryScreen({ onBack }: { onBack: () => void }) {
  const client = useQueryClient();
  const classes = useQuery({
    queryKey: ['inquiries', 'classes'],
    queryFn: inquiryApi.classes,
    staleTime: 5 * 60_000,
  });
  const [values, setValues] = useState<InquiryValues>(emptyInquiry);
  const [problems, setProblems] = useState<InquiryProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Counts the refusals: what is wrong is said at the top of the page.
  const [refusals, setRefusals] = useState(0);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<SavedInquiry | null>(null);
  const [thanking, setThanking] = useState(false);
  const today = todayInIndia();

  const set = (patch: Partial<InquiryValues>, key: keyof InquiryValues) => {
    setValues(v => ({ ...v, ...patch }));
    setFormError(null);
    setProblems(({ [key]: _gone, ...rest }) => rest);
  };
  const problem = (key: keyof InquiryValues) => problems[key] ?? null;

  async function save() {
    const wrong = check(values, today);
    if (Object.keys(wrong).length > 0) {
      setProblems(wrong);
      setFormError(WRONG);
      setRefusals(n => n + 1);
      return;
    }
    setProblems({});
    setFormError(null);
    setSending(true);
    try {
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
      setRefusals(n => n + 1);
    } finally {
      setSending(false);
    }
  }

  const text = (
    label: string,
    key: keyof InquiryValues,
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
    <PageScreen title="Add inquiry" onBack={onBack}>
      <TopOn value={`${saved?.id ?? ''}-${refusals}`} />
      {saved ? (
        <>
          <Card style={styles.group}>
            <AppText size={15} weight={700}>
              Inquiry {saved.number} is saved
            </AppText>
            <AppText size={13} color={colors.muted}>
              {saved.childName} is on the Inquiries list.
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
            {text('Email', 'email', {
              keyboardType: 'email-address',
              autoCapitalize: 'none',
              maxLength: 120,
            })}

            <SectionTitle title="Child" />
            {text("Child's name *", 'childName', {
              autoCapitalize: 'words',
              maxLength: 80,
            })}
            {(classes.data?.length ?? 0) > 0 && (
              <ChoiceField
                label="Class wanted"
                value={values.classId}
                options={(classes.data ?? []).map(c => ({
                  id: c.id,
                  label: c.name,
                }))}
                clearable
                placeholder="Not decided"
                onChange={id => set({ classId: id }, 'classId')}
              />
            )}
            <DateField
              label="Child's date of birth"
              value={values.childDob}
              error={problem('childDob')}
              onChange={d => set({ childDob: d }, 'childDob')}
            />
            <ChoiceField
              label="Boy or girl"
              value={values.childGender}
              options={CHILD_GENDERS}
              clearable
              placeholder="Not said"
              onChange={id => set({ childGender: id }, 'childGender')}
            />
            {text('For the session', 'session', {
              placeholder: '2027-2028',
              maxLength: 20,
            })}
            {text('Present school', 'previousSchool', { maxLength: 120 })}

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
              title="Save inquiry"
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
  flex: { flex: 1 },
  note: { minHeight: 90, textAlignVertical: 'top' },
  actions: { marginTop: 4, marginBottom: 12 },
});
