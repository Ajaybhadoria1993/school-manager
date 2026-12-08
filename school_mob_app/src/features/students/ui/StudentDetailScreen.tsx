/** One student's record, to read. Changes are made on the website. */
import React from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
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
import {
  classLabel,
  profilePercent,
  type ClassItem,
  type StudentDetail,
} from '../model';
import { Avatar } from './Avatar';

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

function call(mobile: string) {
  Linking.openURL(`tel:${mobile}`).catch(() =>
    showToast('This phone cannot make the call.', true),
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
  classes,
}: {
  student: StudentDetail;
  classes: ClassItem[];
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
          lead={<IconTile icon="user" tone="violet" />}
          title={`${g.name} (${g.relation})`}
          sub={[g.mobile, g.alternateMobile].filter(Boolean).join(' · ')}
          right={
            g.mobile ? (
              <CallButton name={g.name} mobile={g.mobile} />
            ) : undefined
          }
        />
      ))}
      <Facts
        title="Details"
        facts={[
          ['Admission no.', student.admissionNumber],
          ['Admission date', longDay(student.admissionDate)],
          ['Date of birth', longDay(student.dateOfBirth)],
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
          ['Emergency mobile', student.emergencyMobile],
          ['Disability', student.disability],
          ['Medical notes', student.medicalNotes],
          ['Fee concession', student.feeConcession],
          ['Transport route', student.transportRoute],
          ['Transport stop', student.transportStop],
          ['RTE seat', student.rteSeat ? 'Yes' : null],
          ['BPL', student.bpl ? 'Yes' : null],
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
            classLabel(e.className, e.sectionName, e.classId, classes),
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
          classLabel(s.className, s.sectionName, null, classes),
        ])}
      />
    </>
  );
}

export function StudentDetailScreen({
  id,
  onBack,
  onDocuments,
  onFees,
}: {
  id: string;
  onBack: () => void;
  /** Opens the student's papers: see which have come and add one (whoever may add or change students). */
  onDocuments?: (name: string) => void;
  /** Opens the student's fees (whoever may see the fees; never a teacher). */
  onFees?: (name: string) => void;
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
  const classes = useQuery({
    queryKey: queryKeys.studentClasses,
    queryFn: studentsApi.classes,
  });
  const data = student.data;
  const reload = () => {
    void student.refetch();
    void profile.refetch();
    void classes.refetch();
  };
  const percent = profile.data ? profilePercent(profile.data) : null;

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
              <Avatar text={initialsOf(data.name)} size={62} />
              <View style={styles.whoText}>
                <AppText size={17} weight={800}>
                  {data.name}
                </AppText>
                <AppText size={12.5} color={colors.muted}>
                  {[
                    classLabel(
                      data.place?.className ?? null,
                      data.place?.sectionName ?? null,
                      data.place?.classId ?? null,
                      classes.data ?? [],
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
          {onDocuments && user && canOnSchool(user, 'students.add', 'students.edit') && (
            <AppButton
              title="Documents"
              icon="folder"
              ghost
              onPress={() => onDocuments(data.name)}
            />
          )}
          <Record student={data} classes={classes.data ?? []} />
          {/* At the end, under the details (2026-12-07, owner): this year's fees and Open fees, for whoever may see the fees. */}
          {onFees && <StudentFeesCard studentId={data.id} onOpen={() => onFees(data.name)} />}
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
  fact: { flexDirection: 'row', gap: 12 },
  factLabel: { width: 112 },
  factValue: { flex: 1 },
  call: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tones.green[1],
  },
});
