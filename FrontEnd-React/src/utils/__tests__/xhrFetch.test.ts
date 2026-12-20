import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadNow } from "../uploadProgress";

const { xhrFetch } = await vi.importActual<typeof import("../xhrFetch")>("../xhrFetch");

/** Stands in for the browser's XMLHttpRequest; the test says how the upload goes. */
class FakeXhr {
  static last: FakeXhr | undefined;
  upload: { onprogress?: (e: object) => void; onload?: () => void } = {};
  onload?: () => void;
  onerror?: () => void;
  onabort?: () => void;
  status = 0;
  response: unknown = null;
  responseType = "";
  headers: Record<string, string> = {};
  constructor() {
    FakeXhr.last = this;
  }
  open() {}
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  getResponseHeader() {
    return "application/json";
  }
  send() {}
  abort() {
    this.onabort?.();
  }
}

async function start() {
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  FakeXhr.last = undefined;
  const body = new FormData();
  body.append("document", new Blob(["x"]), "a.pdf");
  const answer = xhrFetch(new Request("http://localhost/api", { method: "PUT", body }));
  await vi.waitFor(() => expect(FakeXhr.last).toBeDefined());
  return { answer, xhr: FakeXhr.last! };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("an upload's progress", () => {
  it("goes from 1 to 99 while sending and saving, and is 100 when the server says yes", async () => {
    const { answer, xhr } = await start();
    expect(xhr.headers["content-type"]).toContain("multipart/form-data; boundary=");
    expect(uploadNow()).toEqual({ percent: 1, stage: "sending" });
    xhr.upload.onprogress!({ lengthComputable: true, loaded: 40, total: 100 });
    expect(uploadNow()).toEqual({ percent: 40, stage: "sending" });
    xhr.upload.onload!();
    expect(uploadNow()).toEqual({ percent: 99, stage: "saving" });
    vi.useFakeTimers();
    xhr.status = 200;
    xhr.response = '{"success":true}';
    xhr.onload!();
    expect(uploadNow()).toEqual({ percent: 100, stage: "done" });
    expect((await answer).status).toBe(200);
    vi.advanceTimersByTime(1000);
    expect(uploadNow()).toBeNull();
  });

  it("goes away at once when the upload fails", async () => {
    const { answer, xhr } = await start();
    xhr.onerror!();
    await expect(answer).rejects.toThrow("Failed to fetch");
    expect(uploadNow()).toBeNull();
  });
});
