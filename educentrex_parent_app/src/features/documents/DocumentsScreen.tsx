/**
 * The child's papers (2026-12-27, the owner: "parent app se bachche ke documents upload karein to school side ho jaayein, aur school ne jo upload
 * kiye wo parent bhi dekh paaye"). Every paper the school asks for, with who gave it and when. A paper still missing is given here (a photo, or
 * a PDF from the phone's files) and goes straight to the school; a paper given opens in the app (a picture, or a PDF page by page). A paper
 * already given is the school's to change, except one the parent gave less than 15 minutes ago (2026-12-30, the owner): they may give it again
 * or take it off; "Are you sure?" says so before it goes.
 */
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import {
  errorCodes,
  isErrorWithCode,
  pick,
  types,
} from '@react-native-documents/picker';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import { apiErrorMessage } from '@/core/network/apiClient';
import { colors, tones } from '@/core/theme/theme';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Pill, Stats } from '@/shared/ui/kit';
import { EmptyCard } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { ChildPage, Loaded } from '../child/ChildPage';
import type {
  ChildDocumentFile,
  ChildSummary,
  DocumentSide,
  PickedFile,
} from '../child/types';
import {
  givenLine,
  GRACE_MINUTES,
  isFresh,
  isPhoto,
  MAX_DOCUMENT_BYTES,
  tillTime,
  useChildDocuments,
  useDocumentFile,
  useGiveDocument,
  useRemoveDocument,
} from './api';
import { PdfView } from './PdfView';

/** One side of one paper, as a row shows it. */
interface Paper {
  key: string;
  label: string;
  side: DocumentSide;
  file: ChildDocumentFile | null;
}

const LONGEST_SIDE = 1600;
const TOO_BIG = 'The file is bigger than 2 MB. Choose a smaller one.';

/** A photo from the camera or the phone's photos; null when nothing was chosen. */
async function pickPhoto(
  source: 'camera' | 'gallery',
  key: string,
): Promise<PickedFile | null> {
  const res = await (source === 'camera' ? launchCamera : launchImageLibrary)({
    mediaType: 'photo',
    maxWidth: LONGEST_SIDE,
    maxHeight: LONGEST_SIDE,
    quality: 0.8,
    selectionLimit: 1,
    saveToPhotos: false,
  });
  if (res.didCancel) {
    return null;
  }
  if (res.errorCode) {
    throw new Error(
      res.errorCode === 'camera_unavailable'
        ? 'This phone has no camera to use.'
        : res.errorCode === 'permission'
        ? 'Allow the camera or photos in the phone settings.'
        : res.errorMessage ?? 'Could not get the photo.',
    );
  }
  const a = res.assets?.[0];
  if (!a?.uri) {
    return null;
  }
  if ((a.fileSize ?? 0) > MAX_DOCUMENT_BYTES) {
    throw new Error(TOO_BIG);
  }
  return {
    uri: a.uri,
    name: a.fileName ?? `${key}-${Date.now()}.jpg`,
    type: a.type ?? 'image/jpeg',
  };
}

/** A PDF from the phone's files; null when nothing was chosen. */
async function pickPdf(key: string): Promise<PickedFile | null> {
  try {
    const [file] = await pick({ type: [types.pdf] });
    if (!file) {
      return null;
    }
    if ((file.size ?? 0) > MAX_DOCUMENT_BYTES) {
      throw new Error(TOO_BIG);
    }
    return {
      uri: file.uri,
      name: file.name ?? `${key}.pdf`,
      type: file.type ?? 'application/pdf',
    };
  } catch (e) {
    if (isErrorWithCode(e) && e.code === errorCodes.OPERATION_CANCELED) {
      return null;
    }
    throw e;
  }
}

/** A given paper, opened full size: a picture, or a PDF page by page. */
function Viewer({
  childId,
  doc,
  onClose,
}: {
  childId: string;
  doc: Paper;
  onClose: () => void;
}) {
  const bytes = useDocumentFile(childId, doc.key, doc.side, doc.file);
  const type = doc.file?.contentType ?? '';
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        {bytes.isError ? (
          <AppText color={colors.white} weight={600} style={styles.center}>
            {apiErrorMessage(bytes.error)}
          </AppText>
        ) : bytes.data && isPhoto(type) ? (
          <Image
            source={{ uri: `data:${type};base64,${bytes.data}` }}
            style={styles.full}
            resizeMode="contain"
            accessibilityLabel={doc.label}
          />
        ) : bytes.data ? (
          <View style={styles.pdf}>
            <PdfView base64={bytes.data} label={doc.label} />
          </View>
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

/** A PDF chosen on the phone, as base64 for PdfView; null while it is read, '' when it cannot be read here. */
function useLocalPdf(file: PickedFile) {
  const [base64, setBase64] = useState<string | null>(null);
  useEffect(() => {
    if (isPhoto(file.type)) {
      return;
    }
    let live = true;
    (async () => {
      try {
        const blob = await (await fetch(file.uri)).blob();
        const url = await new Promise<string>((done, fail) => {
          const reader = new FileReader();
          reader.onload = () => done(String(reader.result));
          reader.onerror = () => fail(reader.error);
          reader.readAsDataURL(blob);
        });
        if (live) {
          setBase64(url.slice(url.indexOf(',') + 1));
        }
      } catch {
        if (live) {
          setBase64('');
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [file]);
  return base64;
}

/**
 * The paper chosen, shown before it goes (2026-12-30, the owner: the parent sees what they put, and checks it): the photo large, or the PDF page by
 * page, with what happens after: 15 minutes to change or remove it, then only the school. Upload sends it; Choose again closes it.
 */
function CheckBeforeUpload({
  file,
  label,
  busy,
  onUpload,
  onAgain,
}: {
  file: PickedFile;
  label: string;
  busy: boolean;
  onUpload: () => void;
  onAgain: () => void;
}) {
  const pdf = useLocalPdf(file);
  const photo = isPhoto(file.type);
  return (
    <Modal transparent animationType="fade" onRequestClose={onAgain}>
      <View style={styles.viewer}>
        <View style={styles.check}>
          <AppText size={16} weight={700}>
            {`Check ${label}`}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            {`Is it the right paper, and can every word be read? You can change or remove it for ${GRACE_MINUTES} minutes after uploading. After that only the school can change it.`}
          </AppText>
        </View>
        {photo ? (
          <Image
            source={{ uri: file.uri }}
            style={styles.preview}
            resizeMode="contain"
            accessibilityLabel={`${label}, chosen`}
          />
        ) : pdf ? (
          <View style={styles.previewPdf}>
            <PdfView base64={pdf} label={`${label}, chosen`} />
          </View>
        ) : pdf === '' ? (
          <AppText color={colors.white} weight={600} style={styles.center}>
            {`${file.name}: the PDF cannot be shown here. Open it after uploading with See the document.`}
          </AppText>
        ) : (
          <ActivityIndicator color={colors.white} />
        )}
        <View style={styles.checkButtons}>
          <AppButton title="Upload" icon="check" loading={busy} onPress={onUpload} />
          <AppButton title="Choose again" ghost disabled={busy} onPress={onAgain} />
        </View>
      </View>
    </Modal>
  );
}

function Row({ childId, doc }: { childId: string; doc: Paper }) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState(false);
  // The paper chosen, shown before it goes.
  const [checking, setChecking] = useState<PickedFile | null>(null);
  const give = useGiveDocument(childId);
  const drop = useRemoveDocument(childId);
  // My own paper, given less than 15 minutes ago: still mine to change or remove.
  const fresh = isFresh(doc.file);

  const choose = async (how: 'camera' | 'gallery' | 'pdf') => {
    try {
      const file =
        how === 'pdf' ? await pickPdf(doc.key) : await pickPhoto(how, doc.key);
      if (file) {
        // Seen and checked first (2026-12-30): after a few minutes only the school changes it.
        setChecking(file);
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
            ? givenLine(doc.file)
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
          {doc.file ? (
            <AppButton
              title="See the document"
              icon="eye"
              ghost
              onPress={() => setViewing(true)}
            />
          ) : null}
          {doc.file && !fresh ? (
            <AppText size={11.5} color={colors.muted}>
              To change it, ask the school.
            </AppText>
          ) : (
            <>
              {fresh && doc.file?.changeableUntil ? (
                <AppText size={12} weight={600} color={tones.amber[0]}>
                  {`You can change or remove it till ${tillTime(doc.file.changeableUntil)}. After that only the school can change it.`}
                </AppText>
              ) : null}
              <AppButton
                title={doc.file ? 'Take a new photo' : 'Take a photo'}
                icon="camera"
                loading={give.isPending}
                onPress={() => void choose('camera')}
              />
              <AppButton
                title={doc.file ? 'Choose a new photo' : 'Choose from photos'}
                icon="image"
                ghost
                disabled={give.isPending}
                onPress={() => void choose('gallery')}
              />
              <AppButton
                title={doc.file ? 'Choose a new PDF file' : 'Choose a PDF file'}
                icon="file"
                ghost
                disabled={give.isPending}
                onPress={() => void choose('pdf')}
              />
              {fresh ? (
                <AppButton
                  title="Remove"
                  icon="close"
                  ghost
                  loading={drop.isPending}
                  onPress={() =>
                    Alert.alert(`Remove ${doc.label}?`, 'The file is taken off.', [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Remove',
                        style: 'destructive',
                        onPress: () =>
                          drop.mutate(
                            { key: doc.key, side: doc.side },
                            { onSuccess: () => setOpen(false) },
                          ),
                      },
                    ])
                  }
                />
              ) : null}
              <AppText size={11.5} color={colors.muted}>
                A photo or a PDF, up to 2 MB. It goes to the school at once.
              </AppText>
            </>
          )}
        </Card>
      )}
      {viewing && (
        <Viewer childId={childId} doc={doc} onClose={() => setViewing(false)} />
      )}
      {checking && (
        <CheckBeforeUpload
          file={checking}
          label={doc.label}
          busy={give.isPending}
          onAgain={() => setChecking(null)}
          onUpload={() =>
            give.mutate(
              { key: doc.key, side: doc.side, file: checking },
              {
                onSuccess: () => {
                  setChecking(null);
                  setOpen(false);
                },
              },
            )
          }
        />
      )}
    </View>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const query = useChildDocuments(child.id);
  return (
    <Loaded query={query}>
      {docs => {
        if (docs.length === 0) {
          return (
            <EmptyCard icon="folder" text="The school asks for no documents." />
          );
        }
        const given = docs.filter(d => d.file).length;
        // The back of a paper comes after its front is given (it is optional).
        const papers: Paper[] = docs.flatMap(d => [
          { key: d.key, label: d.label, side: 'front' as const, file: d.file },
          ...(d.file
            ? [
                {
                  key: d.key,
                  label: `${d.label} (back side)`,
                  side: 'back' as const,
                  file: d.back ?? null,
                },
              ]
            : []),
        ]);
        return (
          <>
            <Stats
              items={[
                { value: given, label: 'Given', tone: 'green' },
                {
                  value: docs.length - given,
                  label: 'Not given',
                  tone: 'amber',
                },
              ]}
            />
            <Note
              text="Tap a document to see it, or to upload one the school does not have yet."
              tone="sky"
              icon="folder"
            />
            {papers.map(p => (
              <Row key={`${p.key}:${p.side}`} childId={child.id} doc={p} />
            ))}
          </>
        );
      }}
    </Loaded>
  );
}

export function DocumentsScreen() {
  return (
    <ChildPage title="Documents">{child => <Body child={child} />}</ChildPage>
  );
}

const styles = StyleSheet.create({
  rowBox: { gap: 8 },
  actions: { gap: 10 },
  center: { textAlign: 'center', paddingHorizontal: 24 },
  viewer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  full: { width: '100%', height: '80%' },
  pdf: { width: '100%', height: '86%', marginTop: 40 },
  close: { position: 'absolute', top: 40, right: 20, padding: 8 },
  check: {
    width: '90%',
    gap: 6,
    padding: 14,
    borderRadius: 16,
    backgroundColor: colors.white,
  },
  preview: { width: '100%', height: '58%', marginVertical: 12 },
  previewPdf: { width: '100%', height: '58%', marginVertical: 12 },
  checkButtons: { width: '90%', gap: 10 },
});
