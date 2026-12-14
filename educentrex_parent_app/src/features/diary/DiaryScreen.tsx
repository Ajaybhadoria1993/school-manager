/** Class work and homework of a day, subject by subject, with the teacher's photos. */
import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ApiEndpoints } from '@/core/network/endpoints';
import { tokenStorage } from '@/core/session/tokenStorage';
import { colors } from '@/core/theme/theme';
import { todayInIndia } from '@/core/utils/dates';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { Card, Pill } from '@/shared/ui/kit';
import { EmptyCard } from '@/shared/ui/states';
import { useDiary } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary, DiaryFile } from '../child/types';

/** A photo behind the sign-in: the token goes with the request for it. */
function Photo({ uri, label }: { uri: string; label: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void tokenStorage.readAccessToken().then(t => live && setToken(t));
    return () => {
      live = false;
    };
  }, []);
  if (!token) {
    return <View style={styles.thumb} />;
  }
  const source = { uri, headers: { Authorization: `Bearer ${token}` } };
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={label}
      >
        <Image source={source} style={styles.thumb} />
      </Pressable>
      {open && (
        <Modal visible transparent onRequestClose={() => setOpen(false)}>
          <Pressable
            style={styles.full}
            onPress={() => setOpen(false)}
            accessibilityLabel="Close photo"
          >
            <Image source={source} style={styles.big} resizeMode="contain" />
          </Pressable>
        </Modal>
      )}
    </>
  );
}

function Words({ label, text }: { label: string; text: string }) {
  if (!text) {
    return null;
  }
  return (
    <View style={styles.block}>
      <AppText size={12} weight={800} color={colors.link}>
        {label}
      </AppText>
      <AppText size={14}>{text}</AppText>
    </View>
  );
}

function Day({ child }: { child: ChildSummary }) {
  const today = todayInIndia();
  const [date, setDate] = useState(today);
  const query = useDiary(child.id, date);
  const photos = (files: DiaryFile[] | undefined) =>
    (files ?? []).filter(f => f.contentType.startsWith('image/'));

  return (
    <>
      <DayStepper date={date} today={today} onChange={setDate} />
      <Loaded query={query}>
        {data =>
          data.entries.length === 0 ? (
            <EmptyCard
              icon="book"
              text="No class work or homework written for this day."
            />
          ) : (
            data.entries.map(entry => (
              <Card key={entry.subjectName} style={styles.card}>
                <View style={styles.head}>
                  <AppText size={16} weight={800} style={styles.flex}>
                    {entry.subjectName}
                  </AppText>
                  {entry.homework ? (
                    <Pill text="Homework" tone="amber" />
                  ) : null}
                </View>
                {entry.chapter ? (
                  <AppText size={12} color={colors.muted}>
                    {`Chapter ${entry.chapter.number}: ${entry.chapter.name}`}
                  </AppText>
                ) : null}
                <Words label="CLASS WORK" text={entry.taught} />
                <Words label="HOMEWORK" text={entry.homework} />
                {photos(entry.files).length > 0 && (
                  <View style={styles.photos}>
                    {photos(entry.files).map((f, i) => (
                      <Photo
                        key={f.id}
                        label={`${entry.subjectName} photo ${i + 1}`}
                        uri={`${ApiEndpoints.baseUrl}${ApiEndpoints.diaryFile(
                          child.id,
                          f.id,
                        )}`}
                      />
                    ))}
                  </View>
                )}
                <AppText size={11} color={colors.muted}>
                  {entry.writtenBy}
                </AppText>
              </Card>
            ))
          )
        }
      </Loaded>
    </>
  );
}

export function DiaryScreen() {
  return (
    <ChildPage title="CW & Homework" tab>
      {child => <Day child={child} />}
    </ChildPage>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  card: { gap: 8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  block: { gap: 2 },
  photos: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: {
    width: 76,
    height: 76,
    borderRadius: 12,
    backgroundColor: colors.border,
  },
  full: { flex: 1, backgroundColor: 'rgba(0,0,0,0.92)' },
  big: { flex: 1 },
});
