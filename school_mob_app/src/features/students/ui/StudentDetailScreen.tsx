/** One student's record, to read. Changes are made on the website; here the school bus can be given, changed or taken off, and the child's and the parents' photos changed. */
import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage } from '@/core/network/apiClient';
import { queryKeys } from '@/core/query/keys';
import { useSession } from '@/core/session/sessionStore';
import { colors, tones } from '@/core/theme/theme';
import { canOnSchool } from '@/core/utils/permissions';
import { initialsOf, longDay } from '@/core/utils/dates';
import { StudentFeesCard } from '@/features/accounts/ui/FeeAccountParts';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import {
  Card,
  IconTile,
  ListRow,
  Note,
  Pill,
  Progress,
  SectionTitle,
} from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { studentsApi } from '../api';
import { classLabel, profilePercent, type StudentDetail } from '../model';
import { missingLabel } from '../fillIn/model';
import { Avatar } from './Avatar';
import { FacePhoto } from '@/shared/ui/FacePhoto';
import { SchoolBusFields } from './SchoolBusFields';
import { askPhotoSource, photoApi, pickPhoto } from '../photoChange';
import { TaggedName } from '@/features/students/ui/StudentTags';

type Fact = [string, string | null | undefined];

/** A card of "label: value" lines; empty values and empty cards are left out. */
function Facts({ title, facts }: { title: string; facts: Fact[] }) {
  const filled = facts.filter((f): f is [string, string] => !!f[1]);
  if (filled.length === 0) {
    return null;
  }
  return (
    <>
      <SectionTitle title={title} />
      <Card style={styles.facts}>
        {filled.map(([label, value]) => (
          <View key={label} style={styles.fact}>
            <AppText size={12} color={colors.muted} style={styles.factLabel}>
              {label}
            </AppText>
            <AppText size={13} weight={600} style={styles.factValue} selectable>
              {value}
            </AppText>
          </View>
        ))}
      </Card>
    </>
  );
}

/** What the student still lacks (a bulk upload never stops for it): the details to fill in, and the button that asks for them. */
function MissingCard({
  missing,
  parents,
  onFillIn,
}: {
  missing: string[];
  /** The relations of the parents the student has: tells which one a school that needs both is still lacking. */
  parents: string[];
  onFillIn?: () => void;
}) {
  return (
    <Card style={styles.facts}>
      <View style={styles.missingHead}>
        <Icon name="bell" size={18} color={tones.amber[0]} />
        <AppText
          size={14}
          weight={700}
          color={tones.amber[0]}
          style={styles.missingTitle}
        >
          {`${missing.length} ${
            missing.length === 1 ? 'detail' : 'details'
          } to fill in`}
        </AppText>
      </View>
      <View style={styles.chips}>
        {missing.map(m => (
          <Pill key={m} text={missingLabel(m, parents)} tone="amber" />
        ))}
      </View>
      {onFillIn && <AppButton title="Fill in" onPress={onFillIn} />}
    </Card>
  );
}

function call(mobile: string) {
  Linking.openURL(`tel:${mobile}`).catch(() =>
    showToast('This phone cannot make the call.', true),
  );
}

/** A camera button: a picture from the camera or the gallery is saved at once; Remove takes it away (whoever has students.edit). */
function PhotoButton({
  studentId,
  guardianId,
  whose,
  has,
  onDone,
}: {
  studentId: string;
  guardianId: string | null;
  whose: string;
  has: boolean;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const say = (text: string) => showToast(text, true);
  const answer = async (choice: 'camera' | 'gallery' | 'remove') => {
    try {
      if (choice === 'remove') {
        setBusy(true);
        await photoApi.remove(studentId, guardianId);
        showToast('Photo removed');
      } else {
        const photo = await pickPhoto(choice, say);
        if (!photo) {
          return;
        }
        setBusy(true);
        await photoApi.save(studentId, guardianId, photo);
        showToast('Photo saved');
      }
      onDone();
    } catch (e) {
      say(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Pressable
      disabled={busy}
      onPress={() => askPhotoSource(whose, has, c => void answer(c))}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Change the photo of ${whose}`}
      style={[styles.call, styles.camera, busy && styles.busy]}
    >
      <Icon name="camera" size={18} color={tones.blue[0]} />
    </Pressable>
  );
}

function CallButton({ name, mobile }: { name: string; mobile: string }) {
  return (
    <Pressable
      onPress={() => call(mobile)}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={`Call ${name}`}
      style={styles.call}
    >
      <Icon name="phone" size={18} color={tones.green[0]} />
    </Pressable>
  );
}

function Record({
  student,
  parentPhotos,
  mayChangePhotos,
  onPhotos,
}: {
  student: StudentDetail;
  /** The parents' photos by their id: a parent with one shows it, and it opens large. */
  parentPhotos: Record<string, string>;
  /** A camera button beside each parent (students.edit). */
  mayChangePhotos: boolean;
  onPhotos: () => void;
}) {
  const { address, previousSchool } = student;
  const where = [
    address.line1,
    address.line2,
    address.city,
    address.state,
    address.pincode,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <>
      {student.guardians.length > 0 && <SectionTitle title="Parents" />}
      {student.guardians.map(g => (
        <ListRow
          key={g.id}
          lead={
            <FacePhoto
              photo={parentPhotos[g.id]}
              name={g.name}
              fallback={<IconTile icon="user" tone="violet" />}
            />
          }
          title={`${g.name} (${g.relation})`}
          sub={[g.mobile, g.alternateMobile].filter(Boolean).join(' · ')}
          right={
            g.mobile || mayChangePhotos ? (
              <View style={styles.rowButtons}>
                {mayChangePhotos && (
                  <PhotoButton
                    studentId={student.id}
                    guardianId={g.id}
                    whose={g.name}
                    has={!!parentPhotos[g.id]}
                    onDone={onPhotos}
                  />
                )}
                {g.mobile && <CallButton name={g.name} mobile={g.mobile} />}
              </View>
            ) : undefined
          }
        />
      ))}
      <Facts
        title="Details"
        facts={[
          ['Admission no.', student.admissionNumber],
          ['Admission date', longDay(student.admissionDate)],
          [
            'Date of birth',
            student.dateOfBirth ? longDay(student.dateOfBirth) : null,
          ],
          ['Gender', student.gender],
          ['Blood group', student.bloodGroup],
          ['Category', student.category],
          ['Religion', student.religion],
          ['Nationality', student.nationality],
        ]}
      />
      <Facts title="Address" facts={[['Home', where]]} />
      <Facts
        title="Records"
        facts={[
          ['Aadhaar', student.aadhaarNumber],
          ['Samagra ID', student.samagraId],
          ['APAAR ID', student.apaarId],
          ['PEN', student.pen],
          ['SR number', student.srNumber],
          ['Form number', student.formNumber],
          ['Emergency mobile', student.emergencyMobile],
          ['Disability', student.disability],
          ['Medical notes', student.medicalNotes],
          ['Fee concession', student.feeConcession],
          ['Transport route', student.transportRoute],
          ['Transport stop', student.transportStop],
          ['RTE seat', student.rteSeat ? 'Yes' : null],
          ['BPL', student.bpl ? 'Yes' : null],
          ['Hosteler', student.hosteler ? 'Yes' : null],
          ['Tuition only (not admitted)', student.tuitionOnly ? 'Yes' : null],
        ]}
      />
      <Facts
        title="Previous school"
        facts={[
          ['School', previousSchool?.name],
          ['Last class', previousSchool?.lastClass],
          ['TC number', previousSchool?.tcNumber],
        ]}
      />
      <Facts
        title="Class history"
        facts={student.enrolments.map(e => [
          e.academicYear?.name ?? 'Year',
          [
            classLabel(e.className, e.sectionName, e.sectionCount),
            e.rollNumber ? `Roll ${e.rollNumber}` : null,
          ]
            .filter(Boolean)
            .join(' · '),
        ])}
      />
      <Facts
        title="Brothers and sisters"
        facts={student.siblings.map(s => [
          s.name,
          [
            s.familyRelation,
            classLabel(s.className, s.sectionName, s.sectionCount),
          ]
            .filter(Boolean)
            .join(' · '),
        ])}
      />
    </>
  );
}

/**
 * The school bus on a student's page (2026-12-15, owner: a student already in the school can be given a bus, changed, or taken off it).
 * Whoever may add or change students picks the route and saves; others only read it (the Records card above shows the route).
 */
function BusCard({ student }: { student: StudentDetail }) {
  const client = useQueryClient();
  const now = { on: !!student.bus, routeId: student.bus?.routeId ?? '' };
  const [bus, setBus] = useState(now);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Nothing to save until the answer differs from what the child has.
  const changed = bus.on !== now.on || (bus.on && bus.routeId !== now.routeId);

  async function save() {
    if (bus.on && !bus.routeId) {
      setError('Choose the route');
      return;
    }
    setSaving(true);
    try {
      await studentsApi.setBus(student.id, bus.on ? bus.routeId : null);
      showToast(bus.on ? 'School bus saved' : 'School bus taken off');
      void client.invalidateQueries({
        queryKey: queryKeys.student(student.id),
      });
      void client.invalidateQueries({ queryKey: ['students'] });
    } catch (e) {
      showToast(apiErrorMessage(e), true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <SectionTitle title="School bus" />
      <Card style={styles.facts}>
        <SchoolBusFields
          on={bus.on}
          routeId={bus.routeId}
          error={error}
          onChange={next => {
            setBus(next);
            setError(null);
          }}
        />
        {changed && (
          <AppButton title="Save bus" loading={saving} onPress={save} />
        )}
      </Card>
    </>
  );
}

export function StudentDetailScreen({
  id,
  onBack,
  onDocuments,
  onAttendance,
  onFees,
  onFillIn,
}: {
  id: string;
  onBack: () => void;
  /** Opens the student's papers: see which have come and add one (whoever may add or change students). */
  onDocuments?: (name: string) => void;
  /** Opens the child's attendance for the session (whoever may see attendance). */
  onAttendance?: (name: string) => void;
  /** Opens the student's fees (whoever may see the fees; never a teacher). */
  onFees?: (name: string) => void;
  /** Opens the page that asks for what the student lacks (whoever may add or change students). */
  onFillIn?: () => void;
}) {
  const user = useSession(s => s.user);
  const student = useQuery({
    queryKey: queryKeys.student(id),
    queryFn: () => studentsApi.detail(id),
  });
  const profile = useQuery({
    queryKey: queryKeys.studentProfile(id),
    queryFn: () => studentsApi.profile(id),
  });
  // The child's photo and the parents' (2026-12-27): tapped, each opens large.
  const photos = useQuery({
    queryKey: queryKeys.studentPhotos(id),
    queryFn: () => studentsApi.photos(id),
  });
  const data = student.data;
  const reload = () => {
    void student.refetch();
    void profile.refetch();
    void photos.refetch();
  };
  const percent = profile.data ? profilePercent(profile.data) : null;
  // The child's and the parents' photos (the website's, 2026-12-27): whoever may change students.
  const mayChangePhotos =
    !!user &&
    canOnSchool(user, 'students.edit') &&
    student.data?.status === 'active';

  return (
    <PageScreen
      title="Student"
      onBack={onBack}
      refreshing={student.isRefetching}
      onRefresh={reload}
    >
      {student.isPending ? (
        <>
          <Skeleton height={140} />
          <Skeleton />
        </>
      ) : !data ? (
        <ErrorCard error={student.error} onRetry={reload} />
      ) : (
        <>
          <Card style={styles.head}>
            <View style={styles.who}>
              <FacePhoto
                photo={photos.data?.photo}
                name={data.name}
                size={62}
                fallback={<Avatar text={initialsOf(data.name)} size={62} />}
              />
              {mayChangePhotos && (
                <PhotoButton
                  studentId={data.id}
                  guardianId={null}
                  whose={data.name}
                  has={!!photos.data?.photo}
                  onDone={() => void photos.refetch()}
                />
              )}
              <View style={styles.whoText}>
                <TaggedName id={data.id}>
                  <AppText size={17} weight={800}>
                    {data.name}
                  </AppText>
                </TaggedName>
                <AppText size={12.5} color={colors.muted}>
                  {[
                    classLabel(
                      data.place?.className ?? null,
                      data.place?.sectionName ?? null,
                      data.place?.sectionCount ?? 0,
                    ),
                    data.place?.rollNumber
                      ? `Roll ${data.place.rollNumber}`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </AppText>
              </View>
              <Pill
                text={data.status === 'active' ? 'Active' : 'Inactive'}
                tone={data.status === 'active' ? 'green' : 'grey'}
              />
            </View>
            {percent !== null && (
              <Progress
                label="Profile complete"
                value={`${percent}%`}
                percent={percent}
              />
            )}
          </Card>
          {data.inactive && (
            <Note
              tone="red"
              text={[
                `Inactive since ${longDay(data.inactive.at.slice(0, 10))}`,
                data.inactive.reason,
              ]
                .filter(Boolean)
                .join(': ')}
            />
          )}
          {onAttendance && user && canOnSchool(user, 'attendance.view') && (
            <AppButton
              title="Attendance"
              icon="cal"
              ghost
              onPress={() => onAttendance(data.name)}
            />
          )}
          {onDocuments &&
            user &&
            canOnSchool(user, 'students.add', 'students.edit') && (
              <AppButton
                title="Documents"
                icon="folder"
                ghost
                onPress={() => onDocuments(data.name)}
              />
            )}
          {data.status === 'active' && (data.missing?.length ?? 0) > 0 && (
            <MissingCard
              missing={data.missing ?? []}
              parents={data.guardians.map(g => g.relation)}
              onFillIn={
                onFillIn &&
                user &&
                canOnSchool(user, 'students.add', 'students.edit')
                  ? onFillIn
                  : undefined
              }
            />
          )}
          <Record
            student={data}
            parentPhotos={photos.data?.parents ?? {}}
            mayChangePhotos={mayChangePhotos}
            onPhotos={() => void photos.refetch()}
          />
          {data.status === 'active' &&
            user &&
            canOnSchool(user, 'students.add', 'students.edit') && (
              <BusCard key={data.bus?.routeId ?? 'none'} student={data} />
            )}
          {/* At the end, under the details (2026-12-07, owner): this year's fees and Open fees, for whoever may see the fees. */}
          {onFees && (
            <StudentFeesCard
              studentId={data.id}
              onOpen={() => onFees(data.name)}
            />
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  head: { gap: 14 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  whoText: { flex: 1, gap: 3 },
  facts: { gap: 10 },
  missingHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  missingTitle: { flex: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fact: { flexDirection: 'row', gap: 12 },
  factLabel: { width: 112 },
  factValue: { flex: 1 },
  rowButtons: { flexDirection: 'row', gap: 8 },
  camera: { backgroundColor: tones.blue[1] },
  busy: { opacity: 0.5 },
  call: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.green[1],
  },
});
