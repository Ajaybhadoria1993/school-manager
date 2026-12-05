import { ApiError } from "../../../utils/ApiError";
import { sidesOfSchool, type SchoolSide } from "../../tenants/services/schoolSides";

/** A side the person could not be added to, and why: the person is made on the side they were added on all the same. */
export interface NotAdded {
  label: string;
  message: string;
}

/**
 * The other boards / branches ticked in Add teacher or Add staff, checked before anything is made: only the school admin chooses them, and
 * only sides of their own school. (That a login is asked for is the form's own rule: the schemas.)
 */
export async function sidesChosen(tenantId: string, role: string, mediumIds: string[] | undefined): Promise<SchoolSide[]> {
  const wanted = [...new Set(mediumIds ?? [])].filter((id) => id !== tenantId);
  if (wanted.length === 0) return [];
  if (role !== "school_admin") throw ApiError.forbidden("Only the school admin adds a person to another board or branch.", "FORBIDDEN");
  const sides = await sidesOfSchool(tenantId);
  return wanted.map((id) => {
    const side = sides.find((s) => s.id.toString() === id);
    if (!side) throw ApiError.notFound("That medium is not part of your school.", "MEDIUM_NOT_FOUND");
    return side;
  });
}

export async function addToSides(sides: SchoolSide[], add: (sideId: string) => Promise<unknown>): Promise<NotAdded[]> {
  const notAdded: NotAdded[] = [];
  for (const side of sides) {
    try {
      await add(side.id.toString());
    } catch (err) {
      if (!(err instanceof ApiError)) throw err;
      notAdded.push({ label: side.label, message: err.message });
    }
  }
  return notAdded;
}
