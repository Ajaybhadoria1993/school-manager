/**
 * CW & Homework: a teacher's day. My subjects (class work and homework to write) and, for a class teacher, mother teacher or helper, My class.
 * The syllabus and the targets have their own page (features/syllabus, 2026-12-30).
 */
import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { queryClient } from '@/core/query/queryClient';
import { useUser } from '@/core/session/sessionStore';
import { colors } from '@/core/theme/theme';
import { clock12, stamp, todayInIndia } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { changedText } from '@/features/requests/model';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { Segments } from '@/shared/ui/filters';
import { CardAction, CardActions } from '@/shared/ui/CardAction';
import { Card, Note, Pill, SectionTitle } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { SheetWindow } from '@/shared/ui/SheetWindow';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { classworkApi } from '../api';
import {
  itemKey,
  mayWrite,
  PART_WORD,
  writtenLines,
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
              item.teacherAway && who ? 'Teacher away' : null,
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
      {item.teacherAway && !who && (
        <AppText size={12.5} weight={700} color={colors.orange}>
          {`You were ${
            item.teacherAway === 'leave' ? 'on leave' : 'absent'
          } on this day, so its class work cannot be written.`}
        </AppText>
      )}
      {item.entry && (
        <View style={styles.stamp}>
          {writtenLines(item.entry).map(line => (
            <AppText key={line} size={11.5} color={colors.muted}>
              {line}
            </AppText>
          ))}
          {item.entry.changes ? (
            <AppText size={11.5} color={colors.muted}>
              {`${changedText(item.entry.changes)}, last ${stamp(
                item.entry.editedAt,
              )}`}
            </AppText>
          ) : null}
        </View>
      )}
      {(written || onWrite) && (
        <CardActions>
          {written && (
            <CardAction
              icon="eye"
              title="Preview"
              label={`Preview ${item.classLabel} ${item.subjectName}`}
              quiet
              onPress={() => setPreviewing(true)}
            />
          )}
          {onWrite && (
            <CardAction
              icon={item.entry ? 'pencil' : 'plus'}
              title={item.entry ? 'Change' : 'Write CW / HW'}
              label={`${item.entry ? 'Change' : 'Write'} ${item.classLabel} ${
                item.subjectName
              }`}
              quiet={!!item.entry}
              onPress={onWrite}
            />
          )}
        </CardActions>
      )}
      {previewing && (
        <Preview item={item} onClose={() => setPreviewing(false)} />
      )}
    </Card>
  );
}

export function ClassworkScreen({
  day,
  start,
  onBack,
}: {
  /** The day it opens on (a pressed notification); today when none is given. */
  day?: string;
  /** What it opens on: My class for a notification about the class. */
  start?: DiaryView;
  onBack?: () => void;
}) {
  const user = useUser();
  const navigation = useRootNavigation();
  const holds = !!user.holdsClass;
  const today = todayInIndia();
  const [date, setDate] = useState(day ?? today);
  const [picked, setPicked] = useState<DiaryView | null>(
    holds && start ? start : null,
  );

  const mine = useQuery({
    queryKey: ['classwork', 'mine', date],
    queryFn: () => classworkApi.day('mine', date),
  });
  // One who holds a class and teaches no subject of their own opens on My class.
  const view: DiaryView =
    picked ??
    (holds && mine.data && mine.data.items.length === 0 ? 'class' : 'mine');
  const ofClass = useQuery({
    queryKey: ['classwork', 'class', date],
    queryFn: () => classworkApi.day('class', date),
    enabled: view === 'class',
  });
  const res = view === 'class' ? ofClass : mine;
  // One line under the tabs: what the open one is for (2026-12-30, the owner).
  const myClasses = [
    ...new Set(ofClass.data?.items.map(i => i.classLabel)),
  ].join(', ');
  const about = {
    mine: 'Class work and homework of the subjects you teach',
    class: `Class work and homework of every subject in ${
      myClasses || 'your class'
    }`,
  }[view];
  const data = res.data;

  const write = (item: DiaryItem) =>
    mayWrite(user, item)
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
      <TopOn value={picked} />
      {user.role === 'teacher' && (
        <>
          {holds && (
            <Segments
              items={[
                { key: 'mine' as const, label: 'My subjects' },
                { key: 'class' as const, label: 'My class' },
              ]}
              value={view}
              onChange={setPicked}
            />
          )}
          <AppText
            size={13}
            weight={600}
            color={colors.muted}
            style={styles.about}
          >
            {about}
          </AppText>
        </>
      )}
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
              <EmptyCard icon="book" text="No subject is given to you yet." />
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
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  about: { paddingHorizontal: 4 },
  card: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  headText: { flex: 1, gap: 2 },
  block: { gap: 6 },
  stamp: { gap: 1 },
});
