import { z } from "zod";
import { INDIAN_MOBILE, phoneNumber } from "../../../utils/formFields";

/** A mobile number as the parent types it ("+91 90000 00001" is the same as its 10 digits). */
const mobile = phoneNumber("Enter a 10 digit mobile number", INDIAN_MOBILE);
/** Which app is signing in. There is no "web": parents have no website. */
const device = z.enum(["android", "ios"], { errorMap: () => ({ message: "Parents sign in from the mobile app" }) });

export const sendOtpSchema = z.object({ mobile });
export type SendOtpInput = z.infer<typeof sendOtpSchema>;

export const verifyOtpSchema = z.object({
  mobile,
  otp: z.string({ required_error: "Enter the 6 digit code" }).trim().regex(/^\d{6}$/, "Enter the 6 digit code"),
  device,
});
export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

export const selectSchoolSchema = z.object({
  selectionToken: z.string().min(1, "Please sign in again").max(200),
  tenantId: z.string().regex(/^[a-f\d]{24}$/i, "Choose a school"),
  device,
});
export type SelectSchoolInput = z.infer<typeof selectSchoolSchema>;

/** Moving to another school from inside the app: who is asking is the session, so only the school is named. */
export const switchSchoolSchema = selectSchoolSchema.pick({ tenantId: true, device: true });
export type SwitchSchoolInput = z.infer<typeof switchSchoolSchema>;
