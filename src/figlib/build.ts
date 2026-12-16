#!/usr/bin/env node
/**
 * Build the figure-library index from harvested records, curated entries and
 * curator annotations.
 *
 *   npm run figlib:build
 *
 * Reads records/*.jsonl, curated/*.json, annotations/*.json(l) and annotations.jsonl under
 * LNM_FIGLIB_DIR (default ~/.lnm-writer/figlib); writes figlib.json + vectors.f32.
 */

import { writeFileSync, mkdirSync, renameSync } from "node:fs";

import { EMBED_DIMS, EMBED_MODEL, getEmbedder } from "../corpus/store.js";
import { mergeLibrary } from "./merge.js";
import { recordText } from "./search.js";
import { FIGLIB_VERSION, figlibDir, paths } from "./store.js";

const BATCH = 32;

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
  // Vectors first, meta last, each via rename: a reader keyed on the meta file never sees new meta with old vectors.
  writeFileSync(`${paths.vectors()}.tmp`, Buffer.from(vectors.buffer));
  renameSync(`${paths.vectors()}.tmp`, paths.vectors());
  writeFileSync(`${paths.meta()}.tmp`, JSON.stringify(meta));
  renameSync(`${paths.meta()}.tmp`, paths.meta());
  const byDomain = new Map<string, number>();
  for (const r of records) byDomain.set(r.domain, (byDomain.get(r.domain) ?? 0) + 1);
  console.log(`Wrote ${records.length} figures to ${figlibDir()} (${[...byDomain].map(([d, n]) => `${d}: ${n}`).join(", ")})`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
