// On Windows, Next's static export writes a page's prefetch files as folders (__next.features/$d$slug/__PAGE__.txt) while the browser
// asks for one file (__next.features.$d$slug.__PAGE__.txt). This puts them where they are asked for. On Linux it finds nothing to do.
import { copyFile, readdir, rm } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("../out", import.meta.url));

async function walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = join(dir, entry.name);
    if (!entry.name.startsWith("__next.")) await walk(full);
    else await flatten(dir, full);
  }
}

async function flatten(parent, folder) {
  const files = await readdir(folder, { recursive: true, withFileTypes: true });
  for (const file of files.filter((f) => f.isFile())) {
    const full = join(file.parentPath, file.name);
    await copyFile(full, join(parent, relative(parent, full).split(sep).join(".")));
  }
  await rm(folder, { recursive: true });
}

await walk(out);
