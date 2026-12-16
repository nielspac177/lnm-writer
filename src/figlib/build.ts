#!/usr/bin/env node
/**
 * Build the figure-library index from harvested records, curated entries and
 * curator annotations.
 *
 *   npm run figlib:build [-- --no-clip]
 *
 * Also embeds every stored image with CLIP into clip.f32 (the "visual" search
 * mode); --no-clip skips that, and the index then has no image channel.
 *
 * Reads records/*.jsonl, curated/*.json, annotations/*.json(l) and annotations.jsonl under
 * LNM_FIGLIB_DIR (default ~/.lnm-writer/figlib); writes figlib.json + vectors.f32.
 */

import { existsSync, writeFileSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";

import { EMBED_DIMS, EMBED_MODEL, getEmbedder } from "../corpus/store.js";
import { CLIP_DIMS, CLIP_MODEL, getClip } from "./clip.js";
import { mergeLibrary } from "./merge.js";
import type { FigureRecord } from "./schema.js";
import { recordText } from "./search.js";
import { FIGLIB_VERSION, figlibDir, paths } from "./store.js";

const BATCH = 32;

/** CLIP vectors for every record whose image is on disk; unreadable images are skipped, not fatal. */
async function embedImages(records: FigureRecord[]): Promise<{ rows: number[]; vectors: Float32Array } | undefined> {
  const todo = records
    .map((r, i) => ({ i, file: r.image ? join(figlibDir(), r.image) : "" }))
    .filter((x) => x.file && existsSync(x.file));
  if (todo.length === 0) return undefined;
  console.log(`Embedding ${todo.length} images with ${CLIP_MODEL} ...`);
  const clip = await getClip();
  const rows: number[] = [];
  const out: Float32Array[] = [];
  for (const [n, { i, file }] of todo.entries()) {
    try {
      const [v] = await clip.image([file]);
      if (v) {
        rows.push(i);
        out.push(v);
      }
    } catch (error) {
      console.warn(`\n  skip image ${file}: ${String(error).slice(0, 120)}`);
    }
    if (n % 50 === 0) process.stdout.write(`\r  ${n}/${todo.length}`);
  }
  process.stdout.write(`\r  ${rows.length}/${todo.length} images embedded\n`);
  const vectors = new Float32Array(rows.length * CLIP_DIMS);
  out.forEach((v, j) => vectors.set(v, j * CLIP_DIMS));
  return { rows, vectors };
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
  const clip = process.argv.includes("--no-clip") ? undefined : await embedImages(records);
  const meta = {
    version: FIGLIB_VERSION,
    model: EMBED_MODEL,
    dims: EMBED_DIMS,
    built: new Date().toISOString(),
    records,
    ...(clip ? { clip: { model: CLIP_MODEL, dims: CLIP_DIMS, rows: clip.rows } } : {}),
  };
  // Vectors first, meta last, each via rename: a reader keyed on the meta file never sees new meta with old vectors.
  writeFileSync(`${paths.vectors()}.tmp`, Buffer.from(vectors.buffer));
  renameSync(`${paths.vectors()}.tmp`, paths.vectors());
  if (clip) {
    writeFileSync(`${paths.clip()}.tmp`, Buffer.from(clip.vectors.buffer));
    renameSync(`${paths.clip()}.tmp`, paths.clip());
  } else rmSync(paths.clip(), { force: true });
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
