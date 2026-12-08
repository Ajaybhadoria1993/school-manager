/**
 * Admission inquiries: who asked, who visited, who joined, what was said last. The desk adds them here (Add inquiry, as many as come);
 * the school admin and the principal only read them.
 */
import { initialsOf } from '@/core/utils/dates';
import { dot, fullDay } from '../format';
import { read } from '../http';
import type { PageDef, PRow } from '../types';
import type { Tone } from '@/core/theme/theme';

type Status = 'new' | 'follow_up' | 'visited' | 'admitted' | 'not_interested';

interface Inquiry {
  id: string;
  number: string;
  parentName: string;
  mobile: string;
  childName: string;
  className: string | null;
  session: string | null;
  sourceLabel: string;
  status: Status;
  statusLabel: string;
  nextFollowUp: string | null;
  overdue: boolean;
  followUpCount: number;
  lastTalk: { at: string; note: string } | null;
}

interface InquiryPage {
  items: Inquiry[];
  hasMore: boolean;
  counts: {
    open: number;
    dueToday: number;
    overdue: number;
    byStatus: Record<Status, number>;
  };
}

interface Talk {
  at: string;
  by: string;
  note: string;
  statusLabel: string;
}

const TONE: Record<Status, Tone> = {
  new: 'blue',
  follow_up: 'amber',
  visited: 'green',
  admitted: 'green',
  not_interested: 'grey',
};

const QUERY: Record<string, Record<string, string>> = {
  open: { status: 'open' },
  today: { due: 'today' },
  late: { due: 'overdue' },
  admitted: { status: 'admitted' },
  closed: { status: 'not_interested' },
};

const row = (i: Inquiry): PRow => ({
  id: i.id,
  title: i.childName,
  lead: initialsOf(i.childName),
  sub: dot(i.className, i.parentName, i.mobile),
  tag: i.overdue ? 'Late' : i.statusLabel,
  tone: i.overdue ? 'red' : TONE[i.status],
  details: (
    [
      ['Number', i.number],
      ['Parent', dot(i.parentName, i.mobile)],
      ['Class asked', dot(i.className, i.session)],
      ['Heard from', i.sourceLabel],
      ['Next follow-up', i.nextFollowUp ? fullDay(i.nextFollowUp) : ''],
      ['Last talk', i.lastTalk ? `${i.lastTalk.note} (${fullDay(i.lastTalk.at)})` : ''],
    ] as [string, string][]
  ).filter(([, v]) => v),
  // Every talk with the family, read when the row is opened.
  lazy: i.followUpCount
    ? {
        key: `inquiry-${i.id}-${i.followUpCount}`,
        load: async () => {
          const one = await read<{ followUps: Talk[] }>(`/inquiries/${i.id}`);
          return one.followUps.map(
            t =>
              [`${fullDay(t.at)} · ${t.by}`, `${t.note} (${t.statusLabel})`] as [string, string],
          );
        },
      }
    : undefined,
});

export const inquiries: PageDef = {
  title: 'Inquiries',
  area: 'inquiries',
  tabs: [
    { key: 'open', label: 'Open' },
    { key: 'today', label: 'Today' },
    { key: 'late', label: 'Late' },
    { key: 'admitted', label: 'Admitted' },
    { key: 'closed', label: 'Closed' },
  ],
  search: 'Search by child or parent',
  action: () => ({ label: 'Add inquiry', icon: 'plus', needs: ['inquiries.manage'], notHeads: true, route: 'AddInquiry' }),
  async load({ tab, page }) {
    const r = await read<InquiryPage>('/inquiries', {
      ...QUERY[tab],
      page,
      limit: 30,
    });
    return {
      stats: [
        { value: r.counts.open, label: 'Open', tone: 'blue' },
        { value: r.counts.byStatus.visited, label: 'Visited', tone: 'green' },
        { value: r.counts.byStatus.admitted, label: 'Admitted', tone: 'green' },
        { value: r.counts.byStatus.not_interested, label: 'Not interested', tone: 'grey' },
      ],
      hasMore: r.hasMore,
      sections: [
        {
          empty:
            tab === 'today'
              ? 'Nobody to ring today.'
              : tab === 'late'
              ? 'No follow-up is late.'
              : 'No inquiry here.',
          rows: r.items.map(row),
        },
      ],
    };
  },
};
