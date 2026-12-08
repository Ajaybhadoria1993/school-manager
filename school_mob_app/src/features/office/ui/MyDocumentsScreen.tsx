/** My documents: the joining papers the school asks for. Each shows if it is given; a photo of it can be added or replaced here, and what the school uploaded shows too. */
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { askCamera } from '@/core/device/camera';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { colors, tones } from '@/core/theme/theme';
import { dot, fullDay } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Pill, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { officeApi } from '../api';
import {
  isPhoto,
  MAX_DOCUMENT_BYTES,
  type DocumentPhoto,
  type PersonDocument,
} from '../model';

const LONGEST_SIDE = 1600;

/** A given photo, opened full size. */
function Viewer({
  base,
  doc,
  onClose,
}: {
  base: string;
  doc: PersonDocument;
  onClose: () => void;
}) {
  const photo = useQuery({
    queryKey: ['office', 'photo', base, doc.key, doc.file?.uploadedAt],
    queryFn: () => officeApi.photo(base, doc.key, doc.file?.contentType ?? ''),
    enabled: !!doc.file && isPhoto(doc.file.contentType),
  });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        {!doc.file || !isPhoto(doc.file.contentType) ? (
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
            accessibilityLabel={doc.label}
          />
        ) : (
          <ActivityIndicator color={colors.white} />
        )}
        <Pressable
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="Close document"
          style={styles.close}
        >
          <Icon name="close" size={22} color={colors.white} />
        </Pressable>
      </View>
    </Modal>
  );
}

function Row({ base, doc }: { base: string; doc: PersonDocument }) {
  // `base` is where the files are (a student's: /students/:id/files).
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);

  const save = useMutation({
    mutationFn: (photo: DocumentPhoto) => officeApi.save(base, doc.key, photo),
    onSuccess: () => {
      showToast(`${doc.label} is saved. The school can see it.`);
      void client.invalidateQueries({ queryKey: ['office'] });
      setOpen(false);
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });

  const pick = async (source: 'camera' | 'gallery') => {
    if (source === 'camera' && !(await askCamera())) {
      showToast('Allow the camera in the phone settings.', true);
      return;
    }
    const res = await (source === 'camera' ? launchCamera : launchImageLibrary)(
      {
        mediaType: 'photo',
        maxWidth: LONGEST_SIDE,
        maxHeight: LONGEST_SIDE,
        quality: 0.8,
        selectionLimit: 1,
        saveToPhotos: false,
      },
    );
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
    const a = res.assets?.[0];
    if (!a?.uri) {
      return;
    }
    if ((a.fileSize ?? 0) > MAX_DOCUMENT_BYTES) {
      showToast('That photo is bigger than 2 MB. Choose a smaller one.', true);
      return;
    }
    save.mutate({
      uri: a.uri,
      name: a.fileName ?? `${doc.key}-${Date.now()}.jpg`,
      type: a.type ?? 'image/jpeg',
    });
  };

  return (
    <View style={styles.rowBox}>
      <ListRow
        title={doc.label}
        sub={
          doc.file
            ? dot(doc.file.name, fullDay(doc.file.uploadedAt))
            : 'Not given yet'
        }
        right={
          <Pill
            text={doc.file ? 'Given' : 'Not given'}
            tone={doc.file ? 'green' : 'amber'}
          />
        }
        onPress={() => setOpen(!open)}
      />
      {open && (
        <Card style={styles.actions}>
          {doc.file && (
            <AppButton
              title="See the document"
              icon="image"
              ghost
              onPress={() => setViewing(true)}
            />
          )}
          <AppButton
            title={doc.file ? 'Take a new photo' : 'Take a photo'}
            icon="camera"
            loading={save.isPending}
            onPress={() => void pick('camera')}
          />
          <AppButton
            title={doc.file ? 'Choose a new photo' : 'Choose from photos'}
            icon="plus"
            ghost
            disabled={save.isPending}
            onPress={() => void pick('gallery')}
          />
          <AppText size={11.5} color={colors.muted}>
            A photo up to 2 MB. A PDF is added on the website.
          </AppText>
        </Card>
      )}
      {viewing && (
        <Viewer base={base} doc={doc} onClose={() => setViewing(false)} />
      )}
    </View>
  );
}

/** The documents of the signed-in person (`ApiEndpoints.myDocuments`), or of a teacher or staff member the school opens (`person`). */
export function MyDocumentsScreen({
  onBack,
  base = ApiEndpoints.myDocuments,
  files = base,
  person,
}: {
  onBack: () => void;
  base?: string;
  /** Where the files are kept, when the list is read from somewhere else (a student's profile). */
  files?: string;
  person?: string;
}) {
  const query = useQuery({
    queryKey: ['office', 'documents', base],
    queryFn: () => officeApi.documents(base),
  });
  const docs = query.data;
  const given = docs?.filter(d => d.file).length ?? 0;
  return (
    <PageScreen
      title={person ? 'Documents' : 'My documents'}
      sub={person}
      onBack={onBack}
    >
      {query.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : !docs ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <>
          <Stats
            items={[
              { value: given, label: 'Given', tone: 'green' },
              { value: docs.length - given, label: 'Not given', tone: 'amber' },
            ]}
          />
          <Note
            text={
              person
                ? `Tap a document to see it or add its photo. ${person} sees it in My documents.`
                : 'Tap a document to see it or add its photo. The school can add them too, and they show here.'
            }
            tone="sky"
            icon="folder"
          />
          {docs.length === 0 ? (
            <EmptyCard icon="folder" text="The school asks for no document." />
          ) : (
            docs.map(d => <Row key={d.key} base={files} doc={d} />)
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  rowBox: { gap: 6 },
  actions: { gap: 8 },
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { width: '100%', height: '85%' },
  close: {
    position: 'absolute',
    top: 48,
    right: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: tones.blue[0],
    alignItems: 'center',
    justifyContent: 'center',
  },
});
