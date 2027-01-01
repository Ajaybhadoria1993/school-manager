/**
 * RTE, BPL, HOSTELER and TUITION beside a student's name, on every screen that shows one (2027-01-01, as on the website): their fees differ, so whoever looks
 * knows. One short list of ids for the whole school is read once and shared by every name. Nothing for any other student.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { ApiEndpoints } from '@/core/network/endpoints';
import { queryKeys } from '@/core/query/keys';
import { tones, type Tone } from '@/core/theme/theme';
import { read } from '@/features/pages/http';
import { AppText } from '@/shared/ui/AppText';

/** The server's word for each mark, and the tag it is. */
const MARKS: { id: string; text: string; label: string; tone: Tone }[] = [
  { id: 'rte', text: 'RTE', label: 'RTE seat', tone: 'amber' },
  { id: 'bpl', text: 'BPL', label: 'BPL family', tone: 'violet' },
  { id: 'hosteler', text: 'HOSTELER', label: 'Hosteler', tone: 'green' },
  { id: 'tuition', text: 'TUITION', label: 'Tuition only, not admitted', tone: 'red' },
];

function Tag({ text, label, tone }: { text: string; label: string; tone: Tone }) {
  const [ink, soft] = tones[tone];
  return (
    <View accessible accessibilityLabel={label} style={[styles.tag, { backgroundColor: soft }]}>
      <AppText size={10.5} weight={800} color={ink}>
        {text}
      </AppText>
    </View>
  );
}

export function StudentTags({ id }: { id: string }) {
  const { data } = useQuery({
    queryKey: queryKeys.studentTags,
    queryFn: () => read<Record<string, string[]>>(ApiEndpoints.studentTags),
  });
  const mine = MARKS.filter(m => data?.[m.id]?.includes(id));
  if (mine.length === 0) {
    return null;
  }
  return (
    <View style={styles.tags}>
      {mine.map(m => (
        <Tag key={m.id} text={m.text} label={m.label} tone={m.tone} />
      ))}
    </View>
  );
}

/** A student's name (its own text, cut short when long) with the tags right after it. */
export function TaggedName({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <View style={styles.line}>
      <View style={styles.name}>{children}</View>
      <StudentTags id={id} />
    </View>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1 },
  tags: { flexDirection: 'row', gap: 4 },
  tag: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
});
