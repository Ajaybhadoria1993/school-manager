import { Schema, model, Types } from "mongoose";
import { tenantScope } from "../../tenants/plugins/tenantScope";

export const DEVICE_APPS = ["parent", "staff"] as const;
export type DeviceApp = (typeof DEVICE_APPS)[number];

/**
 * One phone that signed in to the mobile app (docs/notifications.md > Phone push): the Firebase Cloud Messaging token the phone
 * gave the app, and whose login it is. A token is unique on the whole platform: when another person signs in on the same phone the
 * token moves to them (the earlier row goes), so a phone never rings for someone who signed out.
 */
export interface IDeviceToken {
  _id: Types.ObjectId;
  tenantId: Types.ObjectId;
  userId: Types.ObjectId;
  token: string;
  app: DeviceApp;
  createdAt: Date;
  updatedAt: Date;
}

const deviceTokenSchema = new Schema<IDeviceToken>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    token: { type: String, required: true, maxlength: 4096 },
    app: { type: String, enum: DEVICE_APPS, required: true },
  },
  { timestamps: true }
);

deviceTokenSchema.plugin(tenantScope);
deviceTokenSchema.index({ token: 1 }, { unique: true, name: "one_row_per_phone" });
// A person's phones, when a notification is made for them.
deviceTokenSchema.index({ userId: 1 });
// A phone that has not opened the app for 90 days is forgotten (the token is refreshed every time the app opens).
deviceTokenSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60, name: "expire_old" });

export const DeviceToken = model<IDeviceToken>("DeviceToken", deviceTokenSchema);
