#!/usr/bin/env node
/**
 * Build the figure-library index from harvested records, curated entries and
 * curator annotations.
 *
 *   npm run figlib:build
 *
 * Reads records/*.jsonl, curated/*.json and annotations/*.json under
 * LNM_FIGLIB_DIR (default ~/.lnm-writer/figlib); writes figlib.json + vectors.f32.
 */

import { existsSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

import { EMBED_DIMS, EMBED_MODEL, getEmbedder } from "../corpus/store.js";
import { isDomain } from "./classify.js";
import type { Annotations, FigureRecord } from "./schema.js";
import { recordText } from "./search.js";
import { FIGLIB_VERSION, figlibDir, paths, readJson, readJsonl } from "./store.js";

const BATCH = 32;

function listJson(dir: string, ext: string): string[] {
  return existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(ext) && !f.startsWith(".")).map((f) => join(dir, f)) : [];
}

/** Fill the fields a hand-written entry may leave out; reject what cannot be cited. */
function normalizeCurated(raw: Partial<FigureRecord>, file: string): FigureRecord | undefined {
  if (!raw.id || !raw.doi || !raw.domain || !isDomain(raw.domain) || !raw.message) {
    console.warn(`  skip curated entry without id, doi, domain or message in ${file}: ${JSON.stringify(raw).slice(0, 120)}`);
    return undefined;
  }
  return {
    figure_types: [],
    caption: "",
    panels: [],
    journal: "",
    citations: 0,
    license: "unknown",
    ...raw,
    source: "curated",
  } as FigureRecord;
}

function mergeLibrary(): { records: FigureRecord[]; annotated: number; curated: number } {
  const byId = new Map<string, FigureRecord>();
  for (const file of listJson(paths.recordsDir(), ".jsonl")) {
    for (const r of readJsonl<FigureRecord>(file)) byId.set(r.id, r);
  }
  let curated = 0;
  for (const file of listJson(paths.curatedDir(), ".json")) {
    for (const raw of readJson<Partial<FigureRecord>[]>(file, [])) {
      const r = normalizeCurated(raw, file);
      if (r) {
        byId.set(r.id, r);
        curated += 1;
      }
    }
  }
  let annotated = 0;
  for (const file of listJson(paths.annotationsDir(), ".json")) {
    for (const [id, note] of Object.entries(readJson<Annotations>(file, {}))) {
      const r = byId.get(id);
      if (!r) {
        console.warn(`  annotation for unknown record ${id} (${file})`);
        continue;
      }
      byId.set(id, { ...r, ...note, annotated_by: note.annotated_by ?? "claude" });
      annotated += 1;
    }
  }
  const records = [...byId.values()].filter((r) => r.doi).sort((a, b) => a.id.localeCompare(b.id));
  return { records, annotated, curated };
}

async function main() {
  const { records, annotated, curated } = mergeLibrary();
  if (records.length === 0) {
    throw new Error(`No records in ${figlibDir()}. Run \`npm run figlib:harvest -- --domain ephys\` first.`);
  }
  console.log(`Embedding ${records.length} figures (${curated} curated, ${annotated} annotated) with ${EMBED_MODEL} ...`);
  const embed = await getEmbedder();
  const vectors = new Float32Array(records.length * EMBED_DIMS);
  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH).map(recordText);
    (await embed(batch)).forEach((v, j) => vectors.set(v, (i + j) * EMBED_DIMS));
    process.stdout.write(`\r  ${Math.min(i + BATCH, records.length)}/${records.length}`);
  }
  process.stdout.write("\n");
  mkdirSync(figlibDir(), { recursive: true });
  const meta = { version: FIGLIB_VERSION, model: EMBED_MODEL, dims: EMBED_DIMS, built: new Date().toISOString(), records };
  writeFileSync(paths.meta(), JSON.stringify(meta));
  writeFileSync(paths.vectors(), Buffer.from(vectors.buffer));
  const byDomain = new Map<string, number>();
  for (const r of records) byDomain.set(r.domain, (byDomain.get(r.domain) ?? 0) + 1);
  console.log(`Wrote ${records.length} figures to ${figlibDir()} (${[...byDomain].map(([d, n]) => `${d}: ${n}`).join(", ")})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
