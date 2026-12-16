import { readFileSync } from "fs";
import path from "path";
import mongoose from "mongoose";
import { afterEach, describe, expect, it } from "vitest";
import { assertDatabaseAddress, claimDatabase, MARK_COLLECTION, readAppEnvironment } from "../appEnvironment";

// A database of its own, so nothing else in the test database counts as "data".
const db = () => mongoose.connection.useDb("school_erp_test_mark").db!;

afterEach(async () => {
  await db().dropDatabase();
});

const marked = async () => (await db().collection(MARK_COLLECTION).findOne({}))?.env;

describe("which copy this server is", () => {
  it("is APP_ENV, or follows the build when it is not set", () => {
    expect(readAppEnvironment("test", true)).toBe("test");
    expect(readAppEnvironment(undefined, true)).toBe("production");
    expect(readAppEnvironment("", false)).toBe("local");
    expect(() => readAppEnvironment("prod", true)).toThrow(/APP_ENV/);
  });

  it("lets a developer's computer talk only to its own database", () => {
    for (const uri of ["mongodb://127.0.0.1:27017/school_erp_dev", "mongodb://me:p%40ss@localhost/x", "mongodb://[::1]:27017/x"]) {
      expect(() => assertDatabaseAddress(uri, "local")).not.toThrow();
    }
    for (const uri of [
      "mongodb://school_app:secret@mongo:27017/school_erp",
      "mongodb+srv://me:secret@cluster.example.net/school_erp",
      "mongodb://localhost:27017,db.example.net:27017/x",
      "mongodb://localhost@db.example.net/x",
    ]) {
      expect(() => assertDatabaseAddress(uri, "local")).toThrow(/this computer/);
    }
    expect(() => assertDatabaseAddress("mongodb://school_app:secret@mongo:27017/school_erp", "production")).not.toThrow();
  });
});

describe("the database's mark", () => {
  it("is put on an empty database and then keeps the other servers out", async () => {
    await claimDatabase(db(), "test");
    expect(await marked()).toBe("test");
    await db().collection("users").insertOne({ name: "x" });
    await claimDatabase(db(), "test"); // the next start of the same server
    await expect(claimDatabase(db(), "production")).rejects.toThrow(/belongs to the test server/);
    await expect(claimDatabase(db(), "local")).rejects.toThrow(/belongs to the test server/);
    expect(await marked()).toBe("test");
  });

  it("keeps the test server away from the live database", async () => {
    await db().collection("users").insertOne({ name: "a real school" });
    await claimDatabase(db(), "production"); // the live database had data before there were marks
    await expect(claimDatabase(db(), "test")).rejects.toThrow(/belongs to the production server/);
  });

  it("is not put by the test server on a database that holds data and no mark", async () => {
    await db().collection("users").insertOne({ name: "a real school" });
    await expect(claimDatabase(db(), "test")).rejects.toThrow(/only starts on an empty database/);
    expect(await marked()).toBeUndefined();
  });
});

describe("the test server's files", () => {
  const deploy = (name: string) =>
    readFileSync(path.resolve(__dirname, "../../../../deploy", name), "utf8")
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");

  it("name nothing of the live server's database, data or secrets", () => {
    const staging = deploy("docker-compose.staging.yml");
    expect(staging).not.toContain("educentrex_mongo_data");
    expect(staging).not.toContain("educentrex_caddy");
    expect(staging).not.toMatch(/school_erp(?!_staging)/);
    expect(staging).not.toMatch(/\$\{(MONGO_(ROOT|APP)_PASSWORD|JWT_SECRET|REFRESH_TOKEN_SECRET)\b/);
    expect(staging).not.toMatch(/WHATSAPP|SMTP|BREVO|FIREBASE/);
    expect(staging).toContain("APP_ENV: test");
  });

  it("only share the web containers between the two servers", () => {
    expect(deploy("docker-compose.coolify.yml")).toContain("APP_ENV: production");
    for (const file of ["docker-compose.staging.yml", "docker-compose.coolify.yml"]) {
      // One service of each file joins "edge", the web one.
      expect(deploy(file).match(/^      - edge$/gm)).toHaveLength(1);
    }
  });
});
