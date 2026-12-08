import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { AcademicYear } from "../../academics/models/AcademicYear";
import { viewedYear } from "../../academics/services/viewedYear";

export interface MoneyYear {
  _id: Types.ObjectId;
  name: string;
  status: "pending" | "active" | "closed";
  startDate: Date;
  endDate: Date;
}

const FIELDS = "name status startDate endDate";
const NO_YEAR = () => ApiError.conflict("Set up the school's academic year first", "NO_ACADEMIC_YEAR");

/** The running session: what money is written into. */
export async function runningYearOf(school: Types.ObjectId): Promise<MoneyYear> {
  const year = await AcademicYear.findOne({ tenantId: school, status: "active" }).select(FIELDS).lean<MoneyYear>();
  if (!year) throw NO_YEAR();
  return year;
}

/** The session a read is about: the closed one being looked at (X-Academic-Year), else the running one. */
export async function readYearOf(school: Types.ObjectId): Promise<MoneyYear> {
  const view = viewedYear();
  if (!view) return runningYearOf(school);
  const year = await AcademicYear.findOne({ tenantId: school, _id: view.yearId }).select(FIELDS).lean<MoneyYear>();
  if (!year) throw NO_YEAR();
  return year;
}

/** "2026-12-07" of a stored day. */
export const dayText = (d: Date): string => d.toISOString().slice(0, 10);
export const dayDate = (day: string): Date => new Date(`${day}T00:00:00.000Z`);
