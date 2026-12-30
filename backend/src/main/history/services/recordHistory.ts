import type { NextFunction, Request, Response } from "express";
import { isQuietSave } from "../../../realtime/dataChanges";
import { saveContext, type SaveStore } from "../plugins/trackChanges";
import { HistoryService } from "./history.service";

type Data = Record<string, unknown>;

/**
 * Mounted once in front of every route (app.ts), beside the live screens' signal and the bell, so a new module's saves are kept without
 * doing anything (docs/history.md). Kept: a save that succeeded, by a signed-in person of a school (a parent from the app too). Not kept:
 * reads, a refused save, the platform's own work, and the quiet modules (sign-in, one's bell, chat, a photo on its way).
 */
export function recordHistory(req: Request, res: Response, next: NextFunction): void {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
  // Read now: the routers further in rewrite req.path.
  const path = req.path.replace(/\/+$/, "");
  if (isQuietSave(path)) return next();

  // Opened for this save: trackChanges notes every school record it changes, before and after.
  const store: SaveStore = { open: true, changes: [], looked: 0 };
  const json = res.json.bind(res);
  let sent: Data = {};
  let said: string | null = null;
  res.json = (answer: unknown) => {
    const { data, message } = (answer ?? {}) as { data?: unknown; message?: unknown };
    said = typeof message === "string" ? message : null;
    sent = data && typeof data === "object" && !Array.isArray(data) ? (data as Data) : {};
    return json(answer);
  };
  // Before "finish", like the bell: a test that reads the log right after the answer finds it with HistoryService.idle().
  const end = res.end.bind(res);
  res.end = ((...args: Parameters<typeof end>) => {
    const user = req.user;
    // Closed first: what runs after the answer (the bell) is not this save.
    store.open = false;
    if (res.statusCode < 300 && user?.tenantId) {
      HistoryService.later({ tenantId: user.tenantId, userId: user.userId, method: req.method, path, body: (req.body ?? {}) as Data, data: sent, said, changes: store.changes });
    }
    return end(...args);
  }) as typeof res.end;
  saveContext.run(store, next);
}
