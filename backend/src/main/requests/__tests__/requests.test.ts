import { beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import app from "../../../app";
import { seedSuperAdmin } from "../../../seed/superAdmin.seed";
import { classroomSchool } from "../../../test/classroom";
import { addColleague } from "../../../test/schools";
import { auth } from "../../../test/timetable";
import { NotificationService } from "../../notifications/services/notification.service";
import { todayInIndia } from "../../students/schemas/students.schemas";

/**
 * Change requests (2026-12-08, the owner): what is given once (a document's front or back, a resume, a CW/HW photo) is neither replaced nor
 * deleted again, except by the school admin, or through a request with a reason the admin accepts, which allows that one change once. The admin
 * sees every request, the newest on top, with who asked and what it is about; the admin may let the principal answer them too.
 */
const API = "/api/v1";
const PDF = Buffer.from("%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF");
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("a page")]);

let s: Awaited<ReturnType<typeof classroomSchool>>;
let desk: string;

const upload = (token: string, studentId: string, key: string, file: Buffer = PDF, side?: "back") =>
  request(app).put(`${API}/students/${studentId}/files/${key}${side ? "?side=back" : ""}`).set(auth(token)).attach("document", file, "scan.pdf");
const ask = (token: string, body: object) => request(app).post(`${API}/requests`).set(auth(token)).send({ reason: "Uploaded the wrong page", ...body });
const decide = (token: string, id: string, approve = true, note?: string) => request(app).post(`${API}/requests/${id}/decide`).set(auth(token)).send({ approve, ...(note ? { note } : {}) });
const list = async (token: string, status = "pending") => request(app).get(`${API}/requests?status=${status}`).set(auth(token));

beforeEach(async () => {
  await seedSuperAdmin();
  s = await classroomSchool();
  desk = await addColleague(s.tenantId, "receptionist");
});

describe("a student's document: front and back, locked once given", () => {
  it("takes an optional back side beside the front; the profile shows both, each opens as it was given", async () => {
    expect((await upload(desk, s.asha.id, "aadhaarCard")).status).toBe(200);
    const back = await upload(desk, s.asha.id, "aadhaarCard", PNG, "back");
    expect(back.status, JSON.stringify(back.body)).toBe(200);
    const aadhaar = back.body.data.documents.find((d: { key: string }) => d.key === "aadhaarCard");
    expect(aadhaar.file).toMatchObject({ contentType: "application/pdf" });
    expect(aadhaar.back).toMatchObject({ contentType: "image/png", size: PNG.length });
    expect(back.body.data.documents.find((d: { key: string }) => d.key === "birthCertificate")).toMatchObject({ file: null, back: null });
    const got = await request(app).get(`${API}/students/${s.asha.id}/files/aadhaarCard?side=back`).set(auth(s.token)).buffer(true);
    expect(got.headers["content-type"]).toContain("image/png");
  });

  it("is not replaced or deleted by anyone but the admin without an accepted request; the request allows one change", async () => {
    await upload(desk, s.asha.id, "aadhaarCard");
    const again = await upload(desk, s.asha.id, "aadhaarCard", PNG);
    expect(again.status).toBe(409);
    expect(again.body.code).toBe("CHANGE_NEEDS_REQUEST");

    const asked = await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.data).toMatchObject({ status: "pending", title: "Student's Aadhaar card of Asha Verma", reason: "Uploaded the wrong page", requestedBy: { role: "receptionist" } });
    expect(asked.body.data.detail).toContain("Class 5");
    // The back side is its own thing: a request for the front does not open it.
    await upload(desk, s.asha.id, "aadhaarCard", PNG, "back");
    expect((await upload(desk, s.asha.id, "aadhaarCard", PDF, "back")).body.code).toBe("CHANGE_NEEDS_REQUEST");

    expect((await decide(s.token, asked.body.data.id, true, "Go ahead")).body.data).toMatchObject({ status: "approved", note: "Go ahead" });
    expect((await upload(desk, s.asha.id, "aadhaarCard", PNG)).status).toBe(200);
    expect((await upload(desk, s.asha.id, "aadhaarCard", PDF)).body.code).toBe("CHANGE_NEEDS_REQUEST");
  });

  it("the admin replaces and deletes freely and needs no request", async () => {
    await upload(desk, s.asha.id, "aadhaarCard");
    expect((await upload(s.token, s.asha.id, "aadhaarCard", PNG)).status).toBe(200);
    expect((await request(app).delete(`${API}/students/${s.asha.id}/files/aadhaarCard`).set(auth(s.token))).status).toBe(200);
    await upload(desk, s.asha.id, "aadhaarCard");
    expect((await ask(s.token, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" })).body.code).toBe("NO_REQUEST_NEEDED");
  });

  it("a request needs a reason and something given to change", async () => {
    const nothing = await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" });
    expect(nothing.status).toBe(409);
    expect(nothing.body.code).toBe("NOTHING_TO_CHANGE");
    await upload(desk, s.asha.id, "aadhaarCard");
    const noReason = await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard", reason: " " });
    expect(noReason.status).toBe(400);
    expect(noReason.body.details[0].path).toBe("reason");
    expect((await ask(desk, { kind: "student_document", targetId: s.kabir.id, part: "nope" })).status).toBe(404);
  });
});

describe("the admin's Requests", () => {
  it("lists them newest first with who asked, and tells the admin by the bell; the person hears the answer", async () => {
    await upload(desk, s.asha.id, "aadhaarCard");
    await upload(desk, s.kabir.id, "birthCertificate");
    const first = (await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" })).body.data;
    const second = (await ask(desk, { kind: "student_document", targetId: s.kabir.id, part: "birthCertificate", reason: "Blurred photo" })).body.data;
    const pending = (await list(s.token)).body.data;
    expect(pending.pending).toBe(2);
    expect(pending.items.map((r: { id: string }) => r.id)).toEqual([second.id, first.id]);
    expect(pending.items[0]).toMatchObject({ title: "Birth certificate of Kabir Rao", reason: "Blurred photo", requestedBy: { name: expect.any(String), role: "receptionist" } });

    await decide(s.token, first.id, false, "The file is right");
    expect((await list(s.token)).body.data.items.map((r: { id: string }) => r.id)).toEqual([second.id]);
    expect((await list(s.token, "all")).body.data.items.map((r: { status: string }) => r.status)).toEqual(["pending", "declined"]);
    expect((await decide(s.token, first.id)).body.code).toBe("REQUEST_DECIDED");

    await NotificationService.idle();
    const bell = (await request(app).get(`${API}/notifications`).set(auth(s.token))).body.data.items;
    expect(bell.some((n: { kind: string; link: string }) => n.kind === "request.sent" && n.link === "/requests")).toBe(true);
    const deskBell = (await request(app).get(`${API}/notifications`).set(auth(desk))).body.data.items;
    expect(deskBell[0]).toMatchObject({ kind: "request.decided", title: "Declined: Student's Aadhaar card of Asha Verma", body: "The file is right" });
  });

  it("is only the admin's, until the admin lets the principal answer them too", async () => {
    const principal = await addColleague(s.tenantId, "principal");
    expect((await list(desk)).status).toBe(403);
    expect((await list(principal)).status).toBe(403);
    expect((await request(app).get(`${API}/auth/me`).set(auth(principal))).body.data.user.decidesRequests).toBeUndefined();
    expect((await request(app).get(`${API}/auth/me`).set(auth(s.token))).body.data.user.decidesRequests).toBe(true);
    // Only the admin chooses.
    expect((await request(app).put(`${API}/requests/settings`).set(auth(principal)).send({ principalMayDecide: true })).status).toBe(403);
    expect((await request(app).put(`${API}/requests/settings`).set(auth(s.token)).send({ principalMayDecide: true })).status).toBe(200);
    expect((await request(app).get(`${API}/requests/settings`).set(auth(principal))).body.data).toEqual({ principalMayDecide: true });
    expect((await list(principal)).status).toBe(200);
    expect((await request(app).get(`${API}/auth/me`).set(auth(principal))).body.data.user.decidesRequests).toBe(true);
    await upload(desk, s.asha.id, "aadhaarCard");
    const asked = (await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" })).body.data;
    expect((await decide(principal, asked.id)).body.data.decidedBy).toMatchObject({ id: expect.any(String) });
  });

  it("a person sees their own requests, and a parent asks nothing", async () => {
    await upload(desk, s.asha.id, "aadhaarCard");
    await ask(desk, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" });
    expect((await request(app).get(`${API}/requests/mine`).set(auth(desk))).body.data.items).toHaveLength(1);
    expect((await request(app).get(`${API}/requests/mine`).set(auth(s.tokens.meena))).body.data.items).toHaveLength(0);
    expect((await ask(s.tokens.ravi, { kind: "student_document", targetId: s.asha.id, part: "aadhaarCard" })).status).toBe(403);
  });
});

describe("other things locked once given", () => {
  it("a resume left at the desk", async () => {
    const person = (await request(app).post(`${API}/inquiries/people`).set(auth(desk)).send({ kind: "teacher", name: "Kavita Rao", mobile: "9876500011" })).body.data;
    const put = () => request(app).put(`${API}/inquiries/people/${person.id}/resume`).set(auth(desk)).attach("resume", PDF, "cv.pdf");
    expect((await put()).status).toBe(200);
    expect((await put()).body.code).toBe("CHANGE_NEEDS_REQUEST");
    expect((await request(app).delete(`${API}/inquiries/people/${person.id}/resume`).set(auth(desk))).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const asked = await ask(desk, { kind: "inquiry_resume", targetId: person.id, part: "resume" });
    expect(asked.body.data).toMatchObject({ title: "Resume of Kavita Rao" });
    expect(asked.body.data.detail).toContain("Teacher");
    await decide(s.token, asked.body.data.id);
    expect((await put()).status).toBe(200);
  });

  it("a teacher's own joining document, front and back, and the record its requests are kept against", async () => {
    const mine = (key: string, file = PDF, side?: "back") =>
      request(app).put(`${API}/profile/documents/${key}${side ? "?side=back" : ""}`).set(auth(s.tokens.meena)).attach("document", file, "pan.pdf");
    expect((await mine("panCard")).status).toBe(200);
    expect((await mine("panCard", PNG, "back")).status).toBe(200);
    const listed = (await request(app).get(`${API}/profile/documents`).set(auth(s.tokens.meena))).body.data;
    expect(listed.requestTarget).toBe(s.meena);
    expect(listed.documents.find((d: { key: string }) => d.key === "panCard")).toMatchObject({ file: { contentType: "application/pdf" }, back: { contentType: "image/png" } });
    expect((await mine("panCard", PNG, "back")).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const asked = await ask(s.tokens.meena, { kind: "person_document", targetId: s.meena, part: "panCard:back" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.data).toMatchObject({ title: "PAN card (back side) of Meena Singh", detail: "Teacher" });
    await decide(s.token, asked.body.data.id);
    expect((await mine("panCard", PDF, "back")).status).toBe(200);
    // The school's page answers the same: the admin replaces freely.
    expect((await request(app).put(`${API}/staff/teachers/${s.meena}/documents/panCard`).set(auth(s.token)).attach("document", PNG, "pan.png")).status).toBe(200);
  });

  it("a teacher's resume", async () => {
    const put = () => request(app).put(`${API}/profile/resume`).set(auth(s.tokens.meena)).attach("resume", PDF, "cv.pdf");
    expect((await put()).status).toBe(200);
    expect((await put()).body.code).toBe("CHANGE_NEEDS_REQUEST");
    const info = (await request(app).get(`${API}/profile/resume`).set(auth(s.tokens.meena))).body.data;
    const asked = await ask(s.tokens.meena, { kind: "person_resume", targetId: info.requestTarget, part: "resume" });
    expect(asked.status, JSON.stringify(asked.body)).toBe(201);
    expect(asked.body.data.title).toBe("Resume of Meena Singh");
    await decide(s.token, asked.body.data.id);
    expect((await put()).status).toBe(200);
  });

  it("a CW/HW photo is not taken off without an accepted request", async () => {
    const today = todayInIndia();
    const save = (body: object, photo?: Buffer) => {
      const call = request(app)
        .put(`${API}/classroom/diary`)
        .set(auth(s.tokens.meena))
        .field("data", JSON.stringify({ ...s.a, date: today, subjectId: s.maths, taught: "Fractions", ...body }));
      if (photo) call.attach("homeworkFiles", photo, "hw.jpg");
      return call;
    };
    const saved = await save({}, JPEG);
    expect(saved.status, JSON.stringify(saved.body)).toBe(200);
    const photo = saved.body.data.subjects.find((x: { subjectName: string }) => x.subjectName === "Mathematics").entry.files[0];
    const refused = await save({ removeFileIds: [photo.id] });
    expect(refused.status).toBe(409);
    expect(refused.body.code).toBe("CHANGE_NEEDS_REQUEST");
    const asked = await ask(s.tokens.meena, { kind: "diary_photo", targetId: photo.id, part: "photo" });
    expect(asked.body.data.title).toBe("Homework photo of Mathematics");
    expect(asked.body.data.detail).toContain(today);
    await decide(s.token, asked.body.data.id);
    const removed = await save({ removeFileIds: [photo.id] });
    expect(removed.status).toBe(200);
    expect(removed.body.data.subjects.find((x: { subjectName: string }) => x.subjectName === "Mathematics").entry.files).toHaveLength(0);
  });
});

