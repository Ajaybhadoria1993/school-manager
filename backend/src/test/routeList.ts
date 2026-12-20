import type { Express } from "express";

export interface RouteInfo {
  method: "get" | "post" | "put" | "patch" | "delete";
  /** The full path with its `:params` still in it, e.g. `/api/v1/students/:id`. */
  path: string;
  /** Every middleware a request passes on its way, in order: the router's own first, then the route's. */
  handlers: unknown[];
}

interface Layer {
  route?: { path: string; methods: Record<string, boolean>; stack: { method?: string; handle: unknown }[] };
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

/** One stack's routes, with their paths as that stack sees them; a `use` counts only for the paths it is mounted on. */
function walk(stack: Layer[]): RouteInfo[] {
  const out: RouteInfo[] = [];
  const used: Layer[] = []; // what `use` has added so far, in order
  const onTheWay = (path: string) => used.filter((layer) => layer.regexp?.test(path)).map((layer) => layer.handle as unknown);
  for (const layer of stack) {
    if (layer.route) {
      const { path, methods, stack: steps } = layer.route;
      for (const method of Object.keys(methods)) {
        if (!["get", "post", "put", "patch", "delete"].includes(method)) continue;
        const own = steps.filter((s) => !s.method || s.method === method).map((s) => s.handle);
        out.push({ method: method as RouteInfo["method"], path, handlers: [...onTheWay(path), ...own] });
      }
    } else if (layer.name === "router" && layer.handle?.stack) {
      const prefix = mountPrefix(layer);
      for (const route of walk(layer.handle.stack)) {
        const path = `${prefix}${route.path}`;
        out.push({ ...route, path, handlers: [...onTheWay(path), ...route.handlers] });
      }
    } else {
      used.push(layer);
    }
  }
  return out;
}

/**
 * Every route of the app, found by walking Express's own router stack, so a route added tomorrow is in the list without anybody
 * remembering to add it here. This is what lets a test say "NO route lets an anonymous caller in", not "the routes I thought of".
 */
export function listRoutes(app: Express): RouteInfo[] {
  return walk((app as unknown as { _router?: { stack: Layer[] } })._router?.stack ?? []);
}

/** A path ready to call: every `:param` becomes a well-formed id that exists nowhere, so a route fails on "not found", never on "bad id". */
export function callablePath(path: string): string {
  return path.replace(/:[A-Za-z]+\??/g, "507f1f77bcf86cd799439011");
}
