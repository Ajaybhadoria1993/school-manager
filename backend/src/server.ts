import { createServer } from "http";
import mongoose from "mongoose";
import app from "./app";
import { env, isEmailConfigured } from "./config/env";
import { connectDB } from "./config/db";
import { getDummyHash } from "./utils/authUtils";
import { PasswordService } from "./main/auth/services/password.service";
import { NotificationService } from "./main/notifications/services/notification.service";
import { WhatsAppMessages } from "./main/whatsapp/services/whatsappMessages";
import { startLeaveReminders } from "./main/attendance/services/leaveReminders.job";
import { startReminders } from "./main/classroom/services/reminders.service";
import { startFeeReminders } from "./main/fees/services/feeReminders.job";
import { startPlanFeatures } from "./main/subscription/services/planFeatures.service";
import { startStaffReports } from "./main/whatsapp/services/staffReport.job";
import { startYearRollover } from "./main/students/services/yearRollover.service";
import { startRealtime, stopRealtime } from "./realtime/socket";
import { logger, reportError, setErrorSink } from "./utils/logger";
import { SchoolLogs } from "./main/monitoring/services/schoolLog.service";
import { seedSuperAdmin } from "./seed/superAdmin.seed";
import { makeDraftsLive } from "./main/timetable/services/drafts";
import { inquiriesWithChildren } from "./main/inquiries/services/inquiryChildren";

async function main() {
  await connectDB();
  // Every reported failure is also kept for the super admin's School health, under the school it names (docs/school-health.md).
  SchoolLogs.enabled = true;
  setErrorSink((err, context) => SchoolLogs.fromReport(err, context));
  // Make sure unique/TTL indexes exist before taking traffic.
  await mongoose.connection.syncIndexes();
  // Timetables have no drafts: one saved before that is shown from now on.
  await makeDraftsLive()
    .then((n) => {
      if (n > 0) logger.info(`Draft timetables made live: ${n}`);
    })
    .catch((err) => reportError(err, { source: "makeDraftsLive" }));
  // An inquiry names its children in a list (2026-12-29): one kept with a single child before then gets its list.
  await inquiriesWithChildren()
    .then((n) => {
      if (n > 0) logger.info(`Inquiries given a list of children: ${n}`);
    })
    .catch((err) => reportError(err, { source: "inquiriesWithChildren" }));
  // Hosts without a shell (Render's free plan) cannot run `npm run seed:superadmin`: create the super admin here when its
  // credentials are set. An existing one is left alone; changing its password still needs the seed's --reset-password.
  if (process.env.SUPER_ADMIN_EMAIL && process.env.SUPER_ADMIN_PASSWORD) {
    // A bad SUPER_ADMIN_* value must not keep the API down: log it and carry on.
    await seedSuperAdmin()
      .then(({ status, email }) => {
        if (status === "created") logger.info(`Super admin created on startup. Email: ${email}`);
      })
      .catch((err) => reportError(err, { source: "superAdminSeed" }));
  }
  // Pay the one-off cost of the stand-in password hash now, so the first sign-in with an unknown email
  // is not slower than the rest (which would give it away).
  await getDummyHash();

  const httpServer = createServer(app);
  // Live notifications on the same port, at /socket.io (docs/notifications.md).
  startRealtime(httpServer);
  httpServer.listen(env.port, () => {
    logger.info(`API listening on http://localhost:${env.port}`, { env: env.nodeEnv });
    if (!isEmailConfigured) {
      logger.warn("Email is not configured: emails are only logged, not sent (set BREVO_API_KEY or SMTP_* in backend/.env).");
    }
  });

  // The class diary and syllabus reminders, at each school's time (docs/teaching-progress.md). They go only while the server runs.
  const stopReminders = startReminders();
  // The fee reminders to parents, once a day (docs/fees.md).
  const stopFeeReminders = startFeeReminders();
  // The leaves nobody answered, a day before they begin (docs/attendance.md).
  const stopLeaveReminders = startLeaveReminders();
  // The staff attendance report on WhatsApp, once a school day at the time each school chose (docs/whatsapp.md).
  const stopStaffReports = startStaffReports();
  // The features a school's plan leaves off (a Basic plan without the add-on), kept right as plans begin and end (docs/subscription.md).
  const stopPlanFeatures = startPlanFeatures();
  // The next academic year starts by itself when the running one is over (docs/academic-years.md). Also only while the server runs.
  const stopYearRollover = startYearRollover();

  async function shutdown(signal: string) {
    logger.info("Shutting down", { signal });
    stopReminders();
    stopFeeReminders();
    stopLeaveReminders();
    stopStaffReports();
    stopPlanFeatures();
    stopYearRollover();
    await stopRealtime(); // closes the sockets, and the HTTP server with them
    httpServer.close();
    await PasswordService.idle(); // reset emails still being prepared after their response was sent
    await NotificationService.idle(); // notifications still being sent after their response was sent
    // Fee messages and receipts still going out. Not for longer: the container is killed 10 seconds after it is told to stop.
    await WhatsAppMessages.idle(5_000);
    await mongoose.disconnect();
    process.exit(0);
  }
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

// An unhandled failure leaves the process in an unknown state: log it and exit so the
// process manager restarts a clean one.
process.on("unhandledRejection", (reason) => {
  reportError(reason, { source: "unhandledRejection" });
  process.exit(1);
});
process.on("uncaughtException", (err) => {
  reportError(err, { source: "uncaughtException" });
  process.exit(1);
});

main().catch((err) => {
  reportError(err, { source: "startup" });
  process.exit(1);
});
