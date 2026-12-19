import { BellSchedule } from "../models/BellSchedule";

/**
 * Timings saved before a period cut by the lunch or a break remembered its length (`fullMinutes`, 2026-12-19): each such period is given the
 * day's usual length (the most common one), so that moving the lunch later gives it its minutes back. No time of any row changes. Only
 * timings saved before `before` are read: a shorter period saved since then is one the school chose. Answers "<timing>: <how many>".
 */
export async function markCutPeriods(before: Date): Promise<string[]> {
  const done: string[] = [];
  // Straight on the collection, across schools: a one-off (the model's queries are one school's).
  for await (const timing of BellSchedule.collection.find({ updatedAt: { $lt: before } })) {
    const slots = timing.slots as { kind: string; start: number; end: number; fullMinutes?: number }[];
    const lengths = new Map<number, number>();
    for (const s of slots) if (s.kind === "period") lengths.set(s.end - s.start, (lengths.get(s.end - s.start) ?? 0) + 1);
    const usual = [...lengths].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0] ?? 0;
    let marked = 0;
    slots.forEach((s, i) => {
      const next = slots[i + 1];
      if (s.kind !== "period" || !next || next.kind === "period" || s.fullMinutes || s.end - s.start >= usual) return;
      s.fullMinutes = usual;
      marked += 1;
    });
    if (marked === 0) continue;
    await BellSchedule.collection.updateOne({ _id: timing._id, tenantId: timing.tenantId }, { $set: { slots } });
    done.push(`${timing.name}: ${marked}`);
  }
  return done;
}
