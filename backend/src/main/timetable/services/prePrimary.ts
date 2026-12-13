import { Types } from "mongoose";
import { ApiError } from "../../../utils/ApiError";
import { Department } from "../../academics/models/Department";
import { SchoolClass } from "../../academics/models/SchoolClass";

/** The same names the screen takes for the department of the small classes ("Pre-Primary", "pre primary"). */
export const isPrePrimaryName = (name: string): boolean => name.toLowerCase().replace(/[^a-z]/g, "") === "preprimary";

/** The Mother teacher way (and its helper) is for the classes of the Pre-Primary department only. */
export async function assertPrePrimary(tenantId: string, classId: string): Promise<void> {
  const school = new Types.ObjectId(tenantId);
  const klass = await SchoolClass.findOne({ _id: new Types.ObjectId(classId), tenantId: school }).select("departmentId").lean();
  const department = klass?.departmentId ? await Department.findOne({ _id: klass.departmentId, tenantId: school }).select("name").lean() : null;
  if (!department || !isPrePrimaryName(department.name)) {
    throw ApiError.conflict("Mother teacher and helper are for Pre-Primary classes only.", "NOT_PRE_PRIMARY");
  }
}
