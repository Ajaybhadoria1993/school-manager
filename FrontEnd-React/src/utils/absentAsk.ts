import type { Question } from "../components/ui/useAsk";

/** The question before a child is marked Absent, and before Absent is taken off (2027-01-01, the owner). `where`: the line of a split paper. */
export const absentAsk = (name: string, absent: boolean, where?: string): Question =>
  absent
    ? { say: `${name} will be marked absent${where ? ` in ${where}` : ""}.`, yes: "Yes, absent" }
    : { say: `Absent will be taken off ${name}${where ? ` in ${where}` : ""}.`, yes: "Yes, take it off" };
