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
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, join, resolve } from "node:path";

import { chunkPaper, findDoi } from "./chunk.js";
import {
  EMBED_DIMS,
  EMBED_MODEL,
  INDEX_VERSION,
  corpusDir,
  getEmbedder,
  loadCorpus,
  type CorpusIndex,
  type PaperRecord,
  type PassageRecord,
} from "./store.js";

const TEXT_EXT = new Set([".md", ".txt"]);
const BATCH = 32;

interface Source {
  text?: string; // path to .md/.txt
  pdf?: string; // path to .pdf
  meta?: SidecarEntry;
}

/**
 * Optional `papers.jsonl` in a folder: one JSON object per line, matched to a
 * paper by file name without extension. Bibliographic fields from a database
 * beat anything parsed from the PDF, where the first DOI on page one can be a
 * cited reference rather than the paper's own.
 */
interface SidecarEntry {
  file: string;
  title?: string;
  doi?: string;
  year?: number;
  first_author?: string;
  venue?: string;
}

function readSidecar(dir: string): Map<string, SidecarEntry> {
  const path = join(dir, "papers.jsonl");
  const out = new Map<string, SidecarEntry>();
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const entry = JSON.parse(line) as SidecarEntry;
    out.set(basename(entry.file, extname(entry.file)), entry);
  }
  return out;
}

function listSources(root: string): Map<string, Source> {
  const byStem = new Map<string, Source>();
  const visit = (dir: string, depth: number) => {
    const sidecar = readSidecar(dir);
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
      entry.meta ??= sidecar.get(stem);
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

/**
 * Copy vectors for passages whose text is unchanged since the installed index,
 * so adding papers costs only the new ones. Returns the passages left to embed.
 */
function reuseVectors(passages: PassageRecord[], vectors: Float32Array): number[] {
  let previous: CorpusIndex | null = null;
  try {
    previous = loadCorpus();
  } catch {
    // An unreadable or older-version index just means a full rebuild.
  }
  const known = new Map<string, number>();
  if (previous?.model === EMBED_MODEL && previous.dims === EMBED_DIMS) {
    previous.passages.forEach((p, n) => known.set(p.text, n));
  }
  const pending: number[] = [];
  passages.forEach((p, n) => {
    const old = known.get(p.text);
    if (previous && old !== undefined) {
      vectors.set(previous.vectors.subarray(old * EMBED_DIMS, (old + 1) * EMBED_DIMS), n * EMBED_DIMS);
    } else pending.push(n);
  });
  return pending;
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
    const meta = source.meta;
    // The same paper often sits in several folders under different file names.
    const doi = (meta?.doi ?? findDoi(text))?.toLowerCase();
    if (doi && seenDoi.has(doi)) {
      duplicates += 1;
      console.log(`  skip duplicate  ${stem}  (same DOI as ${seenDoi.get(doi)})`);
      continue;
    }
    if (doi) seenDoi.set(doi, stem);
    const title = meta?.title?.replace(/\.$/, "") || stem.replace(/_/g, " ");
    const id = slug(title, ids);
    const chunks = chunkPaper(text).map((c) => (paged ? c : { ...c, page: 0 }));
    papers.push({
      id,
      title,
      doi,
      year: meta?.year,
      firstAuthor: meta?.first_author || undefined,
      venue: meta?.venue || undefined,
      file: basename(file),
      passages: chunks.length,
    });
    for (const c of chunks) passages.push({ paper: id, ...c });
    const from = extname(file).toLowerCase() === ".pdf" ? "pdf " : "text";
    console.log(`  ${String(chunks.length).padStart(4)} passages  ${from}${paged ? "" : " (no page breaks)"}  ${title}`);
  }

  const vectors = new Float32Array(passages.length * EMBED_DIMS);
  const pending = reuseVectors(passages, vectors);
  // Similar lengths together: a batch is padded to its longest passage.
  pending.sort((a, b) => (passages[a]?.text.length ?? 0) - (passages[b]?.text.length ?? 0));
  console.log(
    `Embedding ${pending.length} passages with ${EMBED_MODEL} (${passages.length - pending.length} reused from the previous index) ...`,
  );
  const embed = await getEmbedder();
  for (let i = 0; i < pending.length; i += BATCH) {
    const batch = pending.slice(i, i + BATCH);
    const embedded = await embed(batch.map((n) => passages[n]?.text ?? ""));
    embedded.forEach((v, j) => vectors.set(v, (batch[j] as number) * EMBED_DIMS));
    process.stdout.write(`\r  ${Math.min(i + BATCH, pending.length)}/${pending.length}`);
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
