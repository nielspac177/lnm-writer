/**
 * Where the figure library lives and how it is stored.
 *
 * Everything sits OUTSIDE the repository (default ~/.lnm-writer/figlib):
 * captions and images come from published papers, and the package ships none.
 *
 *   records/<domain>.jsonl      harvested figures, one FigureRecord per line
 *   curated/*.json              arrays of hand-written records (paywalled: own words + DOI)
 *   annotations/<domain>.json   curator overrides keyed by record id
 *   images/<PMCID>/<file>       CC-BY figure images
 *   cache/openalex.json         DOI -> cited_by_count
 *   figlib.json + vectors.f32   the built index
 */

import { existsSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

import type { FigureRecord } from "./schema.js";

export const FIGLIB_VERSION = 1;

export function figlibDir(): string {
  return resolve(process.env.LNM_FIGLIB_DIR ?? join(homedir(), ".lnm-writer", "figlib"));
}

export const paths = {
  records: (domain: string) => join(figlibDir(), "records", `${domain}.jsonl`),
  recordsDir: () => join(figlibDir(), "records"),
  curatedDir: () => join(figlibDir(), "curated"),
  annotationsDir: () => join(figlibDir(), "annotations"),
  annotations: (domain: string) => join(figlibDir(), "annotations", `${domain}.json`),
  images: () => join(figlibDir(), "images"),
  cache: (name: string) => join(figlibDir(), "cache", name),
  meta: () => join(figlibDir(), "figlib.json"),
  vectors: () => join(figlibDir(), "vectors.f32"),
};

export function readJsonl<T>(file: string): T[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line) as T);
}

export function writeJsonl(file: string, rows: unknown[]): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : ""));
}

export function readJson<T>(file: string, fallback: T): T {
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as T) : fallback;
}

export function writeJson(file: string, value: unknown): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(value, null, 2) + "\n");
}

export interface FiglibIndex {
  version: number;
  model: string;
  dims: number;
  built: string; // ISO 8601
  records: FigureRecord[];
  vectors: Float32Array; // records.length * dims, L2-normalised
}

let cached: { key: string; index: FiglibIndex | null } | undefined;

/**
 * Load the index; null when none is built. Reloaded when the directory or the
 * index file changes, so a rebuild is picked up without restarting the server.
 */
export function loadFiglib(): FiglibIndex | null {
  const meta = paths.meta();
  const vec = paths.vectors();
  if (!existsSync(meta) || !existsSync(vec)) return null;
  const key = `${meta}:${statSync(meta).mtimeMs}`;
  if (cached?.key === key) return cached.index;

  const parsed = JSON.parse(readFileSync(meta, "utf8")) as Omit<FiglibIndex, "vectors">;
  if (parsed.version !== FIGLIB_VERSION) {
    throw new Error(
      `Figure library at ${figlibDir()} is version ${parsed.version}; this server reads version ${FIGLIB_VERSION}. Rebuild it with \`npm run figlib:build\`.`,
    );
  }
  const buf = readFileSync(vec);
  const vectors = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (vectors.length !== parsed.records.length * parsed.dims) {
    throw new Error(`Figure library at ${figlibDir()} is inconsistent (records vs vectors). Rebuild it with \`npm run figlib:build\`.`);
  }
  const index = { ...parsed, vectors };
  cached = { key, index };
  return index;
}
