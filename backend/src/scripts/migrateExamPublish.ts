/**
 * One-off, safe to run again (2026-12-18): exams marked before the publishing rule stay visible to parents.
 *
 *   npm run migrate:exam-publish
 *
 * What it does: every class (section) that already has a mark in an exam gets a published record ("by School"), so its parents keep seeing the marks they could see
 * before the rule (the class teacher publishes only the classes marked after it). Nobody is sent a bell. A class that already has a record, published or taken back,
 * is left alone, and a class with no mark yet gets none. Run it once, when the rule goes live. Details: docs/exams.md > Publishing the report cards.
 */
import mongoose from "mongoose";
import { connectDB } from "../config/db";
import { backfillPublishedExams } from "../main/exams/services/backfillPublish";
import { logger } from "../utils/logger";

async function main(): Promise<void> {
  await connectDB();
  const { created } = await backfillPublishedExams();
  logger.info(`[migrate] classes whose earlier exam results stay visible to parents: ${created}`);
}

main()
  .then(() => mongoose.disconnect())
  .catch(async (err) => {
    logger.error("[migrate] failed", err);
    await mongoose.disconnect();
    process.exitCode = 1;
  });
