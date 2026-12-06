/** Letters and documents (Office menu) and the signed-in person's own letters and papers. */
import { initialsOf } from '@/core/utils/dates';
import { dot, fullDay, sentence } from '../format';
import { read } from '../http';
import type { PageDef } from '../types';

interface Ref {
  number: string;
  issuedOn: string;
}

interface LetterPerson {
  key: string;
  name: string;
  post: string;
  employeeCode: string | null;
  joiningDate: string | null;
  working: boolean;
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
            tag: p.joining ? 'Joining given' : 'No letter',
            tone: p.joining ? 'green' : 'grey',
            details: [
              ['Joined', fullDay(p.joiningDate)],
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
