/** One save in the History panel (docs/history.md): who did it, their role then, when, and the values sent. */
export interface HistoryItem {
  id: string;
  at: string;
  by: { name: string; role: string; roleLabel: string | null };
  area: string;
  areaLabel: string;
  did: string;
  detail: string | null;
  link: string | null;
  fields: { key: string; value: string | null }[];
  /** Before and after, field by field; empty for a new record (its values are in fields). */
  changes: { model: string; key: string; from: string | null; to: string | null }[];
}

export interface HistoryPage {
  items: HistoryItem[];
  hasMore: boolean;
}

export interface HistoryQuery {
  /** The page's modules (students, fees...); left out = the whole school. */
  areas?: string[];
  /** One record (a student, a teacher): everything that touched it. */
  record?: string;
  /** The last id of the page above. */
  before?: string;
}

/** What the History panel shows for the page that is open. */
export interface HistoryScope {
  label: string;
  areas?: string[];
  record?: string;
}
