/**
 * Add or change an event (events.manage, docs/events.md): its name, its days, for the whole school or some classes, the money a child (none for a
 * free event), the day to pay by, and whether every child takes part or only those who say yes. The server keeps the money rules: once money is
 * taken, the amount, who takes part and a class with a paying child stay as they are.
 */
import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { refusalOf } from '@/features/students/admit/api';
import { AppButton } from '@/shared/ui/AppButton';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChipsField, DateField } from '@/shared/ui/forms';
import { Segments } from '@/shared/ui/filters';
import { Card, Note } from '@/shared/ui/kit';
import { useToWrong } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { eventKeys, eventsApi } from '../api';
import {
  bodyOf,
  checkEvent,
  formOf,
  type EventForm,
  type Problems,
  type SchoolEvent,
} from '../model';

export function EventFormScreen({
  id,
  onBack,
  onSaved,
}: {
  id?: string;
  onBack: () => void;
  onSaved: (id: string) => void;
}) {
  const event = useQuery({
    queryKey: eventKeys.one(id ?? ''),
    queryFn: () => eventsApi.one(id ?? ''),
    enabled: !!id,
  });
  const title = id ? `Change ${event.data?.title ?? 'event'}` : 'Add event';
  return (
    <PageScreen title={title} onBack={onBack}>
      {id && event.isPending ? (
        <Skeleton height={300} />
      ) : id && !event.data ? (
        <ErrorCard error={event.error} onRetry={() => void event.refetch()} />
      ) : (
        <Form event={event.data ?? null} onSaved={onSaved} />
      )}
    </PageScreen>
  );
}

function Form({
  event,
  onSaved,
}: {
  event: SchoolEvent | null;
  onSaved: (id: string) => void;
}) {
  const client = useQueryClient();
  const classes = useQuery({
    queryKey: eventKeys.classes,
    queryFn: eventsApi.classes,
  });
  const [form, setForm] = useState<EventForm>(() => formOf(event));
  const toWrong = useToWrong();
  const [problems, setProblems] = useState<Problems>({});
  const [refused, setRefused] = useState<string | null>(null);
  const set = <K extends keyof EventForm>(key: K, value: EventForm[K]) => {
    setForm(f => ({ ...f, [key]: value }));
    setProblems(p => ({
      ...p,
      [key === 'amount'
        ? 'charge.amount'
        : key === 'dueDate'
        ? 'charge.dueDate'
        : key]: undefined,
    }));
  };

  const save = useMutation({
    mutationFn: () => eventsApi.save(event?.id ?? null, bodyOf(form)),
    onSuccess: saved => {
      showToast(event ? 'Event changed.' : 'Event added.');
      void client.invalidateQueries({ queryKey: ['events'] });
      void client.invalidateQueries({ queryKey: ['calendar'] });
      onSaved(saved.id);
    },
    onError: e => {
      const said = refusalOf(e);
      const fields: Problems = {};
      for (const d of said.details) fields[String(d.path)] = String(d.message);
      setProblems(fields);
      toWrong();
      setRefused(Object.keys(fields).length ? null : said.message);
    },
  });

  const submit = () => {
    const found = checkEvent(form);
    setProblems(found);
    toWrong();
    setRefused(null);
    if (Object.keys(found).length === 0) save.mutate();
  };

  return (
    <>
      <Card style={styles.card}>
        <AppTextInput
          label="Name of the event *"
          value={form.title}
          maxLength={80}
          placeholder="Annual Function"
          onChangeText={t => set('title', t)}
          error={problems.title}
        />
        <DateField
          label="Day *"
          value={form.startDate}
          onChange={d => set('startDate', d)}
          error={problems.startDate}
        />
        <DateField
          label="Last day"
          value={form.endDate}
          onChange={d => set('endDate', d)}
          error={problems.endDate}
        />
      </Card>
      <Card style={styles.card}>
        <Segments
          items={[
            { key: 'all', label: 'Whole school' },
            { key: 'some', label: 'Some classes' },
          ]}
          value={form.scope}
          onChange={v => set('scope', v)}
        />
        {form.scope === 'some' &&
          (classes.data ? (
            <ChipsField
              label="Classes *"
              options={classes.data.map(c => ({ id: c.id, label: c.name }))}
              values={form.classIds}
              onChange={ids => set('classIds', ids)}
              error={problems.classIds}
            />
          ) : classes.isError ? (
            <ErrorCard
              error={classes.error}
              onRetry={() => void classes.refetch()}
            />
          ) : (
            <Skeleton height={60} />
          ))}
      </Card>
      <Card style={styles.card}>
        <AppTextInput
          label="Money a child (₹)"
          value={form.amount}
          keyboardType="number-pad"
          maxLength={6}
          onChangeText={t => set('amount', t.replace(/\D/g, ''))}
          error={problems['charge.amount']}
        />
        {form.amount.trim() !== '' && (
          <DateField
            label="Pay by"
            value={form.dueDate}
            onChange={d => set('dueDate', d)}
            error={problems['charge.dueDate']}
          />
        )}
        <Segments
          items={[
            { key: 'compulsory', label: 'Every child' },
            { key: 'optional', label: 'Those who say yes' },
          ]}
          value={form.participation}
          onChange={v => set('participation', v)}
        />
        <AppTextInput
          label="Details for parents"
          value={form.note}
          maxLength={500}
          multiline
          onChangeText={t => set('note', t)}
          error={problems.note}
        />
      </Card>
      {refused && <Note text={refused} tone="red" />}
      <AppButton
        title="Save event"
        icon="check"
        loading={save.isPending}
        onPress={submit}
      />
    </>
  );
}

const styles = StyleSheet.create({ card: { gap: 12 } });
