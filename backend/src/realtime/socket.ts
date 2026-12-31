import type { Server as HttpServer } from "http";
import { isValidObjectId } from "mongoose";
import { Server, type Socket } from "socket.io";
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
 *    would be (no token, a bad or old one, a closed account, a suspended or unapproved school, except that an unapproved school's
 *    administrator has a line, for the platform team's answer); the refusal's message is the error code
 *    (TOKEN_MISSING, TOKEN_INVALID, ACCOUNT_DISABLED, ...), so the app knows to refresh its token and come back.
 *  - Each socket joins its person's own room, `user:<id>`: whatever is sent to a person reaches every tab they have open, and nobody
 *    else's, in any school.
 *  - It also joins its school's room (all mediums of a school are one), or the platform's for the super admin, where "something changed"
 *    is said (realtime/dataChanges.ts). That names a module and carries no data. Parents (the app) are not in it.
 *  - The token is checked once at the handshake, so a line that is already open is looked at again every RECHECK_MS (`recheckSockets`):
 *    one whose person was switched off, whose school was suspended, whose parent has no child at school now, or whose session was signed
 *    out is closed. The close carries no event: the app does not reconnect on a close from the server, and its next request is refused
 *    with the real reason (ACCOUNT_DISABLED, TENANT_INACTIVE, ...). Suspending a school signs its people out at once (`signOutNow`).
 *  - The server only pushes; the browser never sends anything that is acted on. Everything a push says is also kept in MongoDB and read
 *    with GET /notifications, so a closed tab misses nothing.
 *
 * One API process holds the sockets it accepted. Running more than one (several instances behind a load balancer) needs the Socket.IO
 * Redis adapter so a push reaches sockets held by the other processes too.
 */
let io: Server | null = null;
let rechecking: ReturnType<typeof setInterval> | null = null;

/** How long an open line may outlive the end of its session. */
const RECHECK_MS = 60_000;
/** How many different sign-ins are looked up at the same moment: the database is asked three or four things for each. */
const RECHECK_AT_ONCE = 25;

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

/**
 * Who a line belongs to: as a request with this token would be, and also the administrator of a school that is not approved yet. Their
 * setup and waiting screens work by request, so they hear the platform team's answer at once. Nobody else of such a school has a line.
 */
async function lineUser(token: string | null, options?: { ignoreExpiry?: boolean }) {
  try {
    return await userFromToken(token, true, options);
  } catch (err) {
    if (!(err instanceof ApiError) || err.code !== "TENANT_NOT_APPROVED") throw err;
    const user = await userFromToken(token, false, options);
    if (user.role !== "school_admin") throw err;
    return user;
  }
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
      const user = await lineUser(typeof token === "string" ? token : null);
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
    // read when the socket connects, and again at every re-check (`dropVehicleWatchers`): one taken away leaves the room within a minute.
    // One given later is met when the tab next reconnects.
    mayWatchVehicles(user)
      .then((may) => may && void socket.join(trackingRoomOf(user.tenantId!)))
      .catch((err) => logger.warn("Socket tracking right not read", { error: err instanceof Error ? err.message : String(err) }));
  });

  rechecking = setInterval(() => void recheckSockets(), RECHECK_MS);
  rechecking.unref();
  return io;
}

/**
 * Looks again at every open line, once. The ones whose session is over are closed; a database that cannot answer closes nothing. Tabs of
 * one person share a sign-in, so each sign-in is looked up once. Run by a timer; the tests call it themselves.
 */
export async function recheckSockets(): Promise<void> {
  if (!io) return;
  const byToken = new Map<string, Socket[]>();
  for (const socket of io.sockets.sockets.values()) {
    const token = (socket.handshake.auth as { token?: unknown } | undefined)?.token;
    if (typeof token !== "string") {
      socket.disconnect(true);
      continue;
    }
    byToken.set(token, [...(byToken.get(token) ?? []), socket]);
  }
  const tokens = [...byToken.keys()];
  for (let from = 0; from < tokens.length; from += RECHECK_AT_ONCE) {
    await Promise.all(
      tokens.slice(from, from + RECHECK_AT_ONCE).map(async (token) => {
        try {
          // The access token the line signed in with has probably run out; what is asked is whether the session is still open.
          await lineUser(token, { ignoreExpiry: true });
        } catch (err) {
          if (err instanceof ApiError) for (const socket of byToken.get(token) ?? []) socket.disconnect(true);
          else logger.warn("Socket re-check failed", { error: err instanceof Error ? err.message : String(err) });
          return;
        }
        await dropVehicleWatchers(byToken.get(token) ?? []);
      })
    );
  }
}

/**
 * The right to watch the vehicles is read when a line connects, and a school may take it away later (Permissions). A line of one person
 * (their tabs share it) that is in the vehicles' room and may not be any more leaves that room; the line itself stays open, as it carries
 * everything else. A database that cannot answer changes nothing.
 */
async function dropVehicleWatchers(sockets: Socket[]): Promise<void> {
  const user = sockets[0]?.data.user as { userId: string; role: string; tenantId: string | null } | undefined;
  if (!user?.tenantId) return;
  const room = trackingRoomOf(user.tenantId);
  const inRoom = sockets.filter((socket) => socket.rooms.has(room));
  if (inRoom.length === 0) return;
  try {
    if (await mayWatchVehicles(user)) return;
    for (const socket of inRoom) void socket.leave(room);
  } catch (err) {
    logger.warn("Socket tracking right re-check failed", { error: err instanceof Error ? err.message : String(err) });
  }
}

export async function stopRealtime(): Promise<void> {
  if (rechecking) clearInterval(rechecking);
  rechecking = null;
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
 * Signed out this moment: a login that was switched off (a teacher or a staff member who left) or reset by the school, or a school that was
 * suspended (ReviewService.suspend). Every open tab and app of theirs is told why, so it goes to the sign-in page at once instead of at its
 * next request, and its line is closed.
 */
export function signOutNow(userId: string, reason: "disabled" | "reset" | "suspended" = "disabled"): void {
  io?.to(roomOf(userId)).emit("session:ended", { reason });
  io?.in(roomOf(userId)).disconnectSockets(true);
}

/** Sends an event to every open socket of the school's people who may watch the vehicles. Does nothing when no socket server runs. */
export function pushToTracking(tenantId: string, event: string, payload: unknown): void {
  io?.to(trackingRoomOf(tenantId)).emit(event, payload);
}

/** Tells the open screens that a module's data changed (realtime/dataChanges.ts). Never fails the work that caused it. */
export function publishChange(change: { tenantId: string | null; platform?: boolean; area: string; also?: string; by?: string | null }): void {
  if (!io) return;
  const signal = { areas: change.also ? [change.area, change.also] : [change.area], by: change.by ?? null };
  if (change.platform) io.to(PLATFORM_ROOM).emit("data:changed", signal);
  if (!change.tenantId || !isValidObjectId(change.tenantId)) return;
  rootOf(change.tenantId)
    .then((root) => io?.to(schoolRoomOf(root)).emit("data:changed", signal))
    .catch((err) => logger.warn("Change not announced", { area: change.area, error: err instanceof Error ? err.message : String(err) }));
}
