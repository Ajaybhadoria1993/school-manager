/** Write a subject's class work and homework for a day: words, photos (camera or gallery), chapter. */
import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, glass, tones } from '@/core/theme/theme';
import { weekdayDay } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { Icon } from '@/shared/ui/Icon';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { showToast } from '@/shared/ui/toast';
import { classworkApi } from '../api';
import {
  confirmWords,
  nothingToSave,
  PART_WORD,
  type DiaryFile,
  type DiaryItem,
  type DiaryPart,
  type NewPhoto,
} from '../model';
import { PhotoBox } from './PhotoBox';
import {
  mayChangeNow,
  sureWords,
  type ChangeTarget,
} from '@/features/requests/model';
import { RequestWindow } from '@/features/requests/ui/LockedActions';
import { useChangeLock } from '@/features/requests/useChangeLock';

const TEXT_MAX = 2000;

export function DiaryWriteScreen({
  item,
  date,
  onBack,
}: {
  item: DiaryItem;
  date: string;
  onBack: () => void;
}) {
  const client = useQueryClient();
  const [taught, setTaught] = useState(item.entry?.taught ?? '');
  const [homework, setHomework] = useState(item.entry?.homework ?? '');
  const [chapterId, setChapterId] = useState(item.entry?.chapterId ?? '');
  const chapter = item.chapters.find(c => c.id === chapterId);
  // The tick as the teacher left it; until touched, whether the chapter is finished already.
  const [ticked, setTicked] = useState<boolean | null>(null);
  const finished = ticked ?? !!chapter?.done;
  const [removed, setRemoved] = useState<string[]>([]);
  const [added, setAdded] = useState<Record<DiaryPart, NewPhoto[]>>({
    taught: [],
    homework: [],
  });
  const [tried, setTried] = useState(false);
  // A photo saved is locked (docs/requests.md): taking it off takes the school admin, or a request the admin accepted.
  const lock = useChangeLock((item.entry?.files ?? []).length > 0);
  const [asking, setAsking] = useState<ChangeTarget | null>(null);
  const photoTarget = (f: DiaryFile): ChangeTarget => ({
    kind: 'diary_photo',
    targetId: f.id,
    part: 'photo',
  });
  const lockedIds = (item.entry?.files ?? [])
    .filter(f => !mayChangeNow(lock.stateOf(photoTarget(f), true)))
    .map(f => f.id);
  const takeOff = (f: DiaryFile) => {
    const state = lock.stateOf(photoTarget(f), true);
    if (mayChangeNow(state)) {
      setRemoved(ids => [...ids, f.id]);
    } else if (state === 'asked') {
      showToast('Your request waits for the school admin.');
    } else {
      setAsking(photoTarget(f));
    }
  };

  const savedOf = (part: DiaryPart): DiaryFile[] =>
    (item.entry?.files ?? []).filter(
      f => f.part === part && !removed.includes(f.id),
    );
  const photoCount =
    savedOf('taught').length +
    savedOf('homework').length +
    added.taught.length +
    added.homework.length;
  const empty = nothingToSave(taught, homework, chapterId, photoCount);

  const save = useMutation({
    mutationFn: () =>
      classworkApi.save(
        {
          classId: item.classId,
          sectionId: item.sectionId,
          date,
          subjectId: item.subjectId,
          taught: taught.trim(),
          homework: homework.trim(),
          // A subject with no chapters sends nothing about them.
          ...(item.chapters.length === 0
            ? {}
            : chapter
            ? { chapterId: chapter.id, chapterDone: finished }
            : { chapterId: null }),
        },
        { added, removeFileIds: removed },
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['classwork'] });
      if (removed.length > 0) {
        lock.refresh();
      }
      void client.invalidateQueries({ queryKey: ['page'] });
      showToast(`${item.subjectName} of ${item.classLabel} is saved.`);
      onBack();
    },
    onError: e => {
      // The server may have locked it meanwhile: read the day again.
      void client.invalidateQueries({ queryKey: ['classwork'] });
      showToast(apiErrorMessage(e), true);
    },
  });

  // Before saving, one more look: whether it can still be changed after.
  const submit = () => {
    setTried(true);
    if (!empty && !save.isPending) {
      const { title, message } = confirmWords(item);
      const newPhotos = added.taught.length + added.homework.length > 0;
      Alert.alert(
        title,
        newPhotos && !lock.decides
          ? `${message}\n\n${sureWords('every photo')}`
          : message,
        [
          { text: 'Check again', style: 'cancel' },
          { text: 'Save', onPress: () => save.mutate() },
        ],
      );
    }
  };

  // Class work any time; the homework until the next school day begins (2026-12-08, the server keeps it: HOMEWORK_CLOSED).
  const homeworkOpen = item.homeworkOpen ?? true;
  const part = (key: DiaryPart, text: string, set: (v: string) => void) => (
    <Card style={styles.card}>
      <AppTextInput
        label={PART_WORD[key]}
        value={text}
        onChangeText={set}
        editable={key === 'taught' || homeworkOpen}
        multiline
        maxLength={TEXT_MAX}
        placeholder={
          key === 'taught' ? 'What was done in class' : 'What to do at home'
        }
        style={styles.multi}
        autoCorrect
      />
      {key === 'homework' && !homeworkOpen && (
        <AppText size={11.5} color={colors.muted}>
          Homework is given on the day, or before the next school day. Class
          work can still be written.
        </AppText>
      )}
      <PhotoBox
        part={key}
        closed={key === 'homework' && !homeworkOpen}
        saved={savedOf(key)}
        added={added[key]}
        onAdd={photos =>
          setAdded(a => ({ ...a, [key]: [...a[key], ...photos] }))
        }
        onRemoveSaved={takeOff}
        lockedIds={lockedIds}
        onRemoveAdded={p =>
          setAdded(a => ({ ...a, [key]: a[key].filter(x => x !== p) }))
        }
      />
    </Card>
  );

  return (
    <PageScreen
      title={item.subjectName}
      sub={`${item.classLabel} · ${weekdayDay(date)}`}
      onBack={onBack}
    >
      {item.chapters.length > 0 && (
        <Card style={styles.card}>
          <AppText size={12.5} weight={700}>
            Chapter
          </AppText>
          <View style={styles.chips}>
            {[{ id: '', name: 'No chapter' }, ...item.chapters].map((c, i) => {
              const on = c.id === chapterId;
              return (
                <Pressable
                  key={c.id || 'none'}
                  onPress={() => {
                    setChapterId(c.id);
                    setTicked(null);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={c.id ? `${i}. ${c.name}` : c.name}
                  style={[styles.chip, on && styles.chipOn]}
                >
                  <AppText
                    size={12.5}
                    weight={700}
                    color={on ? colors.white : colors.ink}
                  >
                    {c.id ? `${i}. ${c.name}` : c.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
          {chapter && (
            <Pressable
              onPress={() => setTicked(!finished)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: finished }}
              accessibilityLabel="This chapter is finished"
              style={styles.tick}
            >
              <View style={[styles.box, finished && styles.boxOn]}>
                {finished && (
                  <Icon
                    name="check"
                    size={14}
                    color={colors.white}
                    stroke={2.6}
                  />
                )}
              </View>
              <AppText size={13} weight={600}>
                This chapter is finished
              </AppText>
            </Pressable>
          )}
        </Card>
      )}
      {part('taught', taught, setTaught)}
      {part('homework', homework, setHomework)}
      {tried && empty && (
        <AppText size={12.5} weight={600} color={colors.danger}>
          Write something, add a photo or choose a chapter.
        </AppText>
      )}
      <AppButton
        title="Save"
        icon="check"
        loading={save.isPending}
        onPress={submit}
      />
      {asking && (
        <RequestWindow
          target={asking}
          label="This photo"
          onClose={() => setAsking(null)}
        />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  multi: { minHeight: 90, textAlignVertical: 'top' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    ...glass,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
  },
  chipOn: { backgroundColor: tones.blue[0], borderColor: tones.blue[0] },
  tick: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.chevron,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: tones.green[0], borderColor: tones.green[0] },
});
