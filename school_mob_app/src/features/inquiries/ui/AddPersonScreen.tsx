/**
 * Add a teacher, a staff member or anyone else who came (2026-12-08, owner: "teacher jitne aate h unka data ... same for others"): the name, the
 * mobile number, what they came for and a note, with a resume from the phone's files if they left one (optional). Saved, it offers the next one.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import {
  fileSizeText,
  pickResume,
  resumeProblem,
  type PickedResume,
} from '@/core/device/resume';
import { colors } from '@/core/theme/theme';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { showToast } from '@/shared/ui/toast';
import { confirmWhatsApp } from '@/features/accounts/confirmWhatsApp';
import { inquiryApi, THANKS } from '../api';
import {
  checkPerson,
  emptyPerson,
  PERSON_TEXT,
  personInput,
  personKeyOfPath,
  type PersonKind,
  type PersonProblems,
  type PersonValues,
} from '../model';

const WRONG = 'Some boxes need a change: see the messages in red.';

export function AddPersonScreen({
  kind,
  onBack,
}: {
  kind: PersonKind;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const words = PERSON_TEXT[kind];
  const [values, setValues] = useState<PersonValues>(emptyPerson);
  const [problems, setProblems] = useState<PersonProblems>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Counts the refusals: what is wrong is said at the top of the page.
  const [refusals, setRefusals] = useState(0);
  const [sending, setSending] = useState(false);
  const [saved, setSaved] = useState<{
    id: string;
    name: string;
    mobile: string;
  } | null>(null);
  const [thanking, setThanking] = useState(false);
  const [resume, setResume] = useState<PickedResume | null>(null);
  const [resumeError, setResumeError] = useState<string | null>(null);

  async function chooseResume() {
    setResumeError(null);
    try {
      const file = await pickResume();
      if (!file) {
        return;
      }
      const wrong = resumeProblem(file);
      if (wrong) {
        setResumeError(wrong);
        return;
      }
      setResume(file);
    } catch {
      setResumeError('The file could not be opened. Please try again.');
    }
  }

  const set = (key: keyof PersonValues, value: string) => {
    setValues(v => ({
      ...v,
      [key]: key === 'mobile' ? value.replace(/[^\d+ -]/g, '') : value,
    }));
    setFormError(null);
    setProblems(({ [key]: _gone, ...rest }) => rest);
  };

  // A resume given is locked (docs/requests.md): "Are you sure?" first; a new one later takes the school admin's leave.
  const { askSure } = useChangeLock(false);

  function save() {
    const wrong = checkPerson(values);
    if (Object.keys(wrong).length > 0) {
      setProblems(wrong);
      setFormError(WRONG);
      setRefusals(n => n + 1);
      return;
    }
    if (resume) {
      askSure('the resume', () => void saveNow());
    } else {
      void saveNow();
    }
  }

  async function saveNow() {
    setSending(true);
    try {
      const done = await inquiryApi.addPerson(personInput(kind, values));
      let note = `${done.name} saved`;
      if (resume) {
        try {
          await inquiryApi.saveResume(done.id, resume);
        } catch (e) {
          note = `${done.name} is saved, but the resume was not: ${
            refusalOf(e).message
          }`;
        }
      }
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(note);
      setSaved(done);
    } catch (e) {
      const refusal = refusalOf(e);
      const mine: PersonProblems = {};
      for (const d of refusal.details) {
        const key = typeof d.path === 'string' ? personKeyOfPath(d.path) : null;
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

  const text = (label: string, key: keyof PersonValues, extra: object = {}) => (
    <AppTextInput
      label={label}
      value={values[key]}
      onChangeText={t => set(key, t)}
      error={problems[key] ?? null}
      {...extra}
    />
  );

  return (
    <PageScreen title={words.title} onBack={onBack}>
      <TopOn value={`${saved?.id ?? ''}-${refusals}`} />
      {saved ? (
        <>
          <Card style={styles.group}>
            <AppText size={15} weight={700}>
              {saved.name} is saved
            </AppText>
            <AppText size={13} color={colors.muted}>
              On the Inquiries list, under {words.tab}.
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
                  () => inquiryApi.thank(saved.id, true),
                  setThanking,
                  saved.name,
                )
              }
            />
          </FeatureGate>
          <AppButton
            title="Add another"
            icon="plus"
            onPress={() => {
              setValues(emptyPerson());
              setProblems({});
              setResume(null);
              setResumeError(null);
              setSaved(null);
            }}
          />
          <AppButton title="Done" ghost onPress={onBack} />
        </>
      ) : (
        <>
          <View style={styles.top} />
          {!!formError && (
            <AppText size={13} weight={600} color={colors.danger}>
              {formError}
            </AppText>
          )}
          <View style={styles.body}>
            {text('Name *', 'name', { autoCapitalize: 'words', maxLength: 80 })}
            {text('Mobile number *', 'mobile', {
              keyboardType: 'number-pad',
              maxLength: 16,
            })}
            {text(words.wants, 'wants', {
              placeholder: words.wantsExample,
              maxLength: 80,
            })}
            {text('Email', 'email', {
              keyboardType: 'email-address',
              autoCapitalize: 'none',
              maxLength: 120,
            })}
            {text('Note', 'notes', {
              multiline: true,
              maxLength: 500,
              style: styles.note,
            })}
            <AppText size={13} weight={600}>
              Resume{' '}
              <AppText size={13} color={colors.muted}>
                (optional)
              </AppText>
            </AppText>
            {resume ? (
              <Card style={styles.file}>
                <View style={styles.flex}>
                  <AppText size={14} weight={600} numberOfLines={1}>
                    {resume.name}
                  </AppText>
                  <AppText size={12} color={colors.muted}>
                    {fileSizeText(resume.size)}
                  </AppText>
                </View>
                <AppButton
                  title="Remove"
                  ghost
                  onPress={() => setResume(null)}
                />
              </Card>
            ) : (
              <FeatureGate features={['documentUpload']}>
              <AppButton
                title="Choose resume"
                icon="file"
                ghost
                onPress={() => void chooseResume()}
              />
              </FeatureGate>
            )}
            {!!resumeError && (
              <AppText size={12} color={colors.danger}>
                {resumeError}
              </AppText>
            )}
          </View>
          <View style={styles.actions}>
            <AppButton title="Save" loading={sending} onPress={save} />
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
  note: { minHeight: 90, textAlignVertical: 'top' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  flex: { flex: 1 },
  actions: { marginTop: 4, marginBottom: 12 },
});
