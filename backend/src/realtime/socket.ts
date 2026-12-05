import type { Server as HttpServer } from "http";
import { isValidObjectId } from "mongoose";
import { Server } from "socket.io";
import { env } from "../config/env";
import { userFromToken } from "../middleware/auth";
import { FULL_ACCESS_ROLES } from "../main/permissions/constants";
import { PermissionService } from "../main/permissions/services/permission.service";
import { Tenant } from "../main/tenants/models/Tenant";
import { ApiError } from "../utils/ApiError";
import { logger } from "../utils/logger";

/**
 * The live line to the browser (docs/notifications.md): a Socket.IO server on the API's own port, at /socket.io.
 *
 *  - A socket signs in with the access token in its handshake (`auth: { token }`) and is refused exactly when a request with that token
 *    would be (no token, a bad or old one, a closed account, a suspended or unapproved school); the refusal's message is the error code
 *    (TOKEN_MISSING, TOKEN_INVALID, ACCOUNT_DISABLED, ...), so the app knows to refresh its token and come back.
 *  - Each socket joins its person's own room, `user:<id>`: whatever is sent to a person reaches every tab they have open, and nobody
 *    else's, in any school.
 *  - It also joins its school's room (all mediums of a school are one), or the platform's for the super admin, where "something changed"
 *    is said (realtime/dataChanges.ts). That names a module and carries no data. Parents (the app) are not in it.
 *  - The server only pushes; the browser never sends anything that is acted on. Everything a push says is also kept in MongoDB and read
 *    with GET /notifications, so a closed tab misses nothing.
 *
 * One API process holds the sockets it accepted. Running more than one (several instances behind a load balancer) needs the Socket.IO
 * Redis adapter so a push reaches sockets held by the other processes too.
 */
let io: Server | null = null;

const roomOf = (userId: string) => `user:${userId}`;
const trackingRoomOf = (tenantId: string) => `tenant:${tenantId}:tracking`;

const PLATFORM_ROOM = "platform";
const schoolRoomOf = (rootTenantId: string) => `school:${rootTenantId}`;

// A medium never moves to another school, so what was found once stays true.
const roots = new Map<string, string>();

/** The school a tenant belongs to: itself, or for a medium the main one. */
async function rootOf(tenantId: string): Promise<string> {
  let root = roots.get(tenantId);
  if (!root) {
    const tenant = await Tenant.findById(tenantId).select("parentTenantId").lean();
    root = tenant?.parentTenantId?.toString() ?? tenantId;
    if (tenant) roots.set(tenantId, root);
  }
  return root;
}

/**
 * Who may watch the school's vehicles live: whoever may see Transport on the whole school (transport.view: the same rule as
 * requireSchoolPermission; a teacher or a parent only through a staff role), the school admin and the principal always.
 */
async function mayWatchVehicles(user: { userId: string; role: string; tenantId: string | null }): Promise<boolean> {
  if (!user.tenantId) return false;
  if (FULL_ACCESS_ROLES.includes(user.role)) return true;
  return (await PermissionService.accessOf(user)).schoolPermissions.includes("transport.view");
}

export function startRealtime(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    path: "/socket.io",
    cors: { origin: env.clientUrls },
    serveClient: false,
  });

  io.use(async (socket, next) => {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    try {
      const user = await userFromToken(typeof token === "string" ? token : null, true);
      socket.data.user = user;
      // Found before the connection opens, so a change made right after it is not missed.
      socket.data.changesRoom = user.role === "parent" ? null : user.tenantId ? schoolRoomOf(await rootOf(user.tenantId)) : PLATFORM_ROOM;
      next();
    } catch (err) {
      // A refusal says why; anything else (the database away) is UNAVAILABLE, which the app simply tries again later.
      if (err instanceof ApiError) return next(new Error(err.code ?? "UNAUTHORIZED"));
      logger.warn("Socket sign-in failed", { error: err instanceof Error ? err.message : String(err) });
      next(new Error("UNAVAILABLE"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user as { userId: string; role: string; tenantId: string | null };
    void socket.join(roomOf(user.userId));
    const changesRoom = socket.data.changesRoom as string | null;
    if (changesRoom) void socket.join(changesRoom);
    // The live map: the vehicles' positions go to the people of the SAME school who may see Transport, and to nobody else. The right is
    // read when the socket connects, so a change in Permissions reaches a tab that is already open when it next reconnects.
    mayWatchVehicles(user)
      .then((may) => may && void socket.join(trackingRoomOf(user.tenantId!)))
      .catch((err) => logger.warn("Socket tracking right not read", { error: err instanceof Error ? err.message : String(err) }));
  });

  return io;
}

export async function stopRealtime(): Promise<void> {
  if (!io) return;
  const closing = io;
  io = null;
  await closing.close();
}

/** Sends an event to every open socket of this person. Does nothing when no socket server runs (the tests, a script). */
export function pushTo(userId: string, event: string, payload: unknown): void {
  io?.to(roomOf(userId)).emit(event, payload);
}

/**
 * A login that was just switched off (a teacher or a staff member who left) or reset by the school: every open tab of theirs is told why, so it
 * goes to the sign-in page at once instead of at its next request, and its line is closed.
 */
export function signOutNow(userId: string, reason: "disabled" | "reset" = "disabled"): void {
  io?.to(roomOf(userId)).emit("session:ended", { reason });
  io?.in(roomOf(userId)).disconnectSockets(true);
}

/** Sends an event to every open socket of the school's people who may watch the vehicles. Does nothing when no socket server runs. */
export function pushToTracking(tenantId: string, event: string, payload: unknown): void {
  io?.to(trackingRoomOf(tenantId)).emit(event, payload);
}

/** Tells the open screens that a module's data changed (realtime/dataChanges.ts). Never fails the work that caused it. */
export function publishChange(change: { tenantId: string | null; platform?: boolean; area: string; by?: string | null }): void {
  if (!io) return;
  const signal = { areas: [change.area], by: change.by ?? null };
  if (change.platform) io.to(PLATFORM_ROOM).emit("data:changed", signal);
  if (!change.tenantId || !isValidObjectId(change.tenantId)) return;
  rootOf(change.tenantId)
    .then((root) => io?.to(schoolRoomOf(root)).emit("data:changed", signal))
    .catch((err) => logger.warn("Change not announced", { area: change.area, error: err instanceof Error ? err.message : String(err) }));
}
