import { Types } from "mongoose";
import { Tenant } from "../../tenants/models/Tenant";

/**
 * One change of a school's timetables at a time (2026-12-25, the owner: "ek baar me ek hi jagah save ho; do log ek teacher ko alag alag jagah
 * daalein to sirf ek ka change ho, baaki ko message aaye ki teacher already occupied"). A save is checked against what is stored and then written;
 * two saves at the same moment were each checked before the other was written, so the race check refused them all and nobody's change was kept.
 * Now a school's timetable writes wait for one another: the first is checked and kept, the next is checked against it and told who is there.
 *
 * The queue is the school's, all its mediums and branches together (they share teachers: `parentTenantId`). It lives in this process: the API runs
 * as one process (deploy/Dockerfile.api). With more than one, `GridService.settleRace` still keeps a teacher out of two places.
 */
const tails = new Map<string, Promise<void>>();

/** The school a record belongs to: its own id, or the main record's for another medium or branch. */
async function schoolOf(tenantId: string): Promise<string> {
  const record = await Tenant.findById(new Types.ObjectId(tenantId)).select("parentTenantId").lean();
  return record?.parentTenantId ? record.parentTenantId.toString() : tenantId;
}

/** Runs `work` when the school's earlier timetable writes are done; the next one waits for it (whether it worked or failed). */
export async function oneAtATime<T>(tenantId: string, work: () => Promise<T>): Promise<T> {
  const key = await schoolOf(tenantId);
  const before = tails.get(key) ?? Promise.resolve();
  let done!: () => void;
  const mine = new Promise<void>((resolve) => (done = resolve));
  const tail = before.then(() => mine);
  tails.set(key, tail);
  await before;
  try {
    return await work();
  } finally {
    done();
    if (tails.get(key) === tail) tails.delete(key);
  }
}
