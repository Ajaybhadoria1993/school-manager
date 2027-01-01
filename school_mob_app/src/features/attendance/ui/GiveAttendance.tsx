/** A class's attendance handed to another teacher, as on the website: whom it is with, and the window to choose. */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { shortDay, todayInIndia } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { askFirst } from '@/shared/ui/askFirst';
import { ChoiceField, DateField } from '@/shared/ui/forms';
import { Pill } from '@/shared/ui/kit';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { attendanceApi } from '../api';
import type { Given } from '../model';

interface Unit {
  classId: string;
  sectionId: string | null;
}

/** The server says who may (`canChange`); the class teacher keeps taking the attendance too. */
export function GiveAttendance({
  unit,
  date,
  given,
  canChange,
}: {
  unit: Unit;
  date: string;
  given: Given | null;
  canChange: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!canChange && !given) {
    return null;
  }
  return (
    <View style={styles.box}>
      {given && (
        <Pill
          tone="green"
          text={`Attendance with ${given.name}${
            given.until ? ` till ${shortDay(given.until)}` : ''
          }`}
        />
      )}
      {canChange && (
        <AppButton
          ghost
          title={given ? 'Change' : 'Give to another teacher'}
          onPress={() => setOpen(true)}
        />
      )}
      {open && (
        <GiveWindow unit={unit} date={date} onClose={() => setOpen(false)} />
      )}
    </View>
  );
}

function GiveWindow({
  unit,
  date,
  onClose,
}: {
  unit: Unit;
  date: string;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const today = todayInIndia();
  const [from, setFrom] = useState(date < today ? today : date);
  // Null: not touched, so what the server says for that day is shown.
  const [chosen, setChosen] = useState<string | null>(null);
  const [till, setTill] = useState<string | null>(null);
  const query = useQuery({
    queryKey: [
      'attendance',
      'access',
      unit.classId,
      unit.sectionId,
      from || today,
    ],
    queryFn: () => attendanceApi.access(unit, from || today),
    // The boxes stay while another day is read: drawn again, they would lose what is being typed in them.
    placeholderData: keepPreviousData,
  });
  const data = query.data;
  const given = data?.given ?? null;
  const teacherId = chosen ?? given?.id ?? '';
  const last = till ?? given?.until ?? '';
  // The teacher who has it may be away by now, and so not among those offered: they are still named.
  const offered = data
    ? [
        ...data.teachers,
        ...(given && !data.teachers.some(t => t.id === given.id)
          ? [given]
          : []),
      ]
    : [];
  const save = useMutation({
    mutationFn: (teacher: string | null) =>
      attendanceApi.give({
        classId: unit.classId,
        sectionId: unit.sectionId,
        date: from,
        ...(teacher && last && last !== from ? { toDate: last } : {}),
        teacherId: teacher,
      }),
    onSuccess: (_answer, teacher) => {
      showToast(
        teacher
          ? `${
              offered.find(t => t.id === teacher)?.name ?? 'The teacher'
            } can take the attendance`
          : 'Access removed',
      );
      void client.invalidateQueries({ queryKey: ['attendance'] });
      void client.invalidateQueries({ queryKey: ['classroom'] });
      onClose();
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const send = () => {
    if (!teacherId) {
      showToast('Choose the teacher', true);
    } else if (!from) {
      showToast('Choose the day', true);
    } else {
      save.mutate(teacherId);
    }
  };

  return (
    <SheetWindow title="Give attendance" sub={data?.label} onClose={onClose}>
      {query.isPending ? (
        <Skeleton />
      ) : !data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <ChoiceField
            label="Teacher"
            value={teacherId}
            options={offered.map(t => ({ id: t.id, label: t.name }))}
            onChange={setChosen}
          />
          <DateField label="From" value={from} onChange={setFrom} min={today} />
          <DateField
            label="Till (for more than one day)"
            value={last}
            onChange={setTill}
            min={from || today}
          />
          <AppButton
            title="Save"
            onPress={send}
            loading={save.isPending}
            disabled={query.isPlaceholderData}
          />
          {given && (
            <AppButton
              ghost
              title="Remove access"
              onPress={() =>
                askFirst(
                  `${given.name} will no longer take the attendance.`,
                  'Yes, remove',
                  () => save.mutate(null),
                  { danger: true },
                )
              }
              disabled={save.isPending || query.isPlaceholderData}
            />
          )}
        </>
      )}
    </SheetWindow>
  );
}

const styles = StyleSheet.create({ box: { gap: 8, alignItems: 'flex-start' } });
