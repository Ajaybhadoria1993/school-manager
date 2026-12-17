// Looks at pages of the demo school: saves a picture and lists what can be clicked. For writing help steps from what is really there.
//   node help-tools/probe.mjs <outDir> <who> /path /path ...
import { mkdir, writeFile } from "node:fs/promises";
import { openBrowser } from "./browser.mjs";

const [out, who, ...paths] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const page = await openBrowser();
await page.signIn(who);
for (const path of paths) {
  await page.goto(path);
  const name = `${who}${path.replace(/[^a-z0-9]+/gi, "_")}`;
  await writeFile(`${out}/${name}.webp`, await page.screenshot());
  const text = await page.run(`(() => {
    const vis = (e) => e.getBoundingClientRect().width > 1;
    const list = (sel) => [...document.querySelectorAll(sel)].filter(vis).map((e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || "").replace(/\\s+/g, " ").trim()).filter(Boolean);
    const main = document.querySelector("main") || document.body;
    const inMain = (sel) => [...main.querySelectorAll(sel)].filter(vis).map((e) => (e.getAttribute("aria-label") || e.innerText || e.getAttribute("placeholder") || "").replace(/\\s+/g, " ").trim()).filter(Boolean);
    return "H: " + inMain("h1,h2,h3").join(" | ") + "\\nBTN: " + [...new Set(inMain("button,a[href],[role=tab]"))].slice(0, 30).join(" | ") + "\\nFIELDS: " + [...new Set(inMain("label,input[placeholder]"))].slice(0, 40).join(" | ") + "\\nTEXT: " + main.innerText.replace(/\\s+/g, " ").slice(0, 500);
  })()`);
  console.log(`=== ${path}\n${text}`);
}
await page.close();
