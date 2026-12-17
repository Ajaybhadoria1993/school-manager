// Takes the help centre's pictures: replays every step of lib/help in the real app (a local, made-up school) and highlights
// what the step names. A step that names something that is not on the screen fails, so the guide cannot drift from the app.
//
//   1. a local MongoDB, the API on 5001 and the web app on 5174, both pointed at the guide database (see help-tools/README.md)
//   2. node help-tools/capture.mjs              every article, after building the demo school again
//      node help-tools/capture.mjs sign-in ...  only these (no reseed with --keep)
import { execSync } from "node:child_process";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { APP_URL, openBrowser, sleep, VISIBLE } from "./browser.mjs";
import { ARTICLES } from "../lib/help/index.ts";

const site = fileURLToPath(new URL("..", import.meta.url));
const args = process.argv.slice(2);
const only = args.filter((a) => !a.startsWith("--"));
const chosen = only.length ? ARTICLES.filter((a) => only.includes(a.slug)) : ARTICLES;
if (only.length && chosen.length !== only.length) throw new Error("No article with one of these names");

if (!args.includes("--keep")) {
  console.log("Building the demo school again…");
  execSync("npx tsx guide/seed.ts", {
    cwd: `${site}../backend`,
    stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, MONGODB_URI: process.env.HELP_MONGODB_URI ?? "mongodb://127.0.0.1:27019/school_erp_guide", NODE_ENV: "test", DISABLE_RATE_LIMIT: "1", TURNSTILE_SECRET_KEY: "", SMTP_HOST: "", BREVO_API_KEY: "", GOOGLE_CLIENT_ID: "" },
  });
}

const HINTS = { click: "Click here", type: "Type here", pick: "Choose here" };

/** Draws the pointer over the thing of the step: everything else a little darker, a ring, the step's number. */
const mark = (box, number, hint) => `(() => {
  const b = ${JSON.stringify(box)};
  const layer = document.createElement("div");
  layer.id = "help-mark";
  layer.style.cssText = "position:fixed;inset:0;z-index:2147483647;pointer-events:none;font-family:system-ui,sans-serif";
  const pad = 6;
  const left = Math.max(2, b.left - pad), top = Math.max(2, b.top - pad);
  const width = Math.min(innerWidth - left - 2, b.width + pad * 2), height = Math.min(innerHeight - top - 2, b.height + pad * 2);
  const add = (css, text) => { const el = document.createElement("div"); el.style.cssText = "position:fixed;" + css; if (text) el.textContent = text; layer.appendChild(el); return el; };
  add("left:" + left + "px;top:" + top + "px;width:" + width + "px;height:" + height + "px;border:3px solid #fd8d05;border-radius:10px;box-shadow:0 0 0 9999px rgba(3,13,40,.28),0 0 0 6px rgba(253,141,5,.3)");
  const badgeX = Math.max(4, left - 14), badgeY = Math.max(4, top - 14);
  add("left:" + badgeX + "px;top:" + badgeY + "px;width:28px;height:28px;border-radius:50%;background:#fd8d05;color:#fff;font-weight:700;font-size:15px;line-height:28px;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.35)", String(${number}));
  const pill = add("background:#033083;color:#fff;font-weight:700;font-size:14px;padding:6px 12px;border-radius:999px;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.3)", ${JSON.stringify(hint)});
  document.body.appendChild(layer);
  const p = pill.getBoundingClientRect();
  const below = top + height + 12 + p.height < innerHeight;
  const x = Math.min(innerWidth - p.width - 8, Math.max(8, left + Math.min(width, 520) / 2 - p.width / 2));
  // A menu item on the left: the words go beside it, so they do not cover the next item.
  const beside = left + width < 320;
  pill.style.left = (beside ? left + width + 14 : x) + "px";
  pill.style.top = (beside ? Math.max(8, top + height / 2 - p.height / 2) : below ? top + height + 12 : Math.max(8, top - p.height - 12)) + "px";
})()`;

const page = await openBrowser();
const failures = [];
const done = [];

for (const article of chosen) {
  const folder = `${site}public/shots/${article.slug}`;
  await rm(folder, { recursive: true, force: true });
  await mkdir(folder, { recursive: true });
  let at = 0;
  try {
    if (article.as === "none") {
      await page.signOut();
      await page.goto(article.start);
    } else {
      await page.signIn(article.as);
      if (article.start !== "/dashboard") await page.goto(article.start);
    }
    for (const step of article.steps) {
      at += 1;
      if (step.go) await page.goto(step.go);
      if (step.expect) {
        let seen = false;
        for (let i = 0; i < 100 && !seen; i += 1) {
          seen = await page.run(`document.body.innerText.toLowerCase().includes(${JSON.stringify(step.expect.toLowerCase())})`);
          if (!seen) await sleep(200);
        }
        if (!seen) throw new Error(`Expected on the screen: ${step.expect}`);
      }
      const box = step.target ? await page.need(step.target) : null;
      await sleep(250);
      if (box) await page.run(mark(box, at, HINTS[step.do] ?? "Look here"));
      if (VISIBLE) await sleep(900); // long enough for a person watching to see the pointer
      await writeFile(`${folder}/${at}.webp`, await page.screenshot());
      await writeFile(`${folder}/${at}-sm.webp`, await page.screenshot(0.6)); // for phones
      await page.run("document.getElementById('help-mark')?.remove()");
      if (!step.do) continue;
      const now = await page.need(step.target);
      if (step.do === "click") await page.click(now);
      if (step.do === "type") await page.type(now, step.value);
      if (step.do === "pick") {
        await page.click(now);
        await page.settle(300);
        await page.click(await page.need({ text: step.value, starts: step.starts }));
      }
      await page.settle(400);
    }
    done.push(article.slug);
    console.log(`ok   ${article.slug} (${article.steps.length} steps)`);
  } catch (error) {
    failures.push(`${article.slug} step ${at} "${article.steps[at - 1]?.title}": ${error.message}`);
    await writeFile(`${folder}/failed.webp`, await page.screenshot()).catch(() => {});
    console.log(`FAIL ${failures.at(-1)}`);
  }
}
await page.close();

// The pages show when each article was last checked against the app.
const listFile = `${site}lib/help/checked.json`;
const checked = JSON.parse(await readFile(listFile, "utf8").catch(() => "{}"));
const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
for (const article of chosen) {
  if (done.includes(article.slug)) checked[article.slug] = { date: today, steps: article.steps.length };
  else delete checked[article.slug];
}
await writeFile(listFile, `${JSON.stringify(checked, null, 2)}\n`);
console.log(`\n${done.length}/${chosen.length} articles captured from ${APP_URL}`);
if (failures.length) {
  console.log(`FAILED:\n${failures.join("\n")}`);
  process.exit(1);
}
