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
  const mode = (source.FILE_STORAGE ?? "").trim() || "db";
  if (mode !== "db" && mode !== "r2" && !(mode === "memory" && isTest)) {
    throw new Error(`FILE_STORAGE must be "db" or "r2" (it is "${mode}")`);
  }
  const names = { endpoint: "R2_ENDPOINT", bucket: "R2_BUCKET", accessKeyId: "R2_ACCESS_KEY_ID", secretAccessKey: "R2_SECRET_ACCESS_KEY" } as const;
  const r2 = Object.fromEntries(Object.entries(names).map(([key, name]) => [key, (source[name] ?? "").trim()])) as unknown as R2Settings;
  const missing = Object.entries(names).filter(([key]) => !r2[key as keyof R2Settings]).map(([, name]) => name);
  if (mode === "r2" && missing.length > 0) throw new Error(`FILE_STORAGE is "r2", but these are not set: ${missing.join(", ")}`);
  return { mode, r2: missing.length === 0 ? r2 : null };
}
