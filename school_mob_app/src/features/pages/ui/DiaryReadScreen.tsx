/** The class work and the homework of one subject, read in full on their own screen, with the photos; Back returns to the day's list. */
import React, { useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { useSession } from '@/core/session/sessionStore';
import { colors, tones } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { classworkApi } from '@/features/classwork/api';
import type { DiaryFile, DiaryPart } from '@/features/classwork/model';
import { PART_WORD } from '@/features/classwork/model';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { remindAction } from '../remindTeacher';
import type { DiaryReading } from '../types';
import { ActionButtons } from './PageViewScreen';

/** A saved photo at the width of the screen, as tall as it is. */
function Photo({ file, n }: { file: DiaryFile; n: number }) {
  const [ratio, setRatio] = useState(4 / 3);
  const pdf = file.contentType === 'application/pdf';
  const photo = useQuery({
    queryKey: ['classwork', 'photo', file.id],
    queryFn: () => classworkApi.photo(file.id, file.contentType),
    enabled: !pdf,
  });
  if (pdf) {
    return (
      <AppText size={12.5} color={colors.muted}>
        A PDF opens on the website.
      </AppText>
    );
  }
  if (photo.isError) {
    return (
      <AppText size={12.5} color={colors.danger}>
        {apiErrorMessage(photo.error)}
      </AppText>
    );
  }
  if (!photo.data) {
    return (
      <View style={[styles.image, styles.loading]}>
        <ActivityIndicator color={colors.link} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri: photo.data }}
      style={[styles.image, { aspectRatio: ratio }]}
      resizeMode="contain"
      accessibilityLabel={`${file.name || `Photo ${n}`}`}
      onLoad={e => {
        const { width, height } = e.nativeEvent.source;
        if (width > 0 && height > 0) {
          setRatio(width / height);
        }
      }}
    />
  );
}

function Part({
  part,
  text,
  files,
  chapter,
  given,
}: {
  part: DiaryPart;
  text: string;
  files: DiaryFile[];
  chapter?: string;
  given?: { at: string; late: boolean; by?: string };
}) {
  const mine = files.filter(f => f.part === part);
  const empty = !text.trim() && mine.length === 0 && !chapter;
  return (
    <Card style={styles.part}>
      <View style={styles.head}>
        <Icon
          name={part === 'taught' ? 'pencil' : 'book'}
          size={18}
          color={colors.link}
        />
        <AppText size={13} weight={800} color={colors.link}>
          {PART_WORD[part]}
        </AppText>
      </View>
      {given && (
        <AppText
          size={12}
          weight={600}
          color={given.late ? colors.orange : colors.muted}
        >
          {`Written ${given.at}${given.by ? ` by ${given.by}` : ''}`}
        </AppText>
      )}
      {!!chapter && (
        <AppText size={12.5} weight={700} color={colors.muted}>
          {chapter}
        </AppText>
      )}
      {empty ? (
        <AppText size={13.5} color={colors.muted}>
          Nothing written
        </AppText>
      ) : (
        !!text.trim() && (
          <AppText size={14.5} style={styles.words} selectable>
            {text}
          </AppText>
        )
      )}
      {mine.map((f, i) => (
        <Photo key={f.id} file={f} n={i + 1} />
      ))}
    </Card>
  );
}

export function DiaryReadScreen({
  reading,
  onBack,
}: {
  reading: DiaryReading;
  onBack: () => void;
}) {
  const user = useSession(s => s.user);
  const { remind } = reading;
  return (
    <PageScreen title={reading.title} sub={reading.sub} onBack={onBack}>
      <Part
        part="taught"
        text={reading.taught}
        files={reading.files}
        chapter={reading.chapter}
        given={reading.given?.taught}
      />
      <Part
        part="homework"
        text={reading.homework}
        files={reading.files}
        given={reading.given?.homework}
      />
      {remind && user && canOnSchool(user, 'progress.manage') && (
        <ActionButtons actions={[remindAction(remind)]} />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  part: { gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  words: { lineHeight: 22 },
  image: { width: '100%', borderRadius: 12 },
  loading: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.blue[1],
  },
});
