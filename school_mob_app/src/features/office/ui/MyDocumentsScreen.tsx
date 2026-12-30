/**
 * My documents: the joining papers the school asks for. Each shows if it is given; a photo or a PDF of it can be added here, and what the school
 * uploaded shows too. Each paper has an optional back side (2026-12-08). A paper given is locked (docs/requests.md): "Are you sure?" before
 * it goes, and a new photo afterwards needs a request the school admin accepts.
 */
import { FeatureGate } from '@/shared/ui/FeatureGate';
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
import { pickDocumentPdf } from '@/core/device/documentPdf';
import { PdfView } from '@/shared/ui/PdfView';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { colors, tones } from '@/core/theme/theme';
import { dot, fullDay } from '@/features/pages/format';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { KeyboardRoom } from '@/shared/ui/KeyboardRoom';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Pill, Stats } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { LockedActions } from '@/features/requests/ui/LockedActions';
import {
  documentPart,
  mayChangeNow,
  type ChangeTarget,
} from '@/features/requests/model';
import { chatTime } from '@/core/utils/dates';
import { Alert } from 'react-native';
import { useChangeLock } from '@/features/requests/useChangeLock';
import { officeApi } from '../api';
import {
  givenLine,
  isFresh,
  isPhoto,
  MAX_DOCUMENT_BYTES,
  type DocumentFile,
  type DocumentPhoto,
  type DocumentSide,
} from '../model';

/** One side of one paper, as a row shows it. */
interface Paper {
  key: string;
  label: string;
  side: DocumentSide;
  file: DocumentFile | null;
}

const LONGEST_SIDE = 1600;

/** A given photo, opened full size. */
function Viewer({
  base,
  doc,
  onClose,
}: {
  base: string;
  doc: Paper;
  onClose: () => void;
}) {
  const photo = useQuery({
    queryKey: [
      'office',
      'photo',
      base,
      doc.key,
      doc.side,
      doc.file?.uploadedAt,
    ],
    queryFn: () =>
      officeApi.photo(base, doc.key, doc.file?.contentType ?? '', doc.side),
    enabled: !!doc.file,
  });
  const pdf = !!doc.file && !isPhoto(doc.file.contentType);
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardRoom>
        <View style={styles.viewer}>
          {photo.isError ? (
            <AppText color={colors.white} weight={600}>
              {apiErrorMessage(photo.error)}
            </AppText>
          ) : photo.data && pdf ? (
            // A PDF page by page, in the app (2026-12-27).
            <View style={styles.pdf}>
              <PdfView
                base64={photo.data.slice(photo.data.indexOf(',') + 1)}
                label={doc.label}
              />
            </View>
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
      </KeyboardRoom>
    </Modal>
  );
}

function Row({
  base,
  doc,
  target,
  lock,
}: {
  base: string;
  doc: Paper;
  /** What a change request is about; null when nothing locks it. */
  target: ChangeTarget | null;
  lock: ReturnType<typeof useChangeLock>;
}) {
  // `base` is where the files are (a student's: /students/:id/files).
  const client = useQueryClient();
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  // My own paper, given less than 15 minutes ago: still mine to change or remove (2026-12-30); then the lock.
  const fresh = isFresh(doc.file);
  const state = target && !fresh ? lock.stateOf(target, !!doc.file) : 'free';
  const mayChange = mayChangeNow(state);
  // A paper the school keeps (a student's, a teacher's or staff member's on the school's pages) can be taken off; one's own My documents cannot.
  const removable = base !== ApiEndpoints.myDocuments;

  const drop = useMutation({
    mutationFn: () => officeApi.remove(base, doc.key, doc.side),
    onSuccess: () => {
      showToast(`${doc.label} is removed.`);
      void client.invalidateQueries({ queryKey: ['office'] });
      // An accepted request is used up.
      lock.refresh();
      setOpen(false);
    },
    onError: e => showToast(apiErrorMessage(e), true),
  });
  const askRemove = () =>
    Alert.alert(`Remove ${doc.label}?`, 'The file is taken off.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => drop.mutate() },
    ]);

  const save = useMutation({
    mutationFn: (photo: DocumentPhoto) =>
      officeApi.save(base, doc.key, photo, doc.side),
    onSuccess: () => {
      showToast(`${doc.label} is saved. The school can see it.`);
      void client.invalidateQueries({ queryKey: ['office'] });
      if (doc.file) {
        // The accepted request is used up.
        lock.refresh();
      }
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
    const photo = {
      uri: a.uri,
      name: a.fileName ?? `${doc.key}-${Date.now()}.jpg`,
      type: a.type ?? 'image/jpeg',
    };
    lock.askSure(doc.label, () => save.mutate(photo));
  };

  /** A PDF from the phone's files (2026-12-27; before, a PDF was added on the website only). */
  const pickPdf = async () => {
    try {
      const file = await pickDocumentPdf(doc.key);
      if (file) {
        lock.askSure(doc.label, () => save.mutate(file));
      }
    } catch (e) {
      showToast(e instanceof Error ? e.message : apiErrorMessage(e), true);
    }
  };

  return (
    <View style={styles.rowBox}>
      <ListRow
        title={doc.label}
        sub={
          doc.file
            ? givenLine(doc.file) ?? dot(doc.file.name, fullDay(doc.file.uploadedAt))
            : doc.side === 'back'
            ? 'Optional'
            : 'Not given yet'
        }
        right={
          <Pill
            text={doc.file ? 'Given' : 'Not given'}
            tone={doc.file ? 'green' : doc.side === 'back' ? 'grey' : 'amber'}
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
          {target && (
            <LockedActions state={state} target={target} label={doc.label} />
          )}
          {fresh && doc.file?.changeableUntil ? (
            <AppText size={12} weight={600} color={tones.amber[0]}>
              {`You can change or remove it till ${chatTime(doc.file.changeableUntil)}.`}
            </AppText>
          ) : null}
          {mayChange && (
            <FeatureGate features={['documentUpload']} style={styles.actions}>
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
              <AppButton
                title={doc.file ? 'Choose a new PDF file' : 'Choose a PDF file'}
                icon="file"
                ghost
                disabled={save.isPending}
                onPress={() => void pickPdf()}
              />
              <AppText size={11.5} color={colors.muted}>
                A photo or a PDF, up to 2 MB.
              </AppText>
            </FeatureGate>
          )}
          {doc.file && mayChange && removable ? (
            <AppButton
              title="Remove"
              icon="close"
              ghost
              loading={drop.isPending}
              onPress={askRemove}
            />
          ) : null}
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
  const docs = query.data?.documents;
  const requestTarget = query.data?.requestTarget ?? null;
  const given = docs?.filter(d => d.file).length ?? 0;
  const lock = useChangeLock(!!docs?.some(d => d.file || d.back));
  // A student's papers are asked about by the student (their files: /students/:id/files); a teacher's or staff member's by their record.
  const studentId = /^\/students\/([^/]+)\/files$/.exec(files)?.[1];
  const targetOf = (key: string, side: DocumentSide): ChangeTarget | null =>
    studentId
      ? {
          kind: 'student_document',
          targetId: studentId,
          part: documentPart(key, side),
        }
      : requestTarget
      ? {
          kind: 'person_document',
          targetId: requestTarget,
          part: documentPart(key, side),
        }
      : null;
  const rowOf = (paper: Paper) => (
    <Row
      key={`${paper.key}:${paper.side}`}
      base={files}
      doc={paper}
      target={targetOf(paper.key, paper.side)}
      lock={lock}
    />
  );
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
            docs.map(d => (
              <React.Fragment key={d.key}>
                {rowOf({
                  key: d.key,
                  label: d.label,
                  side: 'front',
                  file: d.file,
                })}
                {/* The back side, once the front is in: optional. */}
                {d.file &&
                  rowOf({
                    key: d.key,
                    label: `${d.label} (back side)`,
                    side: 'back',
                    file: d.back ?? null,
                  })}
              </React.Fragment>
            ))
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
  pdf: { width: '100%', height: '86%', marginTop: 40 },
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
