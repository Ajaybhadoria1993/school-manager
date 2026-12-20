import { defineConfig } from "vitest/config";
import base from "./vitest.config.mts";

/**
 * Only the fast "nothing was lost" tests (src/contracts): routes and their guards, the database's shape, the error codes. They need no
 * database, so GitHub runs them on every push. `npm test` runs them too, with everything else.
 */
export default defineConfig({
  test: { ...base.test, include: ["src/contracts/**/__tests__/*.test.ts"], setupFiles: [] },
});
