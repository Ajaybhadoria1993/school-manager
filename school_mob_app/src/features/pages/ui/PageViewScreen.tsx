/** One screen for every page that shows the school's data: tabs, day, search, figures, rows. */
import React, { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { apiErrorMessage, authedApi } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import { colors, tones } from '@/core/theme/theme';
import { useSession } from '@/core/session/sessionStore';
import { todayInIndia } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { useRootNavigation } from '@/navigation/routes';
import { Avatar } from '@/features/students/ui/Avatar';
import { AppButton } from '@/shared/ui/AppButton';
import { AppText } from '@/shared/ui/AppText';
import { DayStepper } from '@/shared/ui/DayStepper';
import { ClassChips, SearchBox, Segments } from '@/shared/ui/filters';
import {
  Card,
  ListRow,
  Note,
  Pill,
  SectionTitle,
  Stats,
} from '@/shared/ui/kit';
import { PageScreen } from '@/shared/ui/Screen';
import { EmptyCard, ErrorCard, Skeleton } from '@/shared/ui/states';
import { showToast } from '@/shared/ui/toast';
import { PAGES } from '../registry';
import type { PRow, PView } from '../types';

const matches = (row: PRow, words: string) =>
  !words ||
  `${row.title} ${row.sub ?? ''} ${row.tag ?? ''}`
    .toLowerCase()
    .includes(words);

/** A row that opens another screen (a marks sheet, a letter, a day's class work): the only kind that needs the navigator. */
function MarksRow({ row }: { row: PRow }) {
  const navigation = useRootNavigation();
  return (
    <View style={styles.rowBox}>
      <ListRow
        title={row.title}
        sub={row.sub}
        right={
          row.tag ? (
            <Pill text={row.tag} tone={row.tone ?? 'blue'} />
          ) : undefined
        }
        onPress={() =>
          row.marks
            ? navigation.navigate('ExamMarks', row.marks)
            : row.timetable
            ? navigation.navigate('ClassTimetable', row.timetable)
            : row.exam
            ? navigation.navigate('ExamTimetable', row.exam)
            : row.diary
            ? navigation.navigate('DiaryRead', row.diary)
            : row.letter && navigation.navigate('Letter', row.letter)
        }
      />
    </View>
  );
}

/** Approve or Decline a leave the signed-in person may answer; the server checks it again. */
function DecideButtons({ id, who }: { id: string; who: string }) {
  const client = useQueryClient();
  const decide = useMutation({
    mutationFn: (status: 'approved' | 'declined') =>
      authedApi.post(ApiEndpoints.decideLeave(id), { status }),
    onSuccess: (_r, status) => {
      showToast(status === 'approved' ? 'Leave approved.' : 'Leave declined.');
      void client.invalidateQueries({ queryKey: ['page'] });
      void client.invalidateQueries({ queryKey: ['attendance'] });
      void client.invalidateQueries({ queryKey: ['myclass'] });
    },
    onError: e => {
      showToast(apiErrorMessage(e), true);
      void client.invalidateQueries({ queryKey: ['page'] });
    },
  });
  const ask = (status: 'approved' | 'declined') =>
    Alert.alert(
      status === 'approved' ? 'Approve this leave?' : 'Decline this leave?',
      `${who} will be told your answer.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: status === 'approved' ? 'Approve' : 'Decline',
          onPress: () => decide.mutate(status),
        },
      ],
    );
  return (
    <View style={styles.decide}>
      <View style={styles.half}>
        <AppButton
          title="Approve"
          icon="check"
          loading={decide.isPending}
          onPress={() => ask('approved')}
        />
      </View>
      <View style={styles.half}>
        <AppButton
          title="Decline"
          ghost
          disabled={decide.isPending}
          onPress={() => ask('declined')}
        />
      </View>
    </View>
  );
}

function Row({ row }: { row: PRow }) {
  const [open, setOpen] = useState(false);
  const navigation = useRootNavigation();
  const user = useSession(s => s.user);
  const lazy = useQuery({
    queryKey: ['page', 'lazy', row.lazy?.key],
    queryFn: () => row.lazy?.load() ?? Promise.resolve([]),
    enabled: open && !!row.lazy,
  });
  if (row.marks || row.letter || row.diary || row.timetable || row.exam) {
    return <MarksRow row={row} />;
  }
  const details = [...(row.details ?? []), ...(lazy.data ?? [])];
  const docs =
    row.documents && user && canOnSchool(user, ...row.documents.needs)
      ? row.documents
      : null;
  return (
    <View style={styles.rowBox}>
      <ListRow
        lead={row.lead ? <Avatar text={row.lead} /> : undefined}
        title={row.title}
        sub={row.sub}
        right={
          row.tag ? (
            <Pill text={row.tag} tone={row.tone ?? 'blue'} />
          ) : undefined
        }
        onPress={
          details.length || docs || row.lazy ? () => setOpen(!open) : undefined
        }
      />
      {row.decide && <DecideButtons id={row.decide.id} who={row.title} />}
      {open && (
        <Card style={styles.details}>
          {details.map(([label, value], i) => (
            <View key={`${i}:${label}`} style={styles.detail}>
              <AppText size={12} color={colors.muted} style={styles.label}>
                {label}
              </AppText>
              <AppText size={13} weight={600} style={styles.value} selectable>
                {value}
              </AppText>
            </View>
          ))}
          {lazy.isPending && row.lazy && open && (
            <AppText size={12} color={colors.muted}>
              Reading the time table…
            </AppText>
          )}
          {lazy.isError && (
            <AppText size={12} color={colors.danger}>
              {apiErrorMessage(lazy.error)}
            </AppText>
          )}
          {docs && (
            <AppButton
              title="Documents"
              icon="folder"
              ghost
              onPress={() => navigation.navigate('PersonDocuments', docs)}
            />
          )}
        </Card>
      )}
    </View>
  );
}

function Body({ view, words }: { view: PView; words: string }) {
  return (
    <>
      {view.note ? <Note text={view.note} tone="sky" icon="file" /> : null}
      {view.stats ? <Stats items={view.stats} /> : null}
      {view.sections.map((section, i) => {
        const rows = section.rows.filter(r => matches(r, words));
        return (
          <React.Fragment key={section.title ?? i}>
            {section.title ? <SectionTitle title={section.title} /> : null}
            {rows.length === 0
              ? section.empty !== '' && (
                  <EmptyCard
                    icon="file"
                    text={
                      words
                        ? 'Nothing matches.'
                        : section.empty ?? 'Nothing here yet.'
                    }
                  />
                )
              : rows.map(row => <Row key={row.id} row={row} />)}
          </React.Fragment>
        );
      })}
    </>
  );
}

export function PageViewScreen({
  title,
  onBack,
}: {
  title: string;
  onBack?: () => void;
}) {
  const def = PAGES[title];
  const today = todayInIndia();
  const [tab, setTab] = useState(def?.tabs?.[0].key ?? '');
  const [date, setDate] = useState(today);
  const [find, setFind] = useState('');
  const [picked, setPicked] = useState<string | null>(null);

  const choices = useQuery({
    queryKey: ['page', title, 'choices'],
    queryFn: () => def.choices!(),
    enabled: !!def?.choices,
  });
  const choice = picked ?? choices.data?.[0]?.id ?? null;
  const ready = !def?.choices || choices.isSuccess;

  const query = useInfiniteQuery({
    queryKey: ['page', title, tab, date, choice],
    queryFn: ({ pageParam }) =>
      def.load({ tab, date, choice, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) =>
      last.hasMore ? pages.length + 1 : undefined,
    enabled: !!def && ready,
  });

  if (!def) {
    return (
      <PageScreen title={title} onBack={onBack}>
        <EmptyCard icon="clock" text="This page is not in the app." />
      </PageScreen>
    );
  }

  const pages = query.data?.pages ?? [];
  const first = pages[0];
  const view: PView | undefined = first && {
    ...first,
    sections: first.sections.map((s, i) =>
      i === 0
        ? { ...s, rows: pages.flatMap(p => p.sections[0]?.rows ?? []) }
        : s,
    ),
  };
  const failed = choices.isError ? choices : query;
  const loading = !view && !failed.isError;
  // Something above the first list that keeps its title clear of the header.
  const hasTop =
    (def.tabs?.length ?? 0) > 1 ||
    !!def.day ||
    !!def.search ||
    (def.choices && (choices.data?.length ?? 0) > 0) ||
    !!view?.note ||
    !!view?.stats;

  return (
    <PageScreen
      title={def.title}
      sub={def.sub}
      onBack={onBack}
      refreshing={query.isRefetching && !query.isFetchingNextPage}
      onRefresh={() => {
        void choices.refetch();
        void query.refetch();
      }}
      onEndReached={() => {
        if (query.hasNextPage && !query.isFetchingNextPage) {
          void query.fetchNextPage({ cancelRefetch: false });
        }
      }}
    >
      {!hasTop && <View style={styles.top} />}
      {def.tabs && def.tabs.length > 1 && (
        <Segments items={def.tabs} value={tab} onChange={setTab} />
      )}
      {def.choices && (choices.data?.length ?? 0) > 0 && (
        <ClassChips
          classes={choices.data ?? []}
          value={choice}
          onChange={id => setPicked(id)}
          allLabel={null}
        />
      )}
      {def.day && (
        <DayStepper
          date={date}
          today={today}
          future={def.day.future}
          onChange={setDate}
        />
      )}
      {def.search && (
        <SearchBox value={find} onChange={setFind} placeholder={def.search} />
      )}
      {loading ? (
        <>
          <Skeleton />
          <Skeleton />
          <Skeleton />
        </>
      ) : failed.isError && !view ? (
        <ErrorCard
          error={failed.error}
          onRetry={() => {
            void choices.refetch();
            void query.refetch();
          }}
        />
      ) : view ? (
        <Body view={view} words={find.trim().toLowerCase()} />
      ) : null}
      {query.isFetchingNextPage && <Skeleton />}
    </PageScreen>
  );
}

const styles = StyleSheet.create({
  top: { height: 34 },
  rowBox: { gap: 6 },
  decide: { flexDirection: 'row', gap: 8 },
  half: { flex: 1 },
  details: {
    gap: 8,
    marginHorizontal: 6,
    backgroundColor: tones.blue[1],
    padding: 14,
  },
  detail: { flexDirection: 'row', gap: 10 },
  label: { width: 110 },
  value: { flex: 1 },
});
