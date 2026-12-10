/** CW & Homework: a teacher's day. My subjects (class work and homework to write) and, for a class teacher, mother teacher or helper, My class. */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '@/core/query/queryClient';
import { useUser } from '@/core/session/sessionStore';
import { can } from '@/core/utils/permissions';
import { colors, tones } from '@/core/theme/theme';
import { clock12, stamp, todayInIndia } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { Segments } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Card, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { TargetsView } from '@/features/targets/ui/TargetsView';
import { classworkApi } from '../api';
import {
  itemKey,
  mayChange,
  PART_WORD,
  type DiaryItem,
  type DiaryPart,
  type DiaryView,
} from '../model';
import { PhotoBox } from './PhotoBox';

const nothing = () => {};

/** What was written, with its photos to open: behind the card's Preview button, so the cards stay short (2026-12-10, the owner). */
function Preview({ item, onClose }: { item: DiaryItem; onClose: () => void }) {
  const part = (name: DiaryPart) => {
    const text = item.entry?.[name];
    const files = (item.entry?.files ?? []).filter(file => file.part === name);
    if (!text && files.length === 0) {
      return null;
    }
    return (
      <View style={styles.block}>
        <AppText size={11} weight={700} color={colors.muted}>
          {PART_WORD[name].toUpperCase()}
        </AppText>
        {!!text && (
          <AppText size={14} selectable>
            {text}
          </AppText>
        )}
        {files.length > 0 && (
          <PhotoBox
            part={name}
            saved={files}
            added={[]}
            onAdd={nothing}
            onRemoveSaved={nothing}
            onRemoveAdded={nothing}
            closed
          />
        )}
      </View>
    );
  };
  return (
    <SheetWindow
      title={`${item.classLabel} · ${item.subjectName}`}
      onClose={onClose}
    >
      {part('taught')}
      {part('homework')}
    </SheetWindow>
  );
}

function SubjectCard({
  item,
  who,
  onWrite,
}: {
  item: DiaryItem;
  /** The class view says who takes the subject. */
  who: boolean;
  onWrite?: () => void;
}) {
  const [previewing, setPreviewing] = useState(false);
  const first = item.times[0];
  const { entry } = item;
  const written = !!(entry?.taught || entry?.homework || entry?.files?.length);
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={styles.headText}>
          <AppText size={15} weight={700}>
            {`${item.classLabel} · ${item.subjectName}`}
          </AppText>
          <AppText size={12} color={colors.muted}>
            {[
              who ? item.teacherName : null,
              first ? clock12(first.start) : null,
              item.teacherAway ? 'Teacher away' : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </View>
        <Pill
          text={item.entry ? 'Written' : item.due ? 'Not written' : 'No class'}
          tone={item.entry ? 'green' : item.due ? 'amber' : 'grey'}
        />
      </View>
      {item.entry && (
        <View style={styles.stamp}>
          <AppText size={11.5} color={colors.muted}>
            {`Written ${stamp(item.entry.writtenAt)} by ${
              item.entry.writtenBy.name
            }`}
          </AppText>
          {item.entry.editedAt !== item.entry.writtenAt && (
            <AppText size={11.5} color={colors.muted}>
              {`Last changed ${stamp(item.entry.editedAt)}`}
            </AppText>
          )}
          {item.locked ? (
            <AppText size={11.5} weight={700} color={colors.muted}>
              Cannot be changed now
            </AppText>
          ) : item.entry && item.editsLeft > 0 ? (
            <AppText size={11.5} weight={700} color={colors.link}>
              {`${item.editsLeft} ${
                item.editsLeft === 1 ? 'change' : 'changes'
              } left`}
            </AppText>
          ) : null}
        </View>
      )}
      {(written || onWrite) && (
        <View style={styles.actions}>
          {written && (
            <Pressable
              onPress={() => setPreviewing(true)}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${item.classLabel} ${item.subjectName}`}
              style={[styles.write, styles.writeQuiet]}
            >
              <Icon name="eye" size={17} color={colors.link} />
              <AppText size={13} weight={700} color={colors.link}>
                Preview
              </AppText>
            </Pressable>
          )}
          {onWrite && (
            <Pressable
              onPress={onWrite}
              accessibilityRole="button"
              accessibilityLabel={`${item.entry ? 'Change' : 'Write'} ${
                item.classLabel
              } ${item.subjectName}`}
              style={[styles.write, item.entry && styles.writeQuiet]}
            >
              <Icon
                name={item.entry ? 'pencil' : 'plus'}
                size={17}
                color={item.entry ? colors.link : colors.white}
              />
              <AppText
                size={13}
                weight={700}
                color={item.entry ? colors.link : colors.white}
              >
                {item.entry ? 'Change' : 'Write CW / HW'}
              </AppText>
            </Pressable>
          )}
        </View>
      )}
      {previewing && (
        <Preview item={item} onClose={() => setPreviewing(false)} />
      )}
    </Card>
  );
}

export function ClassworkScreen({ onBack }: { onBack?: () => void }) {
  const user = useUser();
  const navigation = useRootNavigation();
  const holds = !!user.holdsClass;
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const [picked, setPicked] = useState<DiaryView | 'target' | null>(null);

  const mine = useQuery({
    queryKey: ['classwork', 'mine', date],
    queryFn: () => classworkApi.day('mine', date),
    enabled: picked !== 'target',
  });
  // One who holds a class and teaches no subject of their own opens on My class.
  const view: DiaryView | 'target' =
    picked ??
    (holds && mine.data && mine.data.items.length === 0 ? 'class' : 'mine');
  const ofClass = useQuery({
    queryKey: ['classwork', 'class', date],
    queryFn: () => classworkApi.day('class', date),
    enabled: view === 'class',
  });
  const res = view === 'class' ? ofClass : mine;
  const data = res.data;

  const write = (item: DiaryItem) =>
    mayChange(user, item)
      ? () => navigation.navigate('DiaryWrite', { item, date })
      : undefined;

  const due = data?.items.filter(i => i.due) ?? [];
  const other = data?.items.filter(i => !i.due) ?? [];
  const ofMyClass = data?.items.filter(i => i.due || i.entry) ?? [];
  const classes = [
    ...new Map(
      ofMyClass.map(i => [`${i.classId}-${i.sectionId ?? ''}`, i.classLabel]),
    ),
  ];

  return (
    <PageScreen
      title="CW & Homework"
      onBack={onBack}
      refreshing={res.isRefetching}
      onRefresh={() =>
        void queryClient.invalidateQueries({ queryKey: ['classwork'] })
      }
    >
      {user.role === 'teacher' && (
        <Segments
          items={[
            { key: 'mine' as const, label: 'My subjects' },
            ...(holds ? [{ key: 'class' as const, label: 'My class' }] : []),
            { key: 'target' as const, label: 'Target' },
          ]}
          value={view}
          onChange={setPicked}
        />
      )}
      {view === 'target' ? (
        // Before which exam each chapter is finished: of the whole year, no day.
        <TargetsView canWrite={can(user, 'classwork.manage')} />
      ) : (
        <>
          <DayStepper date={date} today={today} onChange={setDate} />
          {!data ? (
            res.isError ? (
              <ErrorCard error={res.error} onRetry={() => void res.refetch()} />
            ) : (
              <>
                <Skeleton height={110} />
                <Skeleton height={110} />
              </>
            )
          ) : (
            <>
              {data.holiday ? (
                <Note text={`Holiday: ${data.holiday}`} tone="sky" icon="cal" />
              ) : null}
              {view === 'mine' ? (
                data.items.length === 0 ? (
                  <EmptyCard
                    icon="book"
                    text="No subject is given to you yet."
                  />
                ) : (
                  <>
                    {due.length > 0 && (
                      <AppText size={12.5} weight={700} color={colors.muted}>
                        {`${due.filter(i => i.entry).length} of ${
                          due.length
                        } written`}
                      </AppText>
                    )}
                    {due.map(i => (
                      <SubjectCard
                        key={itemKey(i)}
                        item={i}
                        who={false}
                        onWrite={write(i)}
                      />
                    ))}
                    {other.length > 0 && (
                      <>
                        <SectionTitle title="Not on this day's timetable" />
                        {other.map(i => (
                          <SubjectCard
                            key={itemKey(i)}
                            item={i}
                            who={false}
                            onWrite={write(i)}
                          />
                        ))}
                      </>
                    )}
                  </>
                )
              ) : classes.length === 0 ? (
                <EmptyCard
                  icon="book"
                  text={
                    data.items.length === 0
                      ? 'No subject is given to your class yet.'
                      : 'No class work for this day.'
                  }
                />
              ) : (
                classes.map(([key, name]) => (
                  <React.Fragment key={key}>
                    <SectionTitle title={name} />
                    {ofMyClass
                      .filter(i => `${i.classId}-${i.sectionId ?? ''}` === key)
                      .map(i => (
                        <SubjectCard
                          key={itemKey(i)}
                          item={i}
                          who
                          onWrite={write(i)}
                        />
                      ))}
                  </React.Fragment>
                ))
              )}
            </>
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  headText: { flex: 1, gap: 2 },
  block: { gap: 6 },
  stamp: { gap: 1 },
  actions: { flexDirection: 'row', gap: 10 },
  write: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    minHeight: 46,
    borderRadius: 16,
    backgroundColor: tones.blue[0],
  },
  writeQuiet: { backgroundColor: tones.blue[1] },
});
