/**
 * What sets some children apart, each a switch on Add student and on the student's page, a tag beside the name on every screen, and a choice
 * in the lists' filter (RTE and BPL 2027-01-01; Hosteler and Tuition only the same day: a child who sits in the school's classes and pays it
 * fees, but is not officially admitted there). `id` is what the server is asked for and answers with (`GET /students/tags`).
 */
export const STUDENT_MARKS = [
  { id: "rte", field: "rteSeat", name: "RTE", plural: "RTE students", tag: "RTE", title: "RTE seat", look: "border-warning-line bg-warning-soft text-warning" },
  { id: "bpl", field: "bpl", name: "BPL", plural: "BPL students", tag: "BPL", title: "BPL family", look: "border-info-line bg-info-soft text-info" },
  { id: "hosteler", field: "hosteler", name: "Hosteler", plural: "Hostelers", tag: "HOSTELER", title: "Hosteler", look: "border-success-line bg-success-soft text-success" },
  { id: "tuition", field: "tuitionOnly", name: "Tuition only", plural: "Tuition only", tag: "TUITION", title: "Tuition only, not admitted", look: "border-danger-line bg-danger-soft text-danger" },
] as const;

export type StudentMark = (typeof STUDENT_MARKS)[number]["id"];
/** The details behind the marks: yes / no, never mandatory. */
export type MarkField = (typeof STUDENT_MARKS)[number]["field"];

/** The mark an address asks for (`?show=rte`), when it is one. */
export const markOf = (value: string | null | undefined) => STUDENT_MARKS.find((m) => m.id === value);
