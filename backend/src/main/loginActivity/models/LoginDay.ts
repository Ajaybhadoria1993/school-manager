import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";
import { KEEP_DAYS, USE_PLATFORMS, type UsePlatform } from "../constants";

/**
 * One person's use of the software on one Indian day. `tenantId` is the school itself, also for who works in several mediums or branches: a
 * login is one however many sides it opens. Year-free: it goes by dates and old days drop off by themselves.
 */
export interface ILoginDay {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  /** "2026-12-13". */
  day: string;
  firstAt: Date;
  lastAt: Date;
  /** The minutes in which the screen was being used. */
  minutes: number;
  /** The last minute counted (minutes since 1970), so a minute is counted once however many tabs or phones say it. */
  lastMinute: number;
  /** The same minutes by the hour of the day in India: "9" is 9 to 10 AM. */
  hours: Map<string, number>;
  logins: { at: Date; platform: UsePlatform }[];
  platforms: UsePlatform[];
}

const loginDaySchema = new Schema<ILoginDay>({
  userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  day: { type: String, required: true },
  firstAt: { type: Date, required: true },
  lastAt: { type: Date, required: true },
  minutes: { type: Number, default: 0 },
  lastMinute: { type: Number, default: 0 },
  hours: { type: Map, of: Number, default: {} },
  logins: { type: [new Schema({ at: { type: Date, required: true }, platform: { type: String, enum: USE_PLATFORMS, required: true } }, { _id: false })], default: [] },
  platforms: { type: [{ type: String, enum: USE_PLATFORMS }], default: [] },
});

loginDaySchema.plugin(tenantScope);
loginDaySchema.index({ tenantId: 1, userId: 1, day: 1 }, { unique: true });
loginDaySchema.index({ firstAt: 1 }, { expireAfterSeconds: KEEP_DAYS * 24 * 60 * 60 });

export const LoginDay = model<ILoginDay>("LoginDay", loginDaySchema);
