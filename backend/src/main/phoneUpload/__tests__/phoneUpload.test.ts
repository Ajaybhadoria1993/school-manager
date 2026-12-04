import { describe, it, expect, beforeEach } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { auth } from "../../../test/timetable";
import { PhoneUpload } from "../models/PhoneUpload";
import { ALL_TENANTS } from "../../tenants/plugins/tenantScope";

/**
 * "Scan from phone" (2026-12-04): the computer asks for a one-time link and shows it as a QR code; the phone that scans it sends one picture
 * without signing in; only the person who asked can collect it.
 */

const api = "/api/v1/phone-uploads";
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page of the notebook")]);
const start = (token: string) => request(app).post(api).set(auth(token));
const look = (link: string) => request(app).get(`${api}/phone`).set("X-Upload-Link", link);
const send = (link: string, bytes: Buffer = jpeg) => request(app).post(`${api}/phone`).set("X-Upload-Link", link).attach("file", bytes, "page.jpg");

beforeEach(async () => {
  await seedSuperAdmin();
});

describe("scan from phone", () => {
  it("the phone sends one picture with the link alone, and the person who asked collects it", async () => {
    const s = await classroomSchool();
    const made = await start(s.tokens.meena);
    expect(made.status).toBe(201);
    const { id, link, expiresInSeconds } = made.body.data;
    expect(link).toMatch(/^[a-f0-9]{64}$/);
    expect(expiresInSeconds).toBe(600);
    expect((await request(app).get(`${api}/${id}`).set(auth(s.tokens.meena))).body.data).toMatchObject({ status: "waiting", file: null });

    expect((await look(link)).body.data).toMatchObject({ status: "waiting", schoolName: "Sunrise Public School" });
    expect((await send(link)).status).toBe(200);

    expect((await request(app).get(`${api}/${id}`).set(auth(s.tokens.meena))).body.data).toMatchObject({ status: "uploaded", file: { name: "page.jpg", contentType: "image/jpeg", size: jpeg.length } });
    const got = await request(app).get(`${api}/${id}/file`).set(auth(s.tokens.meena)).buffer(true);
    expect(Buffer.from(got.body)).toEqual(jpeg);

    // Used up: the same code takes nothing more.
    const again = await send(link);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("PHONE_LINK_USED");
  });

  it("is only its owner's, and is dead once closed, expired or never made", async () => {
    const s = await classroomSchool();
    const { id, link } = (await start(s.tokens.meena)).body.data;
    expect((await request(app).get(`${api}/${id}`).set(auth(s.tokens.dev))).status).toBe(404);
    expect((await request(app).get(`${api}/${id}/file`).set(auth(s.token))).status).toBe(404);

    expect((await request(app).delete(`${api}/${id}`).set(auth(s.tokens.meena))).status).toBe(200);
    expect((await send(link)).body.code).toBe("PHONE_LINK_GONE");

    const late = (await start(s.tokens.meena)).body.data;
    await PhoneUpload.updateOne({ _id: late.id }, { $set: { expiresAt: new Date(Date.now() - 1000) } }).setOptions(ALL_TENANTS);
    expect((await look(late.link)).status).toBe(404);
    expect((await send(late.link)).status).toBe(404);
    expect((await look("0".repeat(64))).status).toBe(404);
  });

  it("takes only a picture or a PDF, and a refused one leaves the code usable", async () => {
    const s = await classroomSchool();
    const { link } = (await start(s.tokens.meena)).body.data;
    const bad = await send(link, Buffer.from("not a picture"));
    expect(bad.status).toBe(400);
    expect(bad.body.code).toBe("DIARY_FILE_TYPE");
    expect((await send(link)).status).toBe(200);
  });

  it("needs a signed-in person who may write class work", async () => {
    const s = await classroomSchool();
    expect((await request(app).post(api)).status).toBe(401);
    expect((await start(s.tokens.ravi)).status).toBe(403);
  });
});
