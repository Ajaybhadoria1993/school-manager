import { Types } from "mongoose";
import { User } from "../models/User";

/** The name of a signed-in person, as it is written on a record they made (a certificate, a report card remark). */
export async function personOf(userId: string): Promise<{ userId: Types.ObjectId; name: string }> {
  const user = await User.findById(userId).select("name").lean();
  return { userId: new Types.ObjectId(userId), name: user?.name ?? "Staff" };
}
