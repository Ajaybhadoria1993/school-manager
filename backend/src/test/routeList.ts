import type { Express } from "express";

export interface RouteInfo {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** The full path with its `:params` still in it, e.g. `/api/v1/students/:id`. */
  path: string;
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean> };
  name?: string;
  handle?: { stack?: Layer[] };
  regexp?: RegExp;
}

/** What a router mounted with `app.use("/x", router)` contributes to the path: Express 4 keeps it only as a regexp. */
function mountPrefix(layer: Layer): string {
  const source = layer.regexp?.source ?? "";
  if (source === "^\\/?(?=\\/|$)") return "";
  return source
    .replace("^\\/", "/")
    .replace("\\/?(?=\\/|$)", "")
    .replace(/\\\//g, "/");
}

function walk(stack: Layer[], prefix: string, out: RouteInfo[]): void {
  for (const layer of stack) {
    if (layer.route) {
      for (const method of Object.keys(layer.route.methods)) {
        if (["get", "post", "put", "patch", "delete"].includes(method)) {
          out.push({ method: method as RouteInfo["method"], path: `${prefix}${layer.route.path}` });
        }
      }
    } else if (layer.name === "router" && layer.handle?.stack) {
      walk(layer.handle.stack, prefix + mountPrefix(layer), out);
    }
  }
}

/**
 * Every route of the app, found by walking Express's own router stack, so a route added tomorrow is in the list without anybody
 * remembering to add it here. This is what lets a test say "NO route lets an anonymous caller in", not "the routes I thought of".
 */
export function listRoutes(app: Express): RouteInfo[] {
  const out: RouteInfo[] = [];
  const stack = (app as unknown as { _router?: { stack: Layer[] } })._router?.stack ?? [];
  walk(stack, "", out);
  return out;
}

/** A path ready to call: every `:param` becomes a well-formed id that exists nowhere, so a route fails on "not found", never on "bad id". */
export function callablePath(path: string): string {
  return path.replace(/:[A-Za-z]+\??/g, "507f1f77bcf86cd799439011");
}
