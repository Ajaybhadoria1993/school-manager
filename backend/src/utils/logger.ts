/**
 * Minimal logger. JSON lines in production, readable text otherwise, silent for
 * info/warn in tests. Never pass secrets, tokens or passwords to these functions.
 * Swap the body of `reportError` for an error-monitoring SDK later; every
 * unhandled error already flows through it via middleware/errorHandler.ts.
 */
// The same rule as config/env.ts `isProduction`: a NODE_ENV that is missing or mistyped is production, so the logs are JSON on exactly the
// servers that run with production behaviour. Read on each line (not once at start): .env is loaded after this file may have been imported.
const nodeEnv = () => process.env.NODE_ENV ?? "production";

function write(level: "info" | "warn" | "error", message: string, meta?: Record<string, unknown>) {
  const isTest = nodeEnv() === "test";
  const isProd = !isTest && nodeEnv() !== "development";
  if (isTest && level !== "error") return;
  const sink = level === "error" ? console.error : level === "warn" ? console.warn : console.log;
  if (isProd) {
    sink(JSON.stringify({ level, message, ...meta, time: new Date().toISOString() }));
  } else {
    sink(`[${level}] ${message}${meta && Object.keys(meta).length ? " " + JSON.stringify(meta) : ""}`);
  }
}

export const logger = {
  info: (message: string, meta?: Record<string, unknown>) => write("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => write("warn", message, meta),
  error(message: string, err?: unknown, meta?: Record<string, unknown>) {
    const error = err instanceof Error ? { name: err.name, message: err.message, stack: err.stack } : err;
    write("error", message, { ...(error ? { error } : {}), ...meta });
  },
};

/** Where reported errors are also kept (the super admin's School health, main/monitoring). Set once at start; tests leave it unset. */
type ErrorSink = (err: unknown, context?: Record<string, unknown>) => void;
let errorSink: ErrorSink | null = null;
export function setErrorSink(sink: ErrorSink | null) {
  errorSink = sink;
}

export function reportError(err: unknown, context?: Record<string, unknown>) {
  logger.error("unhandled_error", err, context);
  // Keeping it must never break the caller, nor report itself again (the sink logs its own failures with logger.error only).
  try {
    errorSink?.(err, context);
  } catch (sinkErr) {
    logger.error("error_sink_failed", sinkErr);
  }
}
