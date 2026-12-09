/** Add a class test: the class and subject the teacher may set it for, the day, the topic and what it is out of. The class teacher, the school and the parents are told. */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { todayInIndia } from '@/core/utils/dates';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { classTestsApi } from '../api';
import { newTestProblems, unitKey, type NewTestProblems } from '../model';

export function AddClassTestScreen({ onBack }: { onBack: () => void }) {
  const client = useQueryClient();
  const units = useQuery({
    queryKey: ['classtests', 'units'],
    queryFn: classTestsApi.units,
    gcTime: 0,
  });
  const [unit, setUnit] = useState('');
  const [subject, setSubject] = useState('');
  const [date, setDate] = useState(todayInIndia());
  const [topic, setTopic] = useState('');
  const [out, setOut] = useState('');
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

  const save = useMutation({
    mutationFn: () =>
      classTestsApi.add({
        classId: chosen!.classId,
        sectionId: chosen!.sectionId,
        subjectId,
        date,
        topic: topic.trim(),
        maxMarks: Number(out),
      }),
    onSuccess: () => {
      showToast(
        'Test added. The class teacher, the school and the parents are told.',
      );
      void client.invalidateQueries({ queryKey: ['page'] });
      onBack();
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
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    const found = newTestProblems({
      unit: chosen ? unitKey(chosen) : '',
      subjectId,
      date,
      topic,
      out,
    });
    setProblems(found);
    setRefused(null);
    if (Object.keys(found).length === 0) {
      save.mutate();
    }
  };

  return (
    <PageScreen title="Add a test" onBack={onBack}>
      {units.isPending ? (
        <Skeleton />
      ) : units.error ? (
        <ErrorCard error={units.error} onRetry={() => void units.refetch()} />
      ) : list.length === 0 ? (
        <Note
          text="You have no class or subject to set a test for."
          tone="amber"
        />
      ) : (
        <>
          <Card style={styles.card}>
            {list.length > 1 && (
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
            {subjects.length > 1 && (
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
            title="Add test"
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
