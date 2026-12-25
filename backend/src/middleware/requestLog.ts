import type { RequestHandler } from "express";
import morgan from "morgan";

/**
 * The server's access log (one line per request). A link to a paper (`/api/v1/shared/<token>`) opens with no sign-in: the token in the
 * address is the key, good for up to 30 days. A log that wrote it would hand that key to everybody who can read the log, so it is written
 * as `/api/v1/shared/:token` (the address and the referrer both).
 */
export function hideLinkToken(url: string): string {
  return url.replace(/(\/shared\/)[^/?#\s"]+/g, "$1:token");
}

morgan.token("safe-url", (req) => hideLinkToken((req as { originalUrl?: string; url?: string }).originalUrl ?? (req as { url?: string }).url ?? "-"));
morgan.token("safe-referrer", (req) => {
  const referrer = req.headers.referer ?? req.headers.referrer;
  return referrer ? hideLinkToken(String(referrer)) : "-";
});

// The same lines as morgan's own "combined" and "dev", with the address and the referrer made safe.
const FORMATS = {
  combined: ':remote-addr - :remote-user [:date[clf]] ":method :safe-url HTTP/:http-version" :status :res[content-length] ":safe-referrer" ":user-agent"',
  dev: ":method :safe-url :status :response-time ms - :res[content-length]",
} as const;

export function requestLog(mode: keyof typeof FORMATS, stream?: { write(line: string): void }): RequestHandler {
  return morgan(FORMATS[mode], stream ? { stream } : undefined);
}
