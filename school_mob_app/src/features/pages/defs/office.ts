/** Letters and documents (Office menu) and the signed-in person's own letters and papers. */
import { ApiEndpoints } from '@/core/network/endpoints';
import { useSession } from '@/core/session/sessionStore';
import { initialsOf } from '@/core/utils/dates';
import { canOnSchool } from '@/core/utils/permissions';
import { dot, fullDay, sentence } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';

interface Ref {
  number: string;
  issuedOn: string;
}

interface LetterPerson {
  key: string;
  type: 'teacher' | 'staff';
  id: string;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
  /** Left here but still works on these boards / branches: no experience letter until they leave them too. */
  worksIn?: string[];
  joining: Ref | null;
  experience: Ref | null;
}

export const letters: PageDef = {
  title: 'Letters',
  area: 'letters',
  tabs: [
    { key: 'working', label: 'Working' },
    { key: 'left', label: 'Left' },
  ],
  search: 'Search people',
  async load({ tab }) {
    const o = await read<{ schoolName: string; people: LetterPerson[] }>(
      '/letters',
    );
    const people = o.people.filter(p => (tab === 'working') === p.working);
    return {
      stats: [
        {
          value: o.people.filter(p => p.joining).length,
          label: 'Joining letters',
          tone: 'blue',
        },
        {
          value: o.people.filter(p => p.experience).length,
          label: 'Experience',
          tone: 'violet',
        },
      ],
      sections: [
        {
          empty: 'Nobody here.',
          rows: people.map(p => ({
            id: p.key,
            title: p.name,
            lead: initialsOf(p.name),
            sub: dot(p.post, p.employeeCode),
            // A joining letter is for a person who works here, an experience letter for one who left.
            makeLetter: {
              type: p.type,
              personId: p.id,
              kinds: [
                ...(p.working && !p.joining ? (['joining'] as const) : []),
                ...(!p.working && !p.experience && !p.worksIn?.length
                  ? (['experience'] as const)
                  : []),
              ],
            },
            tag: p.joining ? 'Joining given' : 'No letter',
            tone: p.joining ? 'green' : 'grey',
            details: [
              ['Joined', fullDay(p.joiningDate)],
              ['Still works in', p.worksIn?.join(', ') ?? ''],
              [
                'Joining letter',
                p.joining
                  ? dot(p.joining.number, fullDay(p.joining.issuedOn))
                  : 'Not given',
              ],
              [
                'Experience letter',
                p.experience
                  ? dot(p.experience.number, fullDay(p.experience.issuedOn))
                  : '',
              ],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
      ],
    };
  },
};

export const myLetters: PageDef = {
  title: 'My letters',
  area: 'letters',
  async load() {
    const r = await read<{
      items: { id: string; number: string; kind: string; issuedOn: string }[];
    }>('/letters/me');
    return {
      sections: [
        {
          empty: 'The school has not given you a letter yet.',
          rows: r.items.map(l => ({
            id: l.id,
            title: `${sentence(l.kind)} letter`,
            sub: dot(l.number, fullDay(l.issuedOn)),
            tone: 'violet',
            letter: { id: l.id },
          })),
        },
      ],
    };
  },
};

interface PaperPerson {
  id: string;
  name: string;
  sub: string;
  received: number;
  asked: number;
  missing: string[];
}

interface PaperPage {
  items: PaperPerson[];
  hasMore: boolean;
  counts: { all: number; complete: number; missing: number };
}

/** Who the person may ask about: each list is for whoever may see that kind of person (the server checks again). */
const PAPER_KINDS = [
  { id: 'students', name: 'Students', permission: 'students.view' },
  { id: 'teachers', name: 'Teachers', permission: 'teachers.view' },
  { id: 'staff', name: 'Staff', permission: 'staff.view' },
] as const;

/** Whose papers have come and whose have not (students, teachers, staff), with what is still to come. */
export const papers: PageDef = {
  title: 'Document status',
  area: 'documents',
  tabs: [
    { key: 'missing', label: 'To come' },
    { key: 'complete', label: 'Complete' },
  ],
  search: 'Search by name',
  choiceName: 'Who',
  async choices() {
    const user = useSession.getState().user;
    return PAPER_KINDS.filter(
      k => !!user && canOnSchool(user, k.permission),
    ).map(({ id, name }) => ({ id, name }));
  },
  async load({ tab, choice, page }) {
    const kind = choice ?? 'students';
    const r = await read<PaperPage>(`/documents/status/${kind}`, {
      show: tab,
      page,
      limit: 30,
    });
    const student = (id: string) => ({
      base: `/students/${id}/profile`,
      files: `/students/${id}/files`,
    });
    const owner =
      kind === 'teachers'
        ? ApiEndpoints.teacherDocuments
        : kind === 'staff'
        ? ApiEndpoints.staffDocuments
        : null;
    return {
      stats: [
        { value: r.counts.missing, label: 'Papers to come', tone: 'amber' },
        { value: r.counts.complete, label: 'Complete', tone: 'green' },
      ],
      hasMore: r.hasMore,
      sections: [
        {
          empty:
            tab === 'missing'
              ? 'Every paper has come.'
              : 'Nobody has every paper yet.',
          rows: r.items.map(p => ({
            id: p.id,
            title: p.name,
            lead: initialsOf(p.name),
            sub: p.sub,
            tag: p.asked ? `${p.received}/${p.asked}` : undefined,
            tone: p.missing.length ? 'amber' : 'green',
            details: p.missing.length
              ? ([['Still to come', p.missing.join(', ')]] as [
                  string,
                  string,
                ][])
              : ([['Papers', 'All have come']] as [string, string][]),
            documents: owner
              ? {
                  base: owner(p.id),
                  name: p.name,
                  needs: [`${kind}.add`, `${kind}.edit`],
                }
              : {
                  ...student(p.id),
                  name: p.name,
                  needs: ['students.add', 'students.edit'],
                },
          })),
        },
      ],
    };
  },
};

interface Certificate {
  id: string;
  type: string;
  number: string;
  issuedOn: string;
  purpose: string | null;
  facts: { studentName: string; admissionNumber: string };
}

export const documents: PageDef = {
  title: 'Documents',
  area: 'documents',
  tabs: [
    { key: 'all', label: 'All' },
    { key: 'bonafide', label: 'Bonafide' },
    { key: 'character', label: 'Character' },
    { key: 'transfer', label: 'Transfer' },
  ],
  search: 'Search students',
  async load({ tab }) {
    const r = await read<{ items: Certificate[] }>(
      '/documents/certificates',
      tab === 'all' ? {} : { type: tab },
    );
    return {
      note: 'Certificates the school has given. Make and print them on the website.',
      sections: [
        {
          empty: 'No certificate given.',
          rows: r.items.map(c => ({
            id: c.id,
            title: c.facts.studentName,
            lead: initialsOf(c.facts.studentName),
            sub: dot(sentence(c.type), c.number, fullDay(c.issuedOn)),
            details: [
              ['Admission no.', c.facts.admissionNumber],
              ['Purpose', c.purpose ?? ''],
            ].filter(([, v]) => v) as [string, string][],
          })),
        },
      ],
    };
  },
};
