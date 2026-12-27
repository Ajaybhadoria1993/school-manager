/** The child's photo and record as the school has them, the class teacher, the papers, and signing out. */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { colors } from '@/core/theme/theme';
import { longDay } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile, ListRow, SectionTitle } from '@/shared/ui/kit';
import { Icon } from '@/shared/ui/Icon';
import { useChildDetail } from '../child/api';
import { ChildPage, Loaded } from '../child/ChildPage';
import type { ChildSummary } from '../child/types';
import { confirmSignOut } from './signOut';

function Body({ child }: { child: ChildSummary }) {
  const user = useSession(s => s.user);
  const tenant = useSession(s => s.tenant);
  const navigation = useRootNavigation();
  const query = useChildDetail(child.id);

  return (
    <>
      <Loaded query={query}>
        {c => {
          const address = c.address
            ? [
                c.address.line1,
                c.address.line2,
                c.address.city,
                c.address.state,
                c.address.pincode,
              ]
                .filter(Boolean)
                .join(', ')
            : '';
          const rows: [string, string | null | undefined][] = [
            ['School', tenant?.name],
            ['Class', c.place?.label],
            ['Roll number', c.place?.rollNumber?.toString()],
            ['Admission number', c.admissionNumber],
            ['Class teacher', c.classTeacher?.name],
            ['Date of birth', c.dateOfBirth ? longDay(c.dateOfBirth) : null],
            ['Blood group', c.bloodGroup],
            ['Admitted on', longDay(c.admissionDate)],
            ['Address', address],
          ];
          return (
            <>
              {/* The child's photo the school saved (2026-12-27): a plain face when there is none. */}
              <View style={styles.face}>
                {c.photo ? (
                  <Image
                    source={{ uri: c.photo }}
                    style={styles.photo}
                    accessibilityLabel={`Photo of ${c.name}`}
                  />
                ) : (
                  <View style={[styles.photo, styles.noPhoto]}>
                    <Icon name="user" size={44} color={colors.muted} />
                  </View>
                )}
                <AppText size={17} weight={800}>
                  {c.name}
                </AppText>
              </View>
              <Card style={styles.card}>
                {rows
                  .filter(([, value]) => !!value)
                  .map(([label, value]) => (
                    <View key={label} style={styles.line}>
                      <AppText size={13} color={colors.muted}>
                        {label}
                      </AppText>
                      <AppText size={13} weight={700} style={styles.value}>
                        {value}
                      </AppText>
                    </View>
                  ))}
              </Card>
              <SectionTitle title="Parents" />
              {c.guardians.map((g, i) => (
                <ListRow
                  key={i}
                  lead={
                    g.photo ? (
                      <Image
                        source={{ uri: g.photo }}
                        style={styles.parentPhoto}
                        accessibilityLabel={`Photo of ${g.name}`}
                      />
                    ) : (
                      <IconTile icon="user" />
                    )
                  }
                  title={g.name}
                  sub={[g.relation, g.mobile].filter(Boolean).join(' · ')}
                />
              ))}
            </>
          );
        }}
      </Loaded>
      {may(user, 'child.documents') && (
        <AppButton
          title="ID card"
          icon="card"
          onPress={() => navigation.navigate('IdCard')}
        />
      )}
      {may(user, 'child.documents') && (
        <AppButton
          title="Documents"
          icon="folder"
          ghost
          onPress={() => navigation.navigate('ChildDocuments')}
        />
      )}
      <AppButton title="Sign out" icon="out" ghost onPress={confirmSignOut} />
    </>
  );
}

export function ProfileScreen() {
  return (
    <ChildPage title="My child">{child => <Body child={child} />}</ChildPage>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  face: { alignItems: 'center', gap: 8, paddingVertical: 4 },
  photo: { width: 104, height: 104, borderRadius: 52 },
  parentPhoto: { width: 42, height: 42, borderRadius: 21 },
  noPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14 },
  value: { flexShrink: 1, textAlign: 'right' },
});
