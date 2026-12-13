/** The syllabus itself on the phone: its words and photos (the window it opens in: shared/ui/SheetWindow). */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { PhotoBox } from '@/features/classwork/ui/PhotoBox';
import { AppText } from '@/shared/ui/AppText';
import type { ChapterFile } from '../chaptersModel';

const nothing = () => {};

/** Saved photos of a syllabus, each opening full size; nothing is added or taken off here. */
export function SyllabusPhotos({ files }: { files?: ChapterFile[] }) {
  if (!files?.length) {
    return null;
  }
  return (
    <PhotoBox
      part="syllabus"
      saved={files}
      added={[]}
      onAdd={nothing}
      onRemoveSaved={nothing}
      onRemoveAdded={nothing}
      closed
    />
  );
}

export function SyllabusPart({
  text,
  files,
}: {
  text: string;
  files?: ChapterFile[];
}) {
  return (
    <View style={styles.part}>
      {!!text && (
        <AppText size={14} selectable>
          {text}
        </AppText>
      )}
      <SyllabusPhotos files={files} />
    </View>
  );
}

const styles = StyleSheet.create({
  part: { gap: 6 },
});
