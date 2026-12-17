/** The child's record as the school has it, the class teacher, and signing out. */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/core/session/sessionStore';
import { may } from '@/core/session/types';
import { colors } from '@/core/theme/theme';
import { longDay } from '@/core/utils/dates';
import { useRootNavigation } from '@/navigation/routes';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Card, IconTile, ListRow, SectionTitle } from '@/shared/ui/kit';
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
                  lead={<IconTile icon="user" />}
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
  line: { flexDirection: 'row', justifyContent: 'space-between', gap: 14 },
  value: { flexShrink: 1, textAlign: 'right' },
});
