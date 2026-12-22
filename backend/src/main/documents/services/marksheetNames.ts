import { Types } from "mongoose";
import { nameKeyOf } from "../../tenants/services/tenantFactory";
import { MarksheetTemplate, type IMarksheetTemplate } from "../models/MarksheetTemplate";

/**
 * A template takes marks by name (an exam of its column, a subject of its line), so that it holds from year to year. When the school renames one of
 * them, its templates follow; without this the column or the line would be empty from then on and nobody told.
 */

const HEADING = 30; // the longest heading of a column (marksheet.schemas.ts)

async function eachTemplate(tenantId: string, apply: (t: IMarksheetTemplate) => Partial<Pick<IMarksheetTemplate, "columns" | "subjects">> | null): Promise<void> {
  const school = new Types.ObjectId(tenantId);
  for (const template of await MarksheetTemplate.find({ tenantId: school }).lean()) {
    const changes = apply(template as IMarksheetTemplate);
    if (changes) await MarksheetTemplate.updateOne({ _id: template._id, tenantId: school }, { $set: changes });
  }
}

/** The column that took the old name takes the new one. A heading that was the exam's name is renamed with it, when it fits and stays the only one. */
export async function renameExamOnTemplates(tenantId: string, from: string, to: string): Promise<void> {
  const old = nameKeyOf(from);
  await eachTemplate(tenantId, (t) => {
    let changed = false;
    const columns = t.columns.map((c, i) => {
      if (nameKeyOf(c.exam || c.label) !== old) return c;
      changed = true;
      const free = !t.columns.some((other, k) => k !== i && nameKeyOf(other.label) === nameKeyOf(to));
      if (nameKeyOf(c.label) === old && to.length <= HEADING && free) return { label: to, counts: c.counts, exam: null };
      return { label: c.label, counts: c.counts, exam: to };
    });
    return changed ? { columns } : null;
  });
}

/** The line of the old name takes the new one, unless the template has a line of the new name already (the marks then go to that one). */
export async function renameSubjectOnTemplates(tenantId: string, from: string, to: string): Promise<void> {
  const old = nameKeyOf(from);
  await eachTemplate(tenantId, (t) => {
    if (nameKeyOf(to) !== old && t.subjects.some((s) => nameKeyOf(s.name) === nameKeyOf(to))) return null;
    if (!t.subjects.some((s) => nameKeyOf(s.name) === old)) return null;
    return { subjects: t.subjects.map((s) => (nameKeyOf(s.name) === old ? { name: to, parts: s.parts } : s)) };
  });
}
