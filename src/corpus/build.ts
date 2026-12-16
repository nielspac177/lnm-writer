#!/usr/bin/env node
/**
 * Build the corpus index from a folder of papers.
 *
 *   npm run corpus:build -- /path/to/papers [/more/papers ...] [--out DIR]
 *
 * Reads .md/.txt (pdftotext output) and .pdf files in the folder and one level
 * of subfolders. When a paper exists as both text and PDF (same base name), the
 * text wins; PDFs without text are converted with `pdftotext` (poppler).
 * Writes corpus.json + vectors.f32 to --out, LNM_CORPUS_DIR, or ~/.lnm-writer/corpus.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

import { chunkPaper, findDoi } from "./chunk.js";
import {
  EMBED_DIMS,
  EMBED_MODEL,
  INDEX_VERSION,
  corpusDir,
  getEmbedder,
  type PaperRecord,
  type PassageRecord,
} from "./store.js";

const TEXT_EXT = new Set([".md", ".txt"]);
const BATCH = 32;

interface Source {
  text?: string; // path to .md/.txt
  pdf?: string; // path to .pdf
}

function listSources(root: string): Map<string, Source> {
  const byStem = new Map<string, Source>();
  const visit = (dir: string, depth: number) => {
    for (const name of readdirSync(dir)) {
      if (name.startsWith(".")) continue; // also skips macOS "._" resource forks
      const full = join(dir, name);
      if (statSync(full).isDirectory()) {
        if (depth === 0) visit(full, 1);
        continue;
      }
      const ext = extname(name).toLowerCase();
      if (!TEXT_EXT.has(ext) && ext !== ".pdf") continue;
      const stem = basename(name, extname(name));
      const entry = byStem.get(stem) ?? {};
      if (ext === ".pdf") entry.pdf = full;
      else entry.text = full;
      byStem.set(stem, entry);
    }
  };
  visit(root, 0);
  return byStem;
}

function pdftotext(file: string): string {
  try {
    return execFileSync("pdftotext", [file, "-"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    throw new Error(`pdftotext failed on ${basename(file)} (install poppler: brew install poppler): ${String(error)}`);
  }
}

/**
 * Prefer the user's own text, which may be cleaner, but only when it kept the
 * page breaks: without them every passage would cite page 1. Otherwise extract
 * from the PDF. Returns the text and the file it actually came from.
 */
function readSource(source: Source): { text: string; file: string; paged: boolean } {
  if (source.text) {
    const text = readFileSync(source.text, "utf8");
    if (text.includes("\f") || !source.pdf) return { text, file: source.text, paged: text.includes("\f") };
  }
  const pdf = source.pdf as string;
  const text = pdftotext(pdf);
  return { text, file: pdf, paged: text.includes("\f") };
}

function slug(title: string, taken: Set<string>): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").split("-").slice(0, 6).join("-");
  let id = base || "paper";
  for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
  taken.add(id);
  return id;
}

async function main() {
  const args = process.argv.slice(2);
  const outFlag = args.indexOf("--out");
  const out = outFlag >= 0 ? resolve(args[outFlag + 1] ?? "") : corpusDir();
  const folders = args.filter((a, i) => !a.startsWith("--") && (outFlag < 0 || i !== outFlag + 1));
  if (folders.length === 0) {
    console.error("Usage: npm run corpus:build -- /path/to/papers [/more/papers ...] [--out DIR]");
    process.exit(2);
  }

  // Folders are merged in the order given; a stem seen in an earlier folder wins.
  const merged = new Map<string, Source>();
  for (const folder of folders) {
    for (const [stem, source] of listSources(resolve(folder))) if (!merged.has(stem)) merged.set(stem, source);
  }
  const sources = [...merged.entries()].sort(([a], [b]) => a.localeCompare(b));
  if (sources.length === 0) throw new Error(`No .md, .txt or .pdf files in ${folders.join(", ")}`);

  const papers: PaperRecord[] = [];
  const passages: PassageRecord[] = [];
  const ids = new Set<string>();
  const seenDoi = new Map<string, string>();
  let duplicates = 0;
  for (const [stem, source] of sources) {
    const { text, file, paged } = readSource(source);
    // The same paper often sits in several folders under different file names.
    const doi = findDoi(text)?.toLowerCase();
    if (doi && seenDoi.has(doi)) {
      duplicates += 1;
      console.log(`  skip duplicate  ${stem}  (same DOI as ${seenDoi.get(doi)})`);
      continue;
    }
    if (doi) seenDoi.set(doi, stem);
    const title = stem.replace(/_/g, " ");
    const id = slug(title, ids);
    const chunks = chunkPaper(text).map((c) => (paged ? c : { ...c, page: 0 }));
    papers.push({ id, title, doi: findDoi(text), file: basename(file), passages: chunks.length });
    for (const c of chunks) passages.push({ paper: id, ...c });
    const from = extname(file).toLowerCase() === ".pdf" ? "pdf " : "text";
    console.log(`  ${String(chunks.length).padStart(4)} passages  ${from}${paged ? "" : " (no page breaks)"}  ${title}`);
  }

  console.log(`Embedding ${passages.length} passages with ${EMBED_MODEL} ...`);
  const embed = await getEmbedder();
  const vectors = new Float32Array(passages.length * EMBED_DIMS);
  for (let i = 0; i < passages.length; i += BATCH) {
    const batch = passages.slice(i, i + BATCH).map((p) => p.text);
    (await embed(batch)).forEach((v, j) => vectors.set(v, (i + j) * EMBED_DIMS));
    process.stdout.write(`\r  ${Math.min(i + BATCH, passages.length)}/${passages.length}`);
  }
  process.stdout.write("\n");

  mkdirSync(out, { recursive: true });
  const meta = { version: INDEX_VERSION, model: EMBED_MODEL, dims: EMBED_DIMS, built: new Date().toISOString(), papers, passages };
  writeFileSync(join(out, "corpus.json"), JSON.stringify(meta));
  writeFileSync(join(out, "vectors.f32"), Buffer.from(vectors.buffer));
  const noDoi = papers.filter((p) => !p.doi).map((p) => p.title);
  console.log(`Wrote ${papers.length} papers, ${passages.length} passages to ${out} (${duplicates} duplicate(s) skipped)`);
  if (noDoi.length) console.log(`No DOI found, so not deduplicated: ${noDoi.join("; ")}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
