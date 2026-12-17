import { afterEach, describe, expect, it, vi } from "vitest";
import { logger } from "../logger";

/** The logs are JSON lines exactly when config/env.ts calls the server production: a NODE_ENV that is missing or mistyped counts as production. */

const was = process.env.NODE_ENV;
afterEach(() => {
  process.env.NODE_ENV = was;
  vi.restoreAllMocks();
});

function lineFor(nodeEnv: string | undefined): string {
  if (nodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = nodeEnv;
  const sink = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  logger.warn("Something happened", { id: 7 });
  return String(sink.mock.calls[0]?.[0] ?? "");
}

describe("the log line", () => {
  it("is JSON when NODE_ENV is production, missing or mistyped", () => {
    for (const mode of ["production", undefined, "prod", "Production"]) {
      expect(JSON.parse(lineFor(mode)), String(mode)).toMatchObject({ level: "warn", message: "Something happened", id: 7 });
    }
  });

  it("is readable text in development", () => {
    expect(lineFor("development")).toBe('[warn] Something happened {"id":7}');
  });

  it("is silent for info and warn in tests, and still says an error", () => {
    expect(lineFor("test")).toBe("");
    process.env.NODE_ENV = "test";
    const sink = vi.spyOn(console, "error").mockImplementation(() => undefined);
    logger.error("Broke", new Error("boom"));
    expect(sink).toHaveBeenCalledTimes(1);
  });
});
