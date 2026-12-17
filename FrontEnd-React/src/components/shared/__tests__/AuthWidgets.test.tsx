import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, waitFor } from "@testing-library/react";
import { GoogleButton } from "../GoogleButton";
import { Turnstile } from "../Turnstile";

// jsdom loads no outside scripts and has no sizes: both are stood in for.
vi.mock("../../../utils/loadScript", () => ({ loadScript: () => Promise.resolve() }));

let boxWidth = 0;
let resize: () => void = () => {};
const drawn: number[] = [];

beforeEach(() => {
  drawn.length = 0;
  vi.stubEnv("VITE_GOOGLE_CLIENT_ID", "test-client");
  vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "test-site");
  vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => boxWidth);
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(changed: () => void) {
        resize = changed;
      }
      observe() {
        resize();
      }
      disconnect() {}
    }
  );
  window.google = {
    accounts: { id: { initialize: () => {}, renderButton: (_box: HTMLElement, options: { width: number }) => drawn.push(options.width) } },
  } as unknown as typeof window.google;
  window.turnstile = { render: () => "widget", remove: () => {} };
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete (window as { google?: unknown }).google;
  delete window.turnstile;
});

describe("The captcha on a narrow screen (Cloudflare's box is never under 300 pixels wide)", () => {
  const widget = (container: HTMLElement) => container.firstElementChild!.firstElementChild as HTMLElement;

  it("is shown smaller in a narrower form, so it stays inside", () => {
    boxWidth = 270;
    const { container } = render(<Turnstile onToken={() => {}} />);
    expect(widget(container).style.zoom).toBe("0.9");
  });

  it("keeps its own size where there is room, also after the window is widened", () => {
    boxWidth = 270;
    const { container } = render(<Turnstile onToken={() => {}} />);
    boxWidth = 360;
    act(() => resize());
    expect(widget(container).style.zoom).toBe("");
  });
});

describe("Google's button follows the width of the form (Google draws it at a fixed width)", () => {
  it("is drawn again when the window changes the form's width, and not when it does not", async () => {
    boxWidth = 370;
    render(<GoogleButton text="signin_with" onCredential={() => {}} />);
    await waitFor(() => expect(drawn).toEqual([370]));

    act(() => resize());
    expect(drawn).toEqual([370]);

    boxWidth = 280;
    act(() => resize());
    expect(drawn).toEqual([370, 280]);
  });
});
