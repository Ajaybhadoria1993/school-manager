/** Where uploaded files (photos, documents, logos) are kept (docs/file-storage.md). "memory" stands in for R2 in tests. */
export type FileStorageMode = "db" | "r2" | "memory";

export interface R2Settings {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

export interface FileStorageSettings {
  /** Where a new file is written. A file is read from wherever its record says it is, whatever this says. */
  mode: FileStorageMode;
  /** Set only when all four R2_* values are there. */
  r2: R2Settings | null;
}

export function readFileStorage(source: NodeJS.ProcessEnv, isTest: boolean): FileStorageSettings {
  const value = (name: string) => (source[name] ?? "").trim();
  const mode = value("FILE_STORAGE") || "db";
  if (mode !== "db" && mode !== "r2" && !(mode === "memory" && isTest)) {
    throw new Error(`FILE_STORAGE must be "db" or "r2" (it is "${mode}")`);
  }
  const missing = ["R2_ENDPOINT", "R2_BUCKET", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"].filter((name) => !value(name));
  if (mode === "r2" && missing.length > 0) throw new Error(`FILE_STORAGE is "r2", but these are not set: ${missing.join(", ")}`);
  if (missing.length > 0) return { mode, r2: null };

  const r2 = {
    endpoint: value("R2_ENDPOINT"),
    bucket: value("R2_BUCKET"),
    accessKeyId: value("R2_ACCESS_KEY_ID"),
    secretAccessKey: value("R2_SECRET_ACCESS_KEY"),
  };
  return { mode, r2 };
}
