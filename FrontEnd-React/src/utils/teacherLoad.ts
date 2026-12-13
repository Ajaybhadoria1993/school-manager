import type { MyClass } from "../types";

/**
 * What a teacher was given this year, in one line (their home): the classes they teach subjects in with the periods a week, the class they
 * are the Mother teacher of and the classes they are the helper teacher of (a Pre-Primary class kept the Mother teacher way: both are with
 * it all day, with no subject given to them). A class teacher's class is named when they have no subject, so a class is never "Nothing yet".
 */
export function givenThisYear(load: { sections: number; periodsAllotted: number }, classes: readonly Pick<MyClass, "label" | "isClassTeacher" | "isMotherTeacher" | "isHelper">[]): string {
  const parts: string[] = [];
  const post = (name: string, held: typeof classes) => {
    if (held.length > 0) parts.push(`${name} of ${held.map((c) => c.label).join(", ")}`);
  };
  if (load.sections > 0) parts.push(`${load.sections} class${load.sections === 1 ? "" : "es"} · ${load.periodsAllotted} periods a week`);
  else post("Class teacher", classes.filter((c) => c.isClassTeacher && !c.isMotherTeacher));
  post("Mother teacher", classes.filter((c) => c.isClassTeacher && c.isMotherTeacher));
  post("Helper teacher", classes.filter((c) => c.isHelper));
  return parts.join(" · ") || "Nothing yet";
}
