/**
 * A child's photo and their parents' photos on the child's page (the website's FacePhotoPicker / ParentPhotoField, 2026-12-27; the app
 * 2026-12-28): a picture from the camera or the gallery is saved at once, Remove takes it away. Whoever has `students.edit`; the server checks
 * again. The server takes up to 300 KB, so the picture is made small first.
 */
import { Alert } from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { askCamera } from '@/core/device/camera';
import { authedApi } from '@/core/network/apiClient';
import { withProgress } from '@/core/network/uploadProgress';
import { askFirst } from '@/shared/ui/askFirst';

const MAX_PHOTO_BYTES = 300 * 1024;
/** No side longer than this: a face for a card. */
const LONGEST_SIDE = 800;

export interface PickedPhoto {
  uri: string;
  type: string;
  name: string;
}

/** A picture from the camera or the gallery, or null (they changed their mind). Says why when it cannot be used. */
export async function pickPhoto(
  source: 'camera' | 'gallery',
  say: (text: string) => void,
): Promise<PickedPhoto | null> {
  if (source === 'camera' && !(await askCamera())) {
    say('Allow the camera in the phone settings.');
    return null;
  }
  const open = source === 'camera' ? launchCamera : launchImageLibrary;
  const res = await open({
    mediaType: 'photo',
    maxWidth: LONGEST_SIDE,
    maxHeight: LONGEST_SIDE,
    quality: 0.7,
    selectionLimit: 1,
    saveToPhotos: false,
  });
  if (res.didCancel) {
    return null;
  }
  const asset = res.assets?.[0];
  if (res.errorCode || !asset?.uri) {
    say(res.errorMessage ?? 'The picture could not be opened.');
    return null;
  }
  if ((asset.fileSize ?? 0) > MAX_PHOTO_BYTES) {
    say('The photo is bigger than 300 KB. Choose a smaller picture.');
    return null;
  }
  return {
    uri: asset.uri,
    type: asset.type ?? 'image/jpeg',
    name: asset.fileName ?? 'photo.jpg',
  };
}

const photoPath = (studentId: string, guardianId: string | null) =>
  guardianId
    ? `/documents/students/${studentId}/parents/${guardianId}/photo`
    : `/documents/students/${studentId}/photo`;

const putPhoto = (path: string, photo: PickedPhoto) => {
  const form = new FormData();
  form.append('photo', photo as unknown as Blob);
  return withProgress(onUploadProgress =>
    authedApi.put(path, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress,
      timeout: 120_000,
    }),
  );
};

/** The signed-in person's own photo (Settings, everyone who works at the school). */
export const myPhotoApi = {
  read: async () =>
    (await authedApi.get<{ data: { photo: string | null } }>('/profile/photo'))
      .data.data.photo,
  save: (photo: PickedPhoto) => putPhoto('/profile/photo', photo),
  remove: () => authedApi.delete('/profile/photo'),
};

export const photoApi = {
  save: (studentId: string, guardianId: string | null, photo: PickedPhoto) =>
    putPhoto(photoPath(studentId, guardianId), photo),
  remove: (studentId: string, guardianId: string | null) =>
    authedApi.delete(photoPath(studentId, guardianId)),
};

/** Asks where the picture comes from (and offers Remove when there is one). */
export function askPhotoSource(
  whose: string,
  has: boolean,
  choose: (answer: 'camera' | 'gallery' | 'remove') => void,
  onDismiss?: () => void,
) {
  Alert.alert(
    `Photo of ${whose}`,
    undefined,
    [
      ...(has
        ? [
            {
              text: 'Remove',
              style: 'destructive' as const,
              onPress: () =>
                askFirst(
                  `The photo of ${whose} will be removed.`,
                  'Yes, remove',
                  () => choose('remove'),
                  { danger: true, onCancel: onDismiss },
                ),
            },
          ]
        : []),
      { text: 'Gallery', onPress: () => choose('gallery') },
      { text: 'Camera', onPress: () => choose('camera') },
    ],
    { cancelable: true, onDismiss },
  );
}

/**
 * The whole change as one promise, for a page button: where from, then saved or removed. Says what happened ('' when they changed their mind);
 * a refusal is thrown.
 */
export function changePhoto(
  whose: string,
  has: boolean,
  api: {
    save: (photo: PickedPhoto) => Promise<unknown>;
    remove: () => Promise<unknown>;
  },
): Promise<string> {
  return new Promise((resolve, reject) => {
    const say = (text: string) => reject(new Error(text));
    askPhotoSource(
      whose,
      has,
      choice => {
        void (async () => {
          try {
            if (choice === 'remove') {
              await api.remove();
              resolve('Photo removed');
              return;
            }
            const photo = await pickPhoto(choice, say);
            if (!photo) {
              resolve('');
              return;
            }
            await api.save(photo);
            resolve('Photo saved');
          } catch (e) {
            reject(e);
          }
        })();
      },
      () => resolve(''),
    );
  });
}
