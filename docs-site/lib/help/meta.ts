// What search engines, AI assistants and people read about a guide, built from its steps so it can never disagree with them.
import checked from "./checked.json";
import type { Article } from "./types.ts";

const seen = checked as Record<string, { date: string; steps: number }>;

/** The day the guide was last replayed in the app (yyyy-mm-dd), or undefined. */
export const checkedOn = (slug: string): string | undefined => seen[slug]?.date;

export const longDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** The steps in short, without the same words twice in a row: the direct answer at the top of a guide. */
export const quickSteps = (article: Article) => article.steps.map((s) => s.title).filter((title, i, all) => title !== all[i - 1]);

/** The guide's title as a search for it reads: "Add a new student in EduCentrex". */
export const searchTitle = (article: Article) => (/educentrex/i.test(article.title) ? article.title : `${article.title} in EduCentrex`);

export const shot = (slug: string, i: number) => `/shots/${slug}/${i + 1}.webp`;
export const smallShot = (slug: string, i: number) => `/shots/${slug}/${i + 1}-sm.webp`;
