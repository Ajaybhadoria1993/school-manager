/**
 * A class's marks on the school's marksheet template (2026-12-20, the owner: "preview button do jisse marks dekh paye, template jo save ki hai us mein"):
 * one child's sheet at a time, for the class teacher and the school.
 */
import React, { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { WebView as RNWebView, type WebViewProps } from 'react-native-webview';
import { ApiEndpoints } from '@/core/network/endpoints';
import { colors } from '@/core/theme/theme';
import { AppText } from '@/shared/ui/AppText';
import { Icon } from '@/shared/ui/Icon';
import { Note } from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { ErrorCard, Skeleton } from '@/shared/ui/states';
import { examsApi } from '../api';
import { marksheetHtml } from '../marksheetPage';

// react-native-webview's class typings resolve to `never` props under React 19 types.
const WebView = RNWebView as unknown as React.ComponentType<WebViewProps>;

export function MarksheetScreen({
  classId,
  sectionId,
  label,
  onBack,
}: {
  classId: string;
  sectionId: string | null;
  label: string;
  onBack: () => void;
}) {
  const query = useQuery({
    queryKey: ['exams', 'marksheets', classId, sectionId],
    queryFn: () => examsApi.marksheets({ classId, sectionId }),
    // Read fresh each time: teachers go on entering marks.
    gcTime: 0,
  });
  const [at, setAt] = useState(0);
  const data = query.data;
  const count = data?.students.length ?? 0;
  const child = data?.students[Math.min(at, count - 1)];
  const arrow = (by: -1 | 1) => {
    const off = by < 0 ? at <= 0 : at >= count - 1;
    return (
      <Pressable
        onPress={() => setAt(i => Math.min(count - 1, Math.max(0, i + by)))}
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
      ) : !child ? (
        <Note text="No children in this class yet." tone="amber" />
      ) : (
        <>
          {data.missing.length > 0 && (
            <Note text={`Not on the template: ${data.missing.join(', ')}`} tone="amber" />
          )}
          <View style={styles.bar}>
            {arrow(-1)}
            <View style={styles.who}>
              <AppText size={14} weight={700} numberOfLines={1}>
                {child.name}
              </AppText>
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
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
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
