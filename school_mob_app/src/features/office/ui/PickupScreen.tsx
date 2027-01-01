/**
 * Pickup (the website's Student pickup > Pickup, 2026-12-27; the app 2026-12-28): type the child's name, pick the right child (the class and the
 * father tell two of one name apart), see the child's parents with their saved photos, choose who has come, a photo of that person with their
 * permission if wanted, a note, and Save. The parent is told on the app.
 */
import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { launchCamera } from 'react-native-image-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { askCamera } from '@/core/device/camera';
import { colors, tones } from '@/core/theme/theme';
import { chatTime, initialsOf } from '@/core/utils/dates';
import { classLabel } from '@/features/students/model';
import { refusalOf } from '@/features/students/admit/api';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { AppTextInput } from '@/shared/ui/AppTextInput';
import { FacePhoto } from '@/shared/ui/FacePhoto';
import { FeatureGate } from '@/shared/ui/FeatureGate';
import { SearchBox } from '@/shared/ui/filters';
import { ChoiceField } from '@/shared/ui/forms';
import { Icon } from '@/shared/ui/Icon';
import { Card, ListRow, Note, Pill } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { TopOn } from '@/shared/ui/scrollTop';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import {
  emptyAnswer,
  OTHER,
  OTHER_RELATIONS,
  EARLIER,
  pickupApi,
  pickupProblem,
  placeText,
  SOMEONE_ELSE,
  type PickupAnswer,
  type PickupFamily,
  type PickupPhoto,
} from '../pickup';
import { StudentTags, TaggedName } from '@/features/students/ui/StudentTags';

/** The server takes a photo up to 300 KB. */
const MAX_PHOTO_BYTES = 300 * 1024;
const RELATIONS = [
  ...OTHER_RELATIONS.map(r => ({ id: r, label: r })),
  { id: OTHER, label: 'Other relation' },
];

function FindStudent({ onPick }: { onPick: (id: string) => void }) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setQ(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  const found = useQuery({
    queryKey: ['pickup', 'find', q],
    queryFn: () => pickupApi.find(q),
    enabled: q.length >= 2,
  });
  const items = found.data ?? [];
  return (
    <>
      <SearchBox
        value={text}
        onChange={setText}
        placeholder="Type the name or admission number"
      />
      {q.length < 2 ? null : found.isPending ? (
        <>
          <Skeleton />
          <Skeleton />
        </>
      ) : found.isError ? (
        <ErrorCard error={found.error} onRetry={() => void found.refetch()} />
      ) : items.length === 0 ? (
        <EmptyCard icon="search" text="No student of this name." />
      ) : (
        items.map(s => (
          <ListRow
            key={s.id}
            lead={<Avatar text={initialsOf(s.name)} />}
            title={s.name}
            beside={<StudentTags id={s.id} />}
            sub={[
              placeText(s.place, classLabel),
              s.fatherName ? `Father: ${s.fatherName}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
            right={
              s.pickup.pickedUp ? (
                <Pill text="Picked up" tone="green" />
              ) : undefined
            }
            onPress={s.place ? () => onPick(s.id) : undefined}
          />
        ))
      )}
    </>
  );
}

function WhoCard({
  chosen,
  onChoose,
  title,
  sub,
  picture,
}: {
  chosen: boolean;
  onChoose: () => void;
  title: string;
  sub: string;
  picture: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onChoose}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      accessibilityLabel={`${title}, ${sub}`}
      style={[styles.who, chosen && styles.whoOn]}
    >
      {picture}
      <AppText size={13.5} weight={700} numberOfLines={1}>
        {title}
      </AppText>
      <AppText size={12} color={colors.muted} numberOfLines={1}>
        {sub}
      </AppText>
      {chosen && <Icon name="check" size={16} color={colors.link} />}
    </Pressable>
  );
}

function RecordPickup({
  family,
  onChange,
  onSaved,
}: {
  family: PickupFamily;
  onChange: () => void;
  onSaved: () => void;
}) {
  const client = useQueryClient();
  const [a, setA] = useState<PickupAnswer>(emptyAnswer);
  const [photo, setPhoto] = useState<PickupPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<PickupAnswer>) => {
    setA(v => ({ ...v, ...patch }));
    setError(null);
  };
  const { student, guardians } = family;
  const someoneElse = a.who === SOMEONE_ELSE;

  const save = useMutation({
    mutationFn: () => pickupApi.release(family, a, photo),
    onSuccess: () => {
      showToast(`${student.name} is picked up. The parent is told on the app.`);
      void client.invalidateQueries({ queryKey: ['page'] });
      void client.invalidateQueries({ queryKey: ['pickup'] });
      onSaved();
    },
    onError: e => setError(refusalOf(e).message),
  });

  async function takePhoto() {
    if (!(await askCamera())) {
      showToast('Allow the camera in the phone settings.', true);
      return;
    }
    const res = await launchCamera({
      mediaType: 'photo',
      maxWidth: 900,
      maxHeight: 900,
      quality: 0.6,
      saveToPhotos: false,
    });
    if (res.didCancel) {
      return;
    }
    const asset = res.assets?.[0];
    if (res.errorCode || !asset?.uri) {
      showToast(res.errorMessage ?? 'The camera could not be opened.', true);
      return;
    }
    if ((asset.fileSize ?? 0) > MAX_PHOTO_BYTES) {
      showToast('The photo is too big. Take it again.', true);
      return;
    }
    setPhoto({ uri: asset.uri, type: asset.type ?? 'image/jpeg' });
  }

  function submit() {
    const wrong = pickupProblem(a);
    if (wrong) {
      setError(wrong);
      return;
    }
    save.mutate();
  }

  return (
    <>
      <Card style={styles.child}>
        <FacePhoto
          photo={student.photo}
          name={student.name}
          size={52}
          fallback={<Avatar text={initialsOf(student.name)} size={52} />}
        />
        <View style={styles.flex}>
          <TaggedName id={student.id}>
            <AppText size={15} weight={700} numberOfLines={1}>
              {student.name}
            </AppText>
          </TaggedName>
          <AppText size={12.5} color={colors.muted}>
            {`${student.admissionNumber} · ${placeText(
              student.place,
              classLabel,
            )}`}
          </AppText>
        </View>
        <Pressable onPress={onChange} accessibilityRole="button" hitSlop={8}>
          <AppText size={13} weight={700} color={colors.link}>
            Change
          </AppText>
        </Pressable>
      </Card>
      {family.pickup ? (
        <Note
          tone="green"
          text={`Picked up today at ${chatTime(family.pickup.releasedAt)} by ${
            family.pickup.pickedUpByName
          } (${family.pickup.relation}).`}
        />
      ) : (
        <>
          <AppText size={13} weight={700}>
            Who has come?
          </AppText>
          <View style={styles.grid}>
            {guardians.map(g => (
              <WhoCard
                key={g.id}
                chosen={a.who === g.id}
                onChoose={() => set({ who: g.id })}
                title={g.name}
                sub={g.relation}
                picture={
                  <FacePhoto
                    photo={g.photo}
                    name={`${g.name} (${g.relation})`}
                    size={64}
                    fallback={<Avatar text={initialsOf(g.name)} size={64} />}
                  />
                }
              />
            ))}
            {/* Who came before, not a parent (2026-12-28): one tap, their details and photo are kept. */}
            {family.earlier?.map(e => (
              <WhoCard
                key={e.id}
                chosen={a.who === EARLIER + e.id}
                onChoose={() => set({ who: EARLIER + e.id })}
                title={e.name}
                sub={`${e.relation} · came before`}
                picture={
                  <FacePhoto
                    photo={e.photo}
                    name={`${e.name} (${e.relation})`}
                    size={64}
                    fallback={<Avatar text={initialsOf(e.name)} size={64} />}
                  />
                }
              />
            ))}
            <WhoCard
              chosen={someoneElse}
              onChoose={() => set({ who: SOMEONE_ELSE })}
              title="Someone else"
              sub="A relative or another person"
              picture={
                <View style={styles.plus}>
                  <Icon name="userplus" size={28} color={colors.muted} />
                </View>
              }
            />
          </View>
          {someoneElse && (
            <>
              <AppTextInput
                label="Who is it?"
                value={a.name}
                maxLength={80}
                placeholder="Full name"
                onChangeText={t => set({ name: t })}
              />
              <ChoiceField
                label="Relation to the child"
                value={a.relationChoice}
                options={RELATIONS}
                placeholder="Select relation"
                onChange={id =>
                  set({
                    relationChoice: id,
                    otherRelation: id === OTHER ? a.otherRelation : '',
                  })
                }
              />
              {a.relationChoice === OTHER && (
                <AppTextInput
                  label="Other relation"
                  value={a.otherRelation}
                  maxLength={40}
                  placeholder="For example neighbour"
                  onChangeText={t => set({ otherRelation: t })}
                />
              )}
              <AppTextInput
                label="Mobile number (optional)"
                value={a.mobile}
                keyboardType="number-pad"
                maxLength={10}
                placeholder="10-digit number"
                onChangeText={t => set({ mobile: t.replace(/\D/g, '') })}
              />
            </>
          )}
          {!!a.who && (
            <>
              <FeatureGate features={['photoUpload']}>
                <AppButton
                  title={photo ? 'Take the photo again' : 'Take a photo'}
                  icon="camera"
                  ghost
                  onPress={() => void takePhoto()}
                />
              </FeatureGate>
              {photo && (
                <View style={styles.preview}>
                  <Image
                    source={{ uri: photo.uri }}
                    style={styles.previewImage}
                    accessibilityLabel="The person who has come"
                  />
                  <Pressable
                    onPress={() => setPhoto(null)}
                    accessibilityRole="button"
                    accessibilityLabel="Remove the photo"
                    hitSlop={8}
                  >
                    <AppText size={13} weight={700} color={colors.danger}>
                      Remove
                    </AppText>
                  </Pressable>
                </View>
              )}
              <AppTextInput
                label="Note (optional)"
                value={a.note}
                maxLength={200}
                multiline
                placeholder="Add a short note"
                onChangeText={t => set({ note: t })}
              />
            </>
          )}
          {error && <Note tone="red" text={error} />}
          <AppButton
            title="Save pickup"
            icon="check"
            loading={save.isPending}
            onPress={submit}
          />
        </>
      )}
    </>
  );
}

/** `studentId`: a waiting child tapped on the list opens straight to their family (2026-12-28, the owner). */
export function PickupScreen({
  studentId,
  onBack,
}: {
  studentId?: string;
  onBack: () => void;
}) {
  const [chosen, setChosen] = useState<string | null>(studentId ?? null);
  const family = useQuery({
    queryKey: ['pickup', 'family', chosen],
    queryFn: () => pickupApi.family(chosen!),
    enabled: !!chosen,
  });
  return (
    <PageScreen title="Pickup" onBack={onBack}>
      <TopOn value={chosen} />
      {!chosen ? (
        <FindStudent onPick={setChosen} />
      ) : family.isPending ? (
        <>
          <Skeleton height={80} />
          <Skeleton height={140} />
        </>
      ) : family.isError && !family.data ? (
        <>
          <ErrorCard
            error={family.error}
            onRetry={() => void family.refetch()}
          />
          <AppButton title="Change" ghost onPress={() => setChosen(null)} />
        </>
      ) : (
        <RecordPickup
          family={family.data}
          onChange={() => setChosen(null)}
          onSaved={onBack}
        />
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  child: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  who: {
    width: '47%',
    alignItems: 'center',
    gap: 4,
    padding: 12,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  whoOn: { borderColor: colors.link, backgroundColor: tones.blue[1] },
  plus: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.page,
  },
  preview: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  previewImage: { width: 96, height: 96, borderRadius: 14 },
});
