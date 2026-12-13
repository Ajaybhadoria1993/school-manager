import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";
import { BASE_WEEK, Timetable } from "../models/Timetable";

/**
 * There are no drafts (2026-12-11): a saved timetable is what everyone sees. A class's week kept before then as a draft goes live when the
 * server starts. Every school's; a week with no lessons is left alone. Safe to run again. Answers how many it changed.
 */
export async function makeDraftsLive(): Promise<number> {
  const res = await Timetable.updateMany({ status: "draft", week: BASE_WEEK, "cells.0": { $exists: true } }, { $set: { status: "published", publishedAt: new Date() } }).setOptions(ALL_TENANTS);
  return res.modifiedCount;
}
