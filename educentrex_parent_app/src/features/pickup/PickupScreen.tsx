/**
 * Pickup (2026-12-27, the owner: "parent app pe ek tab rahe, jisse parent ko pata chale bachcha pick ho gaya, naam details aur photo ke saath"):
 * every day the child was handed over at the school gate, newest first: who took them and how they are related, the time, who of the school
 * handed them over, and the photo the school took of that person (with their permission), which opens full size.
 */
import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, View } from 'react-native';
import { ApiEndpoints } from '@/core/network/endpoints';
import { tokenStorage } from '@/core/session/tokenStorage';
import { colors } from '@/core/theme/theme';
import { chatTime, longDay, todayInIndia, weekdayDay } from '@/core/utils/dates';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Card, IconTile, Pill } from '@/shared/ui/kit';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { ChildPage } from '../child/ChildPage';
import type { ChildSummary } from '../child/types';
import { useChildPickups, type ChildPickup } from './api';

/** The photo of the person who came, behind the sign-in: the token goes with the request for it. */
function Photo({ uri, label }: { uri: string; label: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    void tokenStorage.readAccessToken().then(t => live && setToken(t));
    return () => {
      live = false;
    };
  }, []);
  if (!token) {
    return <View style={styles.thumb} />;
  }
  const source = { uri, headers: { Authorization: `Bearer ${token}` } };
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="imagebutton"
        accessibilityLabel={label}
      >
        <Image source={source} style={styles.thumb} />
      </Pressable>
      {open && (
        <Modal visible transparent onRequestClose={() => setOpen(false)}>
          <Pressable
            style={styles.full}
            onPress={() => setOpen(false)}
            accessibilityLabel="Close photo"
          >
            <Image source={source} style={styles.big} resizeMode="contain" />
          </Pressable>
        </Modal>
      )}
    </>
  );
}

/** "Today", else "Fri, 26 Dec 2026". */
const dayOf = (day: string) =>
  day === todayInIndia() ? 'Today' : `${weekdayDay(day)} ${day.slice(0, 4)}`;

function PickupCard({
  child,
  row,
}: {
  child: ChildSummary;
  row: ChildPickup;
}) {
  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <IconTile icon="usercheck" tone="green" />
        <View style={styles.flex}>
          <AppText size={15} weight={800}>
            {dayOf(row.pickupDate)}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            {`Picked up at ${chatTime(row.releasedAt)}`}
          </AppText>
        </View>
        <Pill text="Picked up" tone="green" />
      </View>
      <View style={styles.who}>
        {row.hasPhoto ? (
          <Photo
            uri={`${ApiEndpoints.baseUrl}${ApiEndpoints.pickupPhoto(
              child.id,
              row.id,
            )}`}
            label={`Photo of ${row.pickedUpByName}`}
          />
        ) : (
          <View style={[styles.thumb, styles.noPhoto]}>
            <Icon name="user" size={26} color={colors.muted} />
          </View>
        )}
        <View style={styles.flex}>
          <AppText size={12} color={colors.muted}>
            Picked up by
          </AppText>
          <AppText size={15} weight={700}>
            {row.pickedUpByName}
          </AppText>
          <AppText size={12.5} color={colors.muted}>
            {row.byParent ? `${row.relation} (parent)` : row.relation}
          </AppText>
        </View>
      </View>
      {row.note ? (
        <AppText size={12.5} color={colors.muted}>
          {row.note}
        </AppText>
      ) : null}
      <AppText size={11.5} color={colors.muted}>
        {`Handed over by ${row.releasedByName} · ${longDay(row.pickupDate)}`}
      </AppText>
    </Card>
  );
}

function Body({ child }: { child: ChildSummary }) {
  const query = useChildPickups(child.id);
  if (query.isPending) {
    return (
      <>
        <Skeleton height={140} />
        <Skeleton height={140} />
      </>
    );
  }
  if (query.isError) {
    return (
      <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
    );
  }
  const rows = query.data.pages.flatMap(p => p.items);
  if (rows.length === 0) {
    return (
      <EmptyCard
        icon="usercheck"
        text="No pickup recorded yet. When the school hands your child over at the gate, it shows here."
      />
    );
  }
  return (
    <>
      {rows.map(row => (
        <PickupCard key={row.id} child={child} row={row} />
      ))}
      {query.hasNextPage ? (
        <AppButton
          title="Show older"
          icon="history"
          ghost
          loading={query.isFetchingNextPage}
          onPress={() => void query.fetchNextPage()}
        />
      ) : null}
    </>
  );
}

export function PickupScreen() {
  return (
    <ChildPage title="Pickup">{child => <Body child={child} />}</ChildPage>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  flex: { flex: 1 },
  thumb: { width: 64, height: 64, borderRadius: 32 },
  noPhoto: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  full: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  big: { width: '100%', height: '80%' },
});
