// A very small driver for the Chrome already on this computer (DevTools protocol over Node's own WebSocket): nothing to install.
import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const APP_URL = process.env.HELP_APP_URL ?? "http://localhost:5174";
const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
/** The demo sign-ins made by backend/guide/seed.ts (a local, made-up school). */
export const PASSWORD = "Demo@Guide1";
export const PEOPLE = {
  admin: "asha@sunrise.example",
  teacher: "meena@sunrise.example",
  reception: "neha@sunrise.example",
  accountant: "vikas@sunrise.example",
  driver: "mohan@sunrise.example",
};

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const WIDTH = 1366;
const HEIGHT = 800;
/** HELP_VISIBLE=1 shows the Chrome window, to watch every step being clicked. */
export const VISIBLE = process.env.HELP_VISIBLE === "1";

export async function openBrowser() {
  const profile = await mkdtemp(join(tmpdir(), "help-shots-"));
  const port = 9300 + Math.floor(Math.random() * 400);
  const child = spawn(CHROME, [...(VISIBLE ? ["--window-size=1400,930", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding"] : ["--headless=new", "--hide-scrollbars"]), `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "about:blank"], { stdio: "ignore" });
  let target;
  for (let i = 0; i < 60 && !target; i += 1) {
    await sleep(250);
    target = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).then((list) => list.find((t) => t.type === "page")).catch(() => null);
  }
  if (!target) throw new Error("Chrome did not start");
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => ((socket.onopen = resolve), (socket.onerror = reject)));
  let id = 0;
  const waiting = new Map();
  let inFlight = 0;
  let lastNetwork = Date.now();
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const call = waiting.get(message.id);
      waiting.delete(message.id);
      return message.error ? call.reject(new Error(message.error.message)) : call.resolve(message.result);
    }
    if (message.method === "Network.requestWillBeSent" && /\/api\//.test(message.params.request.url)) (inFlight += 1), (lastNetwork = Date.now());
    if (message.method === "Network.loadingFinished" || message.method === "Network.loadingFailed") (inFlight = Math.max(0, inFlight - 1)), (lastNetwork = Date.now());
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const call = (id += 1);
      // A page that stops answering must fail the run, not hang it.
      const timer = setTimeout(() => (waiting.delete(call), reject(new Error(`Chrome did not answer ${method}`))), 30_000);
      waiting.set(call, { resolve: (v) => (clearTimeout(timer), resolve(v)), reject: (e) => (clearTimeout(timer), reject(e)) });
      socket.send(JSON.stringify({ id: call, method, params }));
    });
  // A "leave this page?" box would stop every further command: always leave.
  const onDialog = socket.onmessage;
  socket.onmessage = (event) => {
    if (event.data.includes('"Page.javascriptDialogOpening"')) send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {});
    onDialog(event);
  };
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });

  const run = async (expression) => {
    const out = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description ?? "script error");
    return out.result.value;
  };

  /** Waits until the app has stopped asking the server and the page has settled. */
  const settle = async (extra = 350) => {
    await sleep(250);
    for (let i = 0; i < 80; i += 1) {
      if ((inFlight === 0 && Date.now() - lastNetwork > 500) || Date.now() - lastNetwork > 3000) break;
      await sleep(100);
    }
    // No picture of a page that is still drawing its grey placeholders.
    for (let i = 0; i < 60; i += 1) {
      if (!(await run("!!document.querySelector('.animate-pulse, [data-slot=skeleton]')").catch(() => false))) break;
      await sleep(200);
    }
    await sleep(extra);
  };

  const goto = async (path) => {
    lastNetwork = Date.now();
    await send("Page.navigate", { url: APP_URL + path });
    await sleep(600);
    await settle(600);
    // A page's own chunk may still be compiling: wait until it has drawn something.
    for (let i = 0; i < 60; i += 1) {
      if (await run("(document.querySelector('main')?.innerText.trim().length ?? document.body.innerText.trim().length) > 30")) break;
      await sleep(250);
    }
    await sleep(300);
  };

  const mouseClick = async ({ x, y }) => {
    await send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
  };
  const key = async (name, code, keyCode) => {
    await send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: keyCode });
    await send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: keyCode });
  };

  /** Where the thing a step names is on the screen (scrolled into view), or null. */
  const locate = (target) => run(`(${find})(${JSON.stringify(target)})`);

  const need = async (target) => {
    for (let i = 0; i < 60; i += 1) {
      const box = await locate(target);
      if (box) {
        await sleep(200);
        return (await locate(target)) ?? box;
      }
      await sleep(200);
    }
    throw new Error(`Not on the screen: ${JSON.stringify(target)}`);
  };

  const type = async (box, value) => {
    await mouseClick(box);
    // A date box takes no typed words: it is given the day itself (2017-05-12), the way its calendar would.
    const isDate = await run(`(() => { const el = document.activeElement; if (!el || el.type !== "date") { el && el.select && el.select(); return false; }
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); return true; })()`);
    if (!isDate) await send("Input.insertText", { text: value });
  };

  const signIn = async (who) => {
    await send("Network.clearBrowserCookies");
    await send("Page.navigate", { url: `${APP_URL}/login` });
    await sleep(500);
    await run("localStorage.clear(); sessionStorage.clear()").catch(() => {});
    await goto("/login");
    await type(await need({ css: "input[type=email], input[name=identifier], input[type=text]" }), PEOPLE[who]);
    await type(await need({ css: "input[type=password]" }), PASSWORD);
    await mouseClick(await need({ css: "button[type=submit]" }));
    for (let i = 0; i < 60; i += 1) {
      await sleep(200);
      if (await run("location.pathname.startsWith('/dashboard')")) return settle(800);
    }
    throw new Error(`Sign-in failed for ${who}`);
  };

  const signOut = async () => {
    await send("Network.clearBrowserCookies");
    await run("localStorage.clear(); sessionStorage.clear()").catch(() => {});
  };

  /** The screen as a webp; `scale` below 1 for a smaller file. */
  const screenshot = async (scale = 1) => Buffer.from((await send("Page.captureScreenshot", { format: "webp", quality: 80, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale } })).data, "base64");

  return {
    run,
    goto,
    settle,
    need,
    locate,
    click: mouseClick,
    type,
    key,
    signIn,
    signOut,
    screenshot,
    size: { width: WIDTH, height: HEIGHT },
    close: async () => {
      socket.close();
      child.kill();
    },
  };
}

/** Runs inside the page. Returns the middle and the edges of the first visible match. */
const find = `(target) => {
  const clean = (s) => (s || "").replace(/\\*/g, "").replace(/\\(optional\\)/gi, "").replace(/\\s+/g, " ").trim().toLowerCase();
  const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0"; };
  const dialog = [...document.querySelectorAll('[role=dialog],[role=alertdialog]')].filter(visible).pop();
  const listbox = [...document.querySelectorAll('[role=listbox],[role=menu]')].filter(visible).pop();
  const root = target.within ? document.querySelector(target.within) : null;
  if (target.within && !root) return null;
  const scope = root || listbox || dialog || document.body;
  const matches = (name, want) => { const n = clean(name); const w = clean(want); return target.starts ? n.startsWith(w) : n === w; };
  let found = [];
  if (target.css) found = [...(root || document).querySelectorAll(target.css)].filter((el) => !target.text || matches(el.getAttribute("aria-label"), target.text) || matches(el.innerText, target.text));
  else if (target.label) {
    for (const l of scope.querySelectorAll("label, [data-slot=label]")) {
      if (!matches(l.innerText, target.label)) continue;
      const control = l.control || (l.htmlFor && document.getElementById(l.htmlFor)) || (l.id && scope.querySelector('[aria-labelledby~="' + l.id + '"]')) || l.parentElement.querySelector("input,textarea,button,[role=combobox]");
      if (control) found.push(control);
    }
    for (const el of scope.querySelectorAll("input,textarea,button,[role=combobox]")) if (matches(el.getAttribute("aria-label"), target.label) || matches(el.getAttribute("placeholder"), target.label)) found.push(el);
  } else {
    const all = [...scope.querySelectorAll('a,button,[role=button],[role=tab],[role=option],[role=menuitem],[role=radio],[role=checkbox],[role=switch],label,summary,th,h1,h2,h3')];
    found = all.filter((el) => matches(el.getAttribute("aria-label"), target.text) || matches(el.innerText, target.text));
    if (!found.length) found = [...scope.querySelectorAll("span,p,div,td")].filter((el) => !el.children.length && matches(el.innerText, target.text));
  }
  // A button or a link before a heading that says the same words ("Add vehicle").
  const heading = (el) => /^H[1-6]$/.test(el.tagName) ? 1 : 0;
  found = [...new Set(found)].filter(visible).sort((a, b) => heading(a) - heading(b));
  const el = found.at(target.nth || 0);
  if (!el) return null;
  const before = el.getBoundingClientRect();
  if (before.top < 70 || before.bottom > innerHeight - 130) el.scrollIntoView({ block: "center", inline: "nearest" });
  const r = el.getBoundingClientRect();
  return { x: r.left + Math.min(r.width / 2, 260), y: r.top + r.height / 2, left: r.left, top: r.top, width: r.width, height: r.height };
}`;
