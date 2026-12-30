/**
 * Make a joining or experience letter for a teacher or staff member: the post and the days come from their record, the school's selected
 * template is filled with them, and the text can be changed before it is made (like the website's Make letter window).
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { authedApi, unwrap } from '@/core/network/apiClient';
import { colors } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { useToWrong } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import {
  checkLetter,
  fillLetter,
  LETTER_NAMES,
  letterInput,
  letterWords,
  MAX_LETTER_BODY,
  MAX_LETTER_LINE,
  MAX_POST,
  type LetterBoxes,
  type LetterKind,
  type LetterPerson,
  type LetterPersonType,
  type LetterProblems,
  type LettersOverview,
} from '../letterModel';

export function MakeLetterScreen({
  type,
  personId,
  kind,
  onBack,
  onDone,
}: {
  type: LetterPersonType;
  personId: string;
  kind: LetterKind;
  onBack: () => void;
  onDone: () => void;
}) {
  const overview = useQuery({
    queryKey: ['letters', 'overview'],
    queryFn: async () =>
      unwrap<LettersOverview>((await authedApi.get('/letters')).data),
  });
  const person = overview.data?.people.find(
    p => p.type === type && p.id === personId,
  );
  return (
    <PageScreen title={LETTER_NAMES[kind]} sub={person?.name} onBack={onBack}>
      {overview.isPending ? (
        <>
          <Skeleton height={90} />
          <Skeleton height={200} />
        </>
      ) : !overview.data ? (
        <ErrorCard
          error={overview.error}
          onRetry={() => void overview.refetch()}
        />
      ) : !person ? (
        <Note text="This person is not in the list of letters." tone="red" />
      ) : (
        <Form
          overview={overview.data}
          person={person}
          kind={kind}
          onDone={onDone}
        />
      )}
    </PageScreen>
  );
}

function Form({
  overview,
  person,
  kind,
  onDone,
}: {
  overview: LettersOverview;
  person: LetterPerson;
  kind: LetterKind;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const joining = kind === 'joining';
  const today = todayInIndia();
  const [boxes, setBoxes] = useState<LetterBoxes>({
    post: person.post,
    joiningDate: person.joiningDate ?? '',
    lastDay: joining ? '' : today,
    salary: '',
    probation: '',
    timing: '',
  });
  /** The letter as it was rewritten; null while it follows the template and the boxes. */
  const [own, setOwn] = useState<string | null>(null);
  const toWrong = useToWrong();
  const [problems, setProblems] = useState<LetterProblems>({});
  const [refused, setRefused] = useState<string | null>(null);

  const filled = useMemo(
    () =>
      fillLetter(
        overview.templates[kind].body,
        letterWords(person, overview.schoolName, boxes),
      ),
    [overview, person, kind, boxes],
  );
  const body = own ?? filled;
  const set = (patch: Partial<LetterBoxes>) => {
    setBoxes(b => ({ ...b, ...patch }));
    setProblems({});
  };

  const make = useMutation({
    mutationFn: async () =>
      unwrap<{ number: string }>(
        (
          await authedApi.post(
            `/letters/people/${person.type}/${person.id}`,
            letterInput(kind, boxes, body),
          )
        ).data,
      ),
    onSuccess: made => {
      showToast(
        joining && person.hasLogin
          ? `Letter sent to ${person.name}`
          : `${made.number} is made`,
      );
      void client.invalidateQueries({ queryKey: ['letters'] });
      void client.invalidateQueries({ queryKey: ['page'] });
      onDone();
    },
    onError: e => {
      const said = refusalOf(e);
      const fields = Object.fromEntries(
        said.details.map(d => [String(d.path), String(d.message)]),
      ) as LetterProblems;
      setProblems(fields);
      toWrong();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    const found = checkLetter(kind, boxes, body, today);
    setProblems(found);
    toWrong();
    setRefused(null);
    if (Object.keys(found).length === 0) {
      make.mutate();
    }
  };

  return (
    <>
      <Card style={styles.card}>
        <AppTextInput
          label="Post *"
          value={boxes.post}
          maxLength={MAX_POST}
          onChangeText={t => set({ post: t })}
          error={problems.post}
        />
        <DateField
          label="Joining date *"
          value={boxes.joiningDate}
          onChange={d => set({ joiningDate: d })}
          error={problems.joiningDate}
        />
        {joining ? (
          <>
            <AppTextInput
              label="Salary"
              placeholder="Rs. 25,000 per month"
              value={boxes.salary}
              maxLength={MAX_LETTER_LINE}
              onChangeText={t => set({ salary: t })}
              error={problems.salary}
            />
            <AppTextInput
              label="Probation period"
              placeholder="6 months"
              value={boxes.probation}
              maxLength={MAX_LETTER_LINE}
              onChangeText={t => set({ probation: t })}
              error={problems.probation}
            />
            <AppTextInput
              label="School timing"
              placeholder="8:00 AM to 2:00 PM"
              value={boxes.timing}
              maxLength={MAX_LETTER_LINE}
              onChangeText={t => set({ timing: t })}
              error={problems.timing}
            />
          </>
        ) : (
          <DateField
            label="Last working day *"
            value={boxes.lastDay}
            onChange={d => set({ lastDay: d })}
            error={problems.lastDay}
          />
        )}
      </Card>
      <Card style={styles.card}>
        <AppTextInput
          label="Letter"
          value={body}
          multiline
          maxLength={MAX_LETTER_BODY}
          onChangeText={t => {
            setOwn(t);
            setProblems(p => ({ ...p, body: undefined }));
          }}
          error={problems.body}
          style={styles.letter}
        />
        <AppText size={11.5} color={colors.muted}>
          Template: {overview.templates[kind].name}
        </AppText>
        {own !== null && (
          <AppButton
            title="Fill again from the template"
            ghost
            onPress={() => setOwn(null)}
          />
        )}
      </Card>
      {refused && <Note text={refused} tone="red" />}
      <AppButton
        title={joining && person.hasLogin ? 'Send letter' : 'Make letter'}
        icon="mail"
        loading={make.isPending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  letter: { minHeight: 240, textAlignVertical: 'top' },
});
