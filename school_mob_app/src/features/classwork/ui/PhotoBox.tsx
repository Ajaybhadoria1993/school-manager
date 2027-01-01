/** The photos of one half of a diary (class work or homework), or of an exam's syllabus: saved, new, and the buttons to add. */
import { FeatureGate } from '@/shared/ui/FeatureGate';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { askCamera } from '@/core/device/camera';
import { useQuery } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';
import { Icon } from '@/shared/ui/Icon';
import { showToast } from '@/shared/ui/toast';
import { examsApi } from '@/features/exams/api';
import { classworkApi } from '../api';
import {
  LONGEST_SIDE,
  MAX_FILES_PER_PART,
  MAX_FILE_BYTES,
  PART_WORD,
  type DiaryPart,
  type NewPhoto,
} from '../model';

/** Whose photos these are: a half of the diary, or a syllabus. */
type Part = DiaryPart | 'syllabus';

interface SavedPhoto {
  id: string;
  name: string;
  contentType: string;
}

/** A saved photo, opened full size. */
function Viewer({
  part,
  file,
  onClose,
}: {
  part: Part;
  file: SavedPhoto;
  onClose: () => void;
}) {
  const source = part === 'syllabus' ? examsApi : classworkApi;
  const photo = useQuery({
    queryKey: [part === 'syllabus' ? 'syllabus' : 'classwork', 'photo', file.id],
    queryFn: () => source.photo(file.id, file.contentType),
    enabled: file.contentType !== 'application/pdf',
  });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardRoom>
        <View style={styles.viewer}>
          {file.contentType === 'application/pdf' ? (
            <AppText color={colors.white} weight={600}>
              A PDF opens on the website.
            </AppText>
          ) : photo.isError ? (
            <AppText color={colors.white} weight={600}>
              {apiErrorMessage(photo.error)}
            </AppText>
          ) : photo.data ? (
            <Image
              source={{ uri: photo.data }}
              style={styles.full}
              resizeMode="contain"
              accessibilityLabel={file.name}
            />
          ) : (
            <ActivityIndicator color={colors.white} />
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            style={styles.close}
          >
            <Icon name="close" size={22} color={colors.white} />
          </Pressable>
        </View>
      </KeyboardRoom>
    </Modal>
  );
}

export function PhotoBox<T extends SavedPhoto>({
  part,
  saved,
  added,
  onAdd,
  onRemoveSaved,
  onRemoveAdded,
  lockedIds = [],
  closed = false,
}: {
  part: Part;
  saved: T[];
  added: NewPhoto[];
  onAdd: (photos: NewPhoto[]) => void;
  onRemoveSaved: (file: T) => void;
  onRemoveAdded: (photo: NewPhoto) => void;
  /** Saved photos that are locked (docs/requests.md): a lock in place of the cross, which asks the school admin. */
  lockedIds?: string[];
  /** Nothing added or taken off any more (the homework of a day that is over): the photos only open. */
  closed?: boolean;
}) {
  const [viewing, setViewing] = useState<T | null>(null);
  const left = MAX_FILES_PER_PART - saved.length - added.length;
  const word = part === 'syllabus' ? part : PART_WORD[part].toLowerCase();

  const pick = async (source: 'camera' | 'gallery') => {
    if (source === 'camera' && !(await askCamera())) {
      showToast('Allow the camera in the phone settings.', true);
      return;
    }
    const open = source === 'camera' ? launchCamera : launchImageLibrary;
    const res = await open({
      mediaType: 'photo',
      maxWidth: LONGEST_SIDE,
      maxHeight: LONGEST_SIDE,
      quality: 0.8,
      selectionLimit: source === 'gallery' ? left : 1,
      saveToPhotos: false,
    });
    if (res.didCancel) {
      return;
    }
    if (res.errorCode) {
      showToast(
        res.errorCode === 'camera_unavailable'
          ? 'This phone has no camera to use.'
          : res.errorCode === 'permission'
          ? 'Allow the camera or photos in the phone settings.'
          : res.errorMessage ?? 'Could not get the photo.',
        true,
      );
      return;
    }
    const good: NewPhoto[] = [];
    for (const a of res.assets ?? []) {
      if (!a.uri) {
        continue;
      }
      if ((a.fileSize ?? 0) > MAX_FILE_BYTES) {
        showToast(
          'That photo is bigger than 2 MB. Choose a smaller one.',
          true,
        );
        continue;
      }
      good.push({
        uri: a.uri,
        name: a.fileName ?? `${part}-${Date.now()}.jpg`,
        type: a.type ?? 'image/jpeg',
      });
    }
    if (good.length > 0) {
      onAdd(good.slice(0, left));
    }
  };

  return (
    <View style={styles.box}>
      {(saved.length > 0 || added.length > 0) && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.row}>
            {saved.map((file, i) => (
              <View key={file.id} style={styles.thumb}>
                <Pressable
                  onPress={() => setViewing(file)}
                  accessibilityRole="button"
                  accessibilityLabel={`Open saved ${word} photo ${i + 1}`}
                  style={styles.saved}
                >
                  <Icon name="image" size={22} color={colors.link} />
                  <AppText size={11} weight={700} color={colors.link}>
                    {file.contentType === 'application/pdf'
                      ? 'PDF'
                      : `Photo ${i + 1}`}
                  </AppText>
                </Pressable>
                {!closed && (
                  <Pressable
                    onPress={() => onRemoveSaved(file)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={
                      lockedIds.includes(file.id)
                        ? `Request to change saved ${word} photo ${i + 1}`
                        : `Take off saved ${word} photo ${i + 1}`
                    }
                    style={styles.x}
                  >
                    <Icon
                      name={lockedIds.includes(file.id) ? 'lock' : 'close'}
                      size={13}
                      color={colors.white}
                    />
                  </Pressable>
                )}
              </View>
            ))}
            {added.map((photo, i) => (
              <View key={photo.uri} style={styles.thumb}>
                <Image
                  source={{ uri: photo.uri }}
                  style={styles.image}
                  accessibilityLabel={`New ${word} photo ${i + 1}`}
                />
                <Pressable
                  onPress={() => onRemoveAdded(photo)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove new ${word} photo ${i + 1}`}
                  style={styles.x}
                >
                  <Icon name="close" size={13} color={colors.white} />
                </Pressable>
              </View>
            ))}
          </View>
        </ScrollView>
      )}
      {!closed && (
        <FeatureGate features={['photoUpload']}>
        <View style={styles.buttons}>
          <Pressable
            disabled={left <= 0}
            onPress={() => void pick('camera')}
            accessibilityRole="button"
            accessibilityLabel={`Take ${word} photo`}
            accessibilityState={{ disabled: left <= 0 }}
            style={[styles.add, left <= 0 && styles.off]}
          >
            <Icon name="camera" size={18} color={colors.link} />
            <AppText size={12.5} weight={700} color={colors.link}>
              Take photo
            </AppText>
          </Pressable>
          <Pressable
            disabled={left <= 0}
            onPress={() => void pick('gallery')}
            accessibilityRole="button"
            accessibilityLabel={`Choose ${word} photo`}
            accessibilityState={{ disabled: left <= 0 }}
            style={[styles.add, left <= 0 && styles.off]}
          >
            <Icon name="image" size={18} color={colors.link} />
            <AppText size={12.5} weight={700} color={colors.link}>
              From gallery
            </AppText>
          </Pressable>
          {/* Only when full: why the two buttons are off. */}
          {left <= 0 && (
            <AppText size={11} color={colors.muted}>
              Up to {MAX_FILES_PER_PART}
            </AppText>
          )}
        </View>
        </FeatureGate>
      )}
      {viewing && (
        <Viewer part={part} file={viewing} onClose={() => setViewing(null)} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 10 },
  row: { flexDirection: 'row', gap: 10, paddingVertical: 4 },
  thumb: { width: 76, height: 76 },
  image: { width: 76, height: 76, borderRadius: 14 },
  saved: {
    width: 76,
    height: 76,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: tones.blue[1],
  },
  x: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dc2626',
  },
  buttons: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  add: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: tones.blue[1],
  },
  off: { opacity: 0.4 },
  viewer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.92)',
  },
  full: { width: '100%', height: '85%' },
  close: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
});
