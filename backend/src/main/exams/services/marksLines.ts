/** One box a teacher fills for a child in a subject: "Written" out of 80, or "Oral" with a grade only (max null). */
export interface MarkLine {
  name: string;
  max: number | null;
  /** Its own day, when it is held on another than the paper (an oral, a practical): then it is filled apart from the others. */
  date?: string;
  /** Its day, while that has not come: it cannot be filled yet. */
  opens?: string;
}

/** What one paper's boxes take: numbers, the school's grades, or whichever the teacher picks. */
export type Give = "marks" | "grades" | "either";

