import { academics } from "./academics.ts";
import { attendance } from "./attendance.ts";
import { fees } from "./fees.ts";
import { office } from "./office.ts";
import { people } from "./people.ts";
import { setup } from "./setup.ts";
import { start } from "./start.ts";
import { students } from "./students.ts";
import { transport } from "./transport.ts";
import type { Article, CategoryId } from "./types.ts";

export type { Article, CategoryId, Step } from "./types.ts";

export const CATEGORIES: { id: CategoryId; title: string; blurb: string }[] = [
  { id: "start", title: "Getting started", blurb: "Sign in and find your way around." },
  { id: "setup", title: "School setup", blurb: "Details, classes, timings and permissions." },
  { id: "people", title: "Teachers and staff", blurb: "Add people and help them sign in." },
  { id: "students", title: "Students and admission", blurb: "Admit, find, promote and note inquiries." },
  { id: "attendance", title: "Attendance and leave", blurb: "Mark attendance and handle leave." },
  { id: "academics", title: "Classes, exams and results", blurb: "Homework, tests, exams, marks and papers." },
  { id: "fees", title: "Fees and accounts", blurb: "Fees, receipts, expenses and salary." },
  { id: "transport", title: "Transport", blurb: "Buses, drivers, routes and tracking." },
  { id: "office", title: "Office and messages", blurb: "Calendar, functions, letters and chat." },
];

const ALL = [...start, ...setup, ...people, ...students, ...attendance, ...academics, ...fees, ...transport, ...office];

export const ARTICLES: Article[] = CATEGORIES.flatMap((c) => ALL.filter((a) => a.category === c.id));

export const articleBySlug = (slug: string) => ARTICLES.find((a) => a.slug === slug);
