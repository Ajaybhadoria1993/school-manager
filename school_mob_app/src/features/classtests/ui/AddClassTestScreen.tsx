/**
 * Add a class test: the class and subject the teacher may set it for, the day, the topic and what it is out of. The class teacher, the school and the
 * parents are told. With `testId` it changes that test (2026-12-13): the day, the topic and the marks; its class and subject stay.
 */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, todayInIndia } from '@/core/utils/dates';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { ToWrong, useRefusals } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { useDiscardGuard } from '@/shared/ui/discard';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { classTestsApi } from '../api';
import { newTestProblems, unitKey, type NewTestProblems } from '../model';

export function AddClassTestScreen({
  testId,
  onBack,
}: {
  testId?: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const units = useQuery({
    queryKey: ['classtests', 'units'],
    queryFn: classTestsApi.units,
    enabled: !testId,
    gcTime: 0,
  });
  const saved = useQuery({
    queryKey: ['classtests', 'sheet', testId],
    queryFn: () => classTestsApi.sheet(testId!),
    enabled: !!testId,
  });
  const [unit, setUnit] = useState('');
  const [subject, setSubject] = useState('');
  // null = not typed yet: the box shows what the test has, or a new test's own start.
  const [typedDate, setDate] = useState<string | null>(null);
  const [typedTopic, setTopic] = useState<string | null>(null);
  const [typedOut, setOut] = useState<string | null>(null);
  const topic = typedTopic ?? saved.data?.topic ?? '';
  const out =
    typedOut ?? (saved.data ? String(saved.data.maxMarks) : '');
  const [refusals, refuse] = useRefusals();
  const [problems, setProblems] = useState<NewTestProblems>({});
  const [refused, setRefused] = useState<string | null>(null);

  const list = units.data ?? [];
  // A single class is not asked: it is the one.
  const chosen =
    list.find(u => unitKey(u) === unit) ?? (list.length === 1 ? list[0] : null);
  const subjects = chosen?.subjects ?? [];
  const subjectId =
    subjects.find(s => s.id === subject)?.id ??
    (subjects.length === 1 ? subjects[0].id : '');
  // The days that class has no school (the whole school's until a class is chosen): they are not offered.
  const classId = testId ? saved.data?.classId : chosen?.classId;
  const closed = useQuery({
    queryKey: ['classtests', 'daysoff', classId ?? ''],
    queryFn: () => classTestsApi.daysOff(classId),
  });
  const reasons = new Map((closed.data ?? []).map(d => [d.date, d.reason]));
  const words = new Map((closed.data ?? []).map(d => [d.date, d.message]));
  // A new test starts on the next school day: today, unless today is off.
  let start = todayInIndia();
  while (reasons.has(start)) {
    start = addDays(start, 1);
  }
  const date = typedDate ?? saved.data?.date ?? start;

  const save = useMutation({
    mutationFn: async () => {
      const body = { date, topic: topic.trim(), maxMarks: Number(out) };
      if (testId) {
        await classTestsApi.update(testId, body);
      } else {
        await classTestsApi.add({
          classId: chosen!.classId,
          sectionId: chosen!.sectionId,
          subjectId,
          ...body,
        });
      }
    },
    onSuccess: () => {
      showToast(
        testId
          ? 'Test changed.'
          : 'Test added. The class teacher, the school and the parents are told.',
      );
      void client.invalidateQueries({ queryKey: ['classtests'] });
      void client.invalidateQueries({ queryKey: ['page'] });
      leaveSaved();
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: NewTestProblems = {};
      for (const d of said.details) {
        const key = String(d.path);
        const mine =
          key === 'maxMarks' ? 'out' : key === 'subjectId' ? 'subject' : key;
        fields[mine as keyof NewTestProblems] = String(d.message);
      }
      setProblems(fields);
      refuse();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const changed =
    unit !== '' ||
    subject !== '' ||
    date !== (saved.data?.date ?? start) ||
    topic.trim() !== (saved.data?.topic ?? '').trim() ||
    out !== (saved.data ? String(saved.data.maxMarks) : '');
  const leaveSaved = useDiscardGuard(changed, save.isPending, onBack);

  const submit = () => {
    const found = newTestProblems({
      // A test being changed keeps its class and subject.
      unit: testId ? testId : chosen ? unitKey(chosen) : '',
      subjectId: testId ? testId : subjectId,
      date,
      topic,
      out,
      today: todayInIndia(),
      was: saved.data?.date,
      off: reasons.get(date),
      offWords: words.get(date),
    });
    setProblems(found);
    refuse();
    setRefused(null);
    if (Object.keys(found).length === 0) {
      save.mutate();
    }
  };

  return (
    <PageScreen title={testId ? 'Change test' : 'Add a test'} onBack={onBack}>
      <ToWrong refusals={refusals} />
      {(testId ? saved.isPending : units.isPending) ? (
        <Skeleton />
      ) : testId && !saved.data ? (
        <ErrorCard error={saved.error} onRetry={() => void saved.refetch()} />
      ) : units.error ? (
        <ErrorCard error={units.error} onRetry={() => void units.refetch()} />
      ) : !testId && list.length === 0 ? (
        <Note
          text="You have no class or subject to set a test for."
          tone="amber"
        />
      ) : (
        <>
          <Card style={styles.card}>
            {!testId && list.length > 1 && (
              <ChoiceField
                label="Class *"
                value={chosen ? unitKey(chosen) : ''}
                options={list.map(u => ({ id: unitKey(u), label: u.label }))}
                onChange={id => {
                  setUnit(id);
                  setSubject('');
                }}
                error={problems.unit}
              />
            )}
            {!testId && subjects.length > 1 && (
              <ChoiceField
                label="Subject *"
                value={subjectId}
                options={subjects.map(s => ({ id: s.id, label: s.name }))}
                onChange={setSubject}
                error={problems.subject}
              />
            )}
            <DateField
              label="Test day *"
              value={date}
              onChange={setDate}
              min={todayInIndia()}
              off={d => d !== saved.data?.date && reasons.has(d)}
              error={problems.date}
            />
            <AppTextInput
              label="Topic *"
              value={topic}
              maxLength={200}
              placeholder="Fractions"
              onChangeText={setTopic}
              error={problems.topic}
            />
            <AppTextInput
              label="Out of *"
              value={out}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="20"
              onChangeText={v => setOut(v.replace(/\D/g, ''))}
              error={problems.out}
            />
          </Card>
          {refused && <Note text={refused} tone="red" />}
          <AppButton
            title={testId ? 'Save' : 'Add test'}
            icon="check"
            loading={save.isPending}
            onPress={submit}
          />
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
