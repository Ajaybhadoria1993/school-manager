/**
 * Who takes which subject of one class (2026-12-22; docs/exams.md "Who takes which subject"; the web's utils/subjectChoice.ts and
 * components/subjects/StudentSubjectsDialog.tsx). A choice ("Third language": Sanskrit or French) is a dropdown per child; a subject only some
 * children take is a tick per child. What is said here decides who is on each marks sheet, report card and admit card. The rule itself is the
 * server's (backend subjects/services/choices.ts): every child takes every subject unless something is said.
 */
import { authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';

export interface ChoiceSubject {
  id: string;
  name: string;
  /** The choice it is one of ("Third language"); null for a subject of the class. */
  group: string | null;
}

export interface ChoiceStudent {
  id: string;
  name: string;
  admissionNumber: string;
  rollNumber: number | null;
  takes: string[];
  chosen: string[];
  notTaking: string[];
  pending: string[];
  /** Subjects with marks of theirs this year: changing those keeps the marks. */
  marked: string[];
}

export interface SubjectChoices {
  classId: string;
  sectionId: string | null;
  label: string;
  /** The school, whoever may change students, and the class (or mother) teacher; a helper teacher only reads. */
  canWrite: boolean;
  subjects: ChoiceSubject[];
  students: ChoiceStudent[];
}

/** What has been said about one child: the subjects chosen of a choice, and the ones not taken. */
export interface Said {
  takes: string[];
  notTaking: string[];
}

export interface ChoiceGroup {
  name: string;
  members: ChoiceSubject[];
}

/** The dropdown of one choice for one child: "open" (not chosen yet), "all", "none", or the id of the one chosen. */
export const NOT_CHOSEN = 'open';
export const ALL = 'all';
export const NONE = 'none';

export const saidOf = (s: Pick<ChoiceStudent, 'chosen' | 'notTaking'>): Said => ({
  takes: [...s.chosen],
  notTaking: [...s.notTaking],
});

/** The choices of a class (two or more subjects of one name), in the list's order, and the subjects that are no choice. */
export function splitSubjects(subjects: readonly ChoiceSubject[]): {
  groups: ChoiceGroup[];
  single: ChoiceSubject[];
} {
  const groups = new Map<string, ChoiceGroup>();
  const single: ChoiceSubject[] = [];
  for (const subject of subjects) {
    if (!subject.group) {
      single.push(subject);
      continue;
    }
    const key = subject.group.toLowerCase();
    const group = groups.get(key) ?? { name: subject.group, members: [] };
    group.members.push(subject);
    groups.set(key, group);
  }
  return { groups: [...groups.values()], single };
}

/** The members of a choice a child takes. */
export function takenOf(said: Said, members: readonly ChoiceSubject[]): string[] {
  const picked = members.some(m => said.takes.includes(m.id));
  return members
    .filter(m => said.takes.includes(m.id) || (!said.notTaking.includes(m.id) && !picked))
    .map(m => m.id);
}

export function groupValue(said: Said, members: readonly ChoiceSubject[]): string {
  const taken = takenOf(said, members);
  if (taken.length === 0) {
    return NONE;
  }
  if (taken.length === 1) {
    return taken[0];
  }
  // Two or more taken: said outright, or just not chosen yet.
  return members.some(m => said.takes.includes(m.id)) ? ALL : NOT_CHOSEN;
}

export function withGroup(said: Said, members: readonly ChoiceSubject[], value: string): Said {
  const ids = members.map(m => m.id);
  const takes = said.takes.filter(id => !ids.includes(id));
  const notTaking = said.notTaking.filter(id => !ids.includes(id));
  if (value === NOT_CHOSEN) {
    return { takes, notTaking };
  }
  if (value === ALL) {
    return { takes: [...takes, ...ids], notTaking };
  }
  if (value === NONE) {
    return { takes, notTaking: [...notTaking, ...ids] };
  }
  return { takes: [...takes, value], notTaking: [...notTaking, ...ids.filter(id => id !== value)] };
}

/** The dropdown of a choice: not chosen yet, each subject, both (or all), none. */
export const groupOptions = (group: ChoiceGroup) => [
  { id: NOT_CHOSEN, label: 'Not chosen yet' },
  ...group.members.map(m => ({ id: m.id, label: m.name })),
  { id: ALL, label: group.members.length === 2 ? 'Both' : 'All of them' },
  { id: NONE, label: 'None' },
];

export const takesSingle = (said: Said, subjectId: string) => !said.notTaking.includes(subjectId);

export function withSingle(said: Said, subjectId: string, takes: boolean): Said {
  const notTaking = said.notTaking.filter(id => id !== subjectId);
  return {
    takes: said.takes.filter(id => id !== subjectId),
    notTaking: takes ? notTaking : [...notTaking, subjectId],
  };
}

const same = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every(id => b.includes(id));
export const isSame = (a: Said, b: Said) => same(a.takes, b.takes) && same(a.notTaking, b.notTaking);

/** The children whose choices are not what is saved, as the save sends them. */
export function changedOf(
  students: readonly ChoiceStudent[],
  draft: Readonly<Record<string, Said>>,
): (Said & { studentId: string })[] {
  return students.flatMap(s =>
    draft[s.id] && !isSame(draft[s.id], saidOf(s)) ? [{ studentId: s.id, ...draft[s.id] }] : [],
  );
}

type Unit = { classId: string; sectionId: string | null };

export const subjectChoicesApi = {
  async get(unit: Unit): Promise<SubjectChoices> {
    const res = await authedApi.get(ApiEndpoints.subjectChoices, {
      params: { classId: unit.classId, sectionId: unit.sectionId ?? 'none' },
    });
    return unwrap<SubjectChoices>(res.data);
  },
  /** Only the children named change; answers the class as saved. */
  async save(unit: Unit, students: (Said & { studentId: string })[]): Promise<SubjectChoices> {
    const res = await authedApi.put(ApiEndpoints.subjectChoices, {
      classId: unit.classId,
      sectionId: unit.sectionId,
      students,
    });
    return unwrap<SubjectChoices>(res.data);
  },
};
