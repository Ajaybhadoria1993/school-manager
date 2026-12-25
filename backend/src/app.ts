import express from "express";
import cors from "cors";
import helmet from "helmet";
import compression from "compression";
import mongoSanitize from "express-mongo-sanitize";
import { env } from "./config/env";
import routes from "./routes";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import { apiLimiter } from "./middleware/rateLimit";
import { limitBodyShape } from "./middleware/bodyShape";
import { requestLog } from "./middleware/requestLog";
import { announceChanges } from "./realtime/dataChanges";
import { tellActivity } from "./main/notifications/services/activity";
import { recordHistory } from "./main/history/services/recordHistory";

const app = express();

// Behind a reverse proxy in production, so req.ip (used by the rate limiters) is the real client.
if (env.isProduction) app.set("trust proxy", 1);

app.use(helmet());
app.use(compression());
// Auth uses the Authorization header, not cookies, so credentialed CORS is not needed.
app.use(cors({ origin: env.clientUrls }));
// The access log writes a shared link's token as ":token" (middleware/requestLog.ts): the token is the key to a paper.
if (env.nodeEnv !== "test") app.use(requestLog(env.nodeEnv === "development" ? "dev" : "combined"));
// The general limit comes BEFORE the body is read: a flood of big bodies is stopped before each one costs a parse.
app.use("/api/v1", apiLimiter);
app.use(
  express.json({
    limit: "1mb",
    // Razorpay's webhook is signed over the exact bytes it sent: kept for that one address only (main/subscription/controllers).
    verify: (req, _res, buf) => {
      if ((req as express.Request).originalUrl.startsWith("/api/v1/subscription/webhook/")) (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  })
);
// Straight after the body is read, before anything looks inside it (the sanitizer below and every validator): a small body that holds
// hundreds of thousands of items, or nests very deep, is refused here, so the work one request can cause has a ceiling.
app.use(limitBodyShape);
// Strips keys starting with "$" or containing "." from the body/query so user input can
// never be interpreted as a MongoDB operator (e.g. { "email": { "$ne": null } }).
app.use(mongoSanitize());

app.get("/health", (_req, res) => {
  // Says nothing about the server (not even its environment): a stranger learns only that it answers.
  res.json({ success: true, status: "ok" });
});

// After a save, the school's open screens are told to read again (docs/notifications.md > Live screens).
app.use("/api/v1", announceChanges);
// And the school's bell says who did what (docs/notifications.md > Activity).
app.use("/api/v1", tellActivity);
// Every save is kept with who did it and when: the History panel of every page (docs/history.md).
app.use("/api/v1", recordHistory);
// Versioned, so a mobile app already in people's hands keeps working when /v2 arrives.
app.use("/api/v1", routes);

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
