import { z } from "zod";
import { INDIAN_MOBILE } from "../../../utils/formFields";
import { clockToMinutes } from "../../timetable/time";
import { FIRST_REPORT_TIME, LAST_REPORT_TIME } from "../constants";

const onOff = z.boolean({ required_error: "Choose on or off", invalid_type_error: "Choose on or off" });

/** The super admin's permission for one school. */
export const whatsappAllowSchema = z.object({ allowed: onOff });
/** The school's own switch. */
export const whatsappEnableSchema = z.object({ enabled: onOff });

const reportTime = z.string({ required_error: "Choose a time" }).refine((value) => {
  const minutes = clockToMinutes(value);
  return minutes !== null && minutes >= FIRST_REPORT_TIME && minutes <= LAST_REPORT_TIME;
}, "Choose a time from 7:00 AM to 9:00 PM");

/** The daily staff attendance report. An empty number stops it. */
export const staffReportSchema = z.object({
  mobile: z
    .string()
    .trim()
    .nullable()
    .transform((value) => value || null)
    .refine((value) => value === null || INDIAN_MOBILE.test(value), "Enter a 10-digit mobile number"),
  time: reportTime,
});
