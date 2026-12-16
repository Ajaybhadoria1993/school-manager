import type { mongo } from "mongoose";

type Db = mongo.Db;

/**
 * Which copy of the product this server is: a developer's computer, the test server or the live one (docs/test-server.md).
 * Every database is marked with it on first use, and a server refuses a database that carries another mark, so a wrong
 * connection string stops the server instead of writing into another copy's data.
 */
export type AppEnvironment = "local" | "test" | "production";

export const MARK_COLLECTION = "appenvironment";
const MARK_ID = "environment";

interface Mark {
  _id: string;
  env: AppEnvironment;
  markedAt: Date;
}

/** APP_ENV, or, when it is not set, "production" for a production build and "local" for development and tests. */
export function readAppEnvironment(value: string | undefined, isProduction: boolean): AppEnvironment {
  const name = (value ?? "").trim();
  if (!name) return isProduction ? "production" : "local";
  if (name === "local" || name === "test" || name === "production") return name;
  throw new Error(`APP_ENV must be "local", "test" or "production" (it is "${name}")`);
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

/** The host names of a MongoDB connection string, without credentials and ports. */
function hostsOf(uri: string): string[] {
  const authority = uri.replace(/^mongodb(\+srv)?:\/\//i, "").split(/[/?]/)[0] ?? "";
  return authority
    .slice(authority.lastIndexOf("@") + 1)
    .split(",")
    .map((host) => host.replace(/:\d+$/, "").toLowerCase());
}

/** A developer's computer only ever talks to the database on that computer. Checked before anything is connected. */
export function assertDatabaseAddress(uri: string, appEnv: AppEnvironment): void {
  if (appEnv !== "local") return;
  if (/^mongodb:\/\//i.test(uri) && hostsOf(uri).every((host) => LOOPBACK.has(host))) return;
  throw new Error("APP_ENV is local, so MONGODB_URI must point to this computer (127.0.0.1 or localhost). Refusing to connect.");
}

async function holdsData(db: Db): Promise<boolean> {
  const collections = await db.listCollections({}, { nameOnly: true }).toArray();
  for (const { name } of collections) {
    if (name.startsWith("system.") || name === MARK_COLLECTION) continue;
    if (await db.collection(name).findOne({}, { projection: { _id: 1 } })) return true;
  }
  return false;
}

function wrongDatabase(db: Db, mark: AppEnvironment, appEnv: AppEnvironment): Error {
  return new Error(`Database "${db.databaseName}" belongs to the ${mark} server, but this server is ${appEnv}. Refusing to use it.`);
}

/**
 * Checks the database's mark, or puts this server's mark on a database that has none. The test server marks only an empty
 * database: one that already holds data and no mark may be the live one. The live and local databases had data before marks.
 */
export async function claimDatabase(db: Db, appEnv: AppEnvironment): Promise<void> {
  const marks = db.collection<Mark>(MARK_COLLECTION);
  const found = await marks.findOne({ _id: MARK_ID });
  if (found) {
    if (found.env !== appEnv) throw wrongDatabase(db, found.env, appEnv);
    return;
  }
  if (appEnv === "test" && (await holdsData(db))) {
    throw new Error(`Database "${db.databaseName}" already holds data and has no mark. The test server only starts on an empty database.`);
  }
  await marks.updateOne({ _id: MARK_ID }, { $setOnInsert: { env: appEnv, markedAt: new Date() } }, { upsert: true });
  // Two servers starting at the same moment: the first mark stays, and the other server is refused here.
  const settled = await marks.findOne({ _id: MARK_ID });
  if (settled && settled.env !== appEnv) throw wrongDatabase(db, settled.env, appEnv);
}
