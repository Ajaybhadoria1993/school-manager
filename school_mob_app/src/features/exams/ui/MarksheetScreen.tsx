/**
 * A class's marks on the school's marksheet (2026-12-20, the owner: "preview button do jisse marks dekh paye, template jo save ki hai us mein"):
 * one child's sheet at a time, for the class teacher and the school.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import { ApiEndpoints } from '@/core/network/endpoints';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { SearchBox } from '@/shared/ui/filters';
import { Icon } from '@/shared/ui/Icon';
import { Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { examsApi } from '../api';
import { marksheetHtml } from '../marksheetPage';
import { isFound } from '../subjectResult';
import { TaggedName } from '@/features/students/ui/StudentTags';

// react-native-webview's class typings resolve to `never` props under React 19 types.
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps>;

export function MarksheetScreen({
  classId,
  sectionId,
  label,
  studentId,
  onBack,
}: {
  classId: string;
  sectionId: string | null;
  label: string;
  /** Opens on this child; the first of the class when left out. */
  studentId?: string;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: ['exams', 'marksheets', classId, sectionId],
    queryFn: () => examsApi.marksheets({ classId, sectionId }),
    // Read fresh each time: teachers go on entering marks.
    gcTime: 0,
  });
  const [moved, setAt] = useState<number | null>(null);
  const [typed, setTyped] = useState('');
  const data = query.data;
  // The arrows go through the children the search found; the first of them opens.
  const found = (data?.students ?? []).filter(s => isFound(s, typed));
  const at =
    moved ?? Math.max(0, found.findIndex(s => s.id === studentId));
  const count = found.length;
  const child = found[Math.min(at, count - 1)];
  const search = (text: string) => {
    setTyped(text);
    setAt(0);
  };
  const arrow = (by: -1 | 1) => {
    const off = by < 0 ? at <= 0 : at >= count - 1;
    return (
      <Pressable
        onPress={() => setAt(Math.min(count - 1, Math.max(0, at + by)))}
        disabled={off}
        accessibilityRole="button"
        accessibilityLabel={by < 0 ? 'Previous student' : 'Next student'}
        style={[styles.arrow, by > 0 && styles.right, off && styles.off]}
      >
        <Icon name="back" size={16} color={colors.navy} stroke={2.2} />
      </Pressable>
    );
  };

  return (
    <PageScreen title="Marksheet" sub={label} onBack={onBack}>
      {query.isPending ? (
        <Skeleton />
      ) : !data ? (
        <ErrorCard error={query.error} onRetry={() => void query.refetch()} />
      ) : data.students.length === 0 ? (
        <Note text="No children in this class yet." tone="amber" />
      ) : (
        <>
          <SearchBox value={typed} onChange={search} placeholder="Search student" />
          {!!data.unplaced?.length && (
            <Note text={`Not on the marksheet: ${data.unplaced.join(', ')}`} tone="amber" />
          )}
          {!child ? (
            <EmptyCard icon="users" text="No student here." />
          ) : (
            <>
              <View style={styles.bar}>
                {arrow(-1)}
                <View style={styles.who}>
                  <TaggedName id={child.id}>
                    <AppText size={14} weight={700} numberOfLines={1}>
                      {child.name}
                    </AppText>
                  </TaggedName>
                  <AppText size={11.5} color={colors.muted}>
                    {`${Math.min(at, count - 1) + 1} of ${count}`}
                  </AppText>
                </View>
                {arrow(1)}
              </View>
              <View style={styles.paper}>
                <WebView
                  key={child.id}
                  originWhitelist={['*']}
                  source={{ html: marksheetHtml(data, child, ApiEndpoints.baseUrl) }}
                  // A page to look at: no script of its own, and nothing leads anywhere.
                  javaScriptEnabled={false}
                  setBuiltInZoomControls
                  setDisplayZoomControls={false}
                  scalesPageToFit
                  nestedScrollEnabled
                />
              </View>
            </>
          )}
        </>
      )}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  // A card of its own: it lies over the dark header.
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
    borderRadius: 16,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  who: { flex: 1, alignItems: 'center' },
  arrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.border,
  },
  right: { transform: [{ rotate: '180deg' }] },
  off: { opacity: 0.35 },
  // An A4 sheet, as wide as the screen.
  paper: { width: '100%', aspectRatio: 810 / 1140, borderRadius: 12, overflow: 'hidden' },
});
