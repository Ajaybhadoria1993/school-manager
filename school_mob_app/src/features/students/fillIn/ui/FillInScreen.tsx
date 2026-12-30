/**
 * Fill in (2026-12-17, owner): what a student lacks after a bulk upload, asked in one page. Only the boxes for what is missing; each
 * is optional, so a few can be filled today and the rest later. The website's "Details to fill in" card and Fill in do the same.
 */
import React, { useMemo, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { refusalOf } from '../../admit/api';
import { queryKeys } from '@/core/query/keys';
import { AppButton } from '@/shared/ui/AppButton';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Card, Note } from '@/shared/ui/kit';
import { ToWrong, useRefusals } from '@/shared/ui/scrollTop';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { studentsApi } from '../../api';
import { FamilyRelationField } from '../../ui/FamilyRelationField';
import { fillInApi } from '../api';
import {
  boxesFor,
  checkFill,
  leftForWebsite,
  nothingToSend,
  requestsFor,
  type FillValues,
} from '../model';

export function FillInScreen({
  id,
  onBack,
}: {
  id: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const student = useQuery({
    queryKey: queryKeys.student(id),
    queryFn: () => studentsApi.detail(id),
  });
  const own = useQuery({
    queryKey: ['students', 'custom-fields'],
    queryFn: fillInApi.customFields,
  });
  const [values, setValues] = useState<FillValues>({ 'add.relation': 'Father' });
  const [refusals, refuse] = useRefusals();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const data = student.data;
  // The server refused a number another student has: how the two are related is asked under the boxes.
  const [taken, setTaken] = useState('');
  const [relation, setRelation] = useState('');
  const boxes = useMemo(
    () => (data ? boxesFor(data.missing ?? [], data, own.data ?? []) : []),
    [data, own.data],
  );
  const set = (key: string, value: string) => {
    setValues(v => ({ ...v, [key]: value }));
    setErrors(e => ({ ...e, [key]: '' }));
    if (key === 'add.mobile') {
      setTaken('');
      setRelation('');
    }
  };

  async function save() {
    if (!data) {
      return;
    }
    const wrong = checkFill(boxes, values);
    if (Object.keys(wrong).length > 0) {
      setErrors(wrong);
      refuse();
      return;
    }
    const sent = requestsFor(boxes, values, data);
    if (nothingToSend(sent)) {
      showToast('Fill in at least one detail', true);
      return;
    }
    setSaving(true);
    try {
      await fillInApi.save(id, sent, relation.trim());
      showToast('Saved');
      void client.invalidateQueries({ queryKey: queryKeys.student(id) });
      void client.invalidateQueries({ queryKey: ['students'] });
      onBack();
    } catch (e) {
      const refusal = refusalOf(e);
      if (refusal.code === 'GUARDIAN_EXISTS') {
        setTaken(refusal.message);
      }
      showToast(apiErrorMessage(e), true);
      // What was saved before the refusal is shown on the page again.
      void client.invalidateQueries({ queryKey: queryKeys.student(id) });
    } finally {
      setSaving(false);
    }
  }

  const reload = () => {
    void student.refetch();
    void own.refetch();
  };
  const elsewhere = leftForWebsite(data?.missing ?? [], own.data ?? []);

  return (
    <PageScreen
      title={data ? `Fill in: ${data.name}` : 'Fill in'}
      onBack={onBack}
      refreshing={student.isRefetching}
      onRefresh={reload}
    >
      <ToWrong refusals={refusals} />
      {student.isPending || own.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !data ? (
        <ErrorCard error={student.error} onRetry={reload} />
      ) : boxes.length === 0 ? (
        <Note tone="green" icon="check" text="Nothing more to fill in here." />
      ) : (
        <>
          <Card style={styles.form}>
            {boxes.map(b =>
              b.kind === 'choice' ? (
                <ChoiceField
                  key={b.key}
                  label={b.label}
                  value={values[b.key] ?? ''}
                  options={(b.options ?? []).map(o => ({ id: o, label: o }))}
                  onChange={v => set(b.key, v)}
                  error={errors[b.key] || null}
                  clearable={b.key !== 'add.relation'}
                />
              ) : b.kind === 'date' ? (
                <DateField
                  key={b.key}
                  label={b.label}
                  value={values[b.key] ?? ''}
                  onChange={v => set(b.key, v)}
                  error={errors[b.key] || null}
                />
              ) : (
                <AppTextInput
                  key={b.key}
                  label={b.label}
                  value={values[b.key] ?? ''}
                  onChangeText={t => set(b.key, t)}
                  error={errors[b.key] || null}
                  keyboardType={
                    b.key.endsWith('.mobile') || b.key === 'address.pincode'
                      ? 'number-pad'
                      : 'default'
                  }
                  maxLength={
                    b.key.endsWith('.mobile')
                      ? 10
                      : b.key === 'address.pincode'
                        ? 6
                        : undefined
                  }
                />
              ),
            )}
          </Card>
          {!!taken && (
            <Card style={styles.form}>
              <Note text={`${taken} If the children are related, choose the relation and save again.`} />
              <FamilyRelationField value={relation} onChange={setRelation} />
            </Card>
          )}
          <AppButton title="Save" loading={saving} onPress={save} />
        </>
      )}
      {elsewhere.length > 0 && (
        <Note text={`Fill in on the website: ${elsewhere.join(', ')}`} />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  form: { gap: 14 },
});
