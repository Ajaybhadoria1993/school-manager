/**
 * One-off, safe to run again (2026-12-19): a period cut short by the lunch or a break now remembers its own length (`fullMinutes`).
 *
 *   npm run migrate:cut-periods
 *
 * What it does: in the timings saved before 19 December 2026, a period that is shorter than the day's usual one and is followed by the lunch
 * or a break is given that usual length. No time of any row changes. Timings saved later are not read.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { markCutPeriods } from "../main/timetable/services/cutPeriods";
import { logger } from "../utils/logger";

const BEFORE = new Date("2026-12-19T00:00:00+05:30");

async function main(): Promise<void> {
  await connectDB();
  const done = await markCutPeriods(BEFORE);
  logger.info(`[migrate] timings with cut periods marked: ${done.length}${done.length > 0 ? ` (${done.join(", ")})` : ""}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    logger.error("[migrate] failed", err);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
