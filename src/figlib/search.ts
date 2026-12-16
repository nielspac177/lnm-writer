/**
 * Query the figure library by the message a figure should convey.
 *
 * Same retrieval as the corpus (BM25 + bge embeddings fused by RRF), then a
 * light prior for journal tier, citations per year and recency, and at most two
 * figures per paper.
 */

import { Bm25 } from "../corpus/bm25.js";
import { fuseRankings, type Ranked } from "../corpus/fuse.js";
import { QUERY_PREFIX, getEmbedder } from "../corpus/store.js";
import { journalTier, loadTaxonomy } from "./classify.js";
import { getClip } from "./clip.js";
import type { Domain, FigureRecord } from "./schema.js";
import { figlibDir, loadFiglib, type FiglibIndex } from "./store.js";

/**
 * hybrid: caption words (BM25) + caption meaning (bge), fused by RRF.
 * visual: CLIP, the query against the images themselves; only figures with an image.
 * multimodal: all three fused; the image vote helps when the query names a look.
 */
export type FigureSearchMode = "hybrid" | "lexical" | "semantic" | "visual" | "multimodal";

export interface FigureSearchOptions {
  k: number;
  mode: FigureSearchMode;
  domain?: Domain;
  types?: string[];
  minCitations?: number;
  /** Only papers published in this year or later; undated papers are dropped. */
  minYear?: number;
  withImageOnly?: boolean;
  /** Only figures tagged with one of these software ids, e.g. ["lead-dbs"]. */
  software?: string[];
  /** Only papers with an author matching every word, e.g. "Horn" or "Andreas Horn". */
  author?: string;
  /** Test seam: embeds the query for the CLIP channel. Defaults to the CLIP text encoder. */
  clipText?: (query: string) => Promise<Float32Array>;
}

export interface FigureHit extends FigureRecord {
  rank: number;
  score: number;
  tier: 1 | 2 | 3;
}

const MAX_PER_PAPER = 2;

function typeLabels(r: FigureRecord): string {
  try {
    const tax = loadTaxonomy(r.domain);
    return r.figure_types.map((id) => tax.types.find((t) => t.id === id)?.label ?? id).join(", ");
  } catch {
    return r.figure_types.join(", "); // a domain whose taxonomy is not installed still indexes
  }
}

/** The text that is indexed for a record, lexically and densely. Kept short: bge reads 512 tokens. */
export function recordText(r: FigureRecord): string {
  return [r.message, r.why_it_works, `Figure types: ${typeLabels(r)}.`, r.caption].filter(Boolean).join(" ").slice(0, 2000);
}

/** Same damping constant as the corpus RRF (Cormack et al. 2009). */
const RANK_K = 60;

/**
 * Multiplier for journal tier, citations and age: tier 1 +3%, tier 2 +1.5%;
 * citations per year since publication, +2% at 100 a year and +3% at most; and up to
 * +1.5% for a paper from this year, fading to 0 at ten years. Counting
 * citations per year keeps old papers, whose rendering is dated, from winning
 * on age alone. It is applied to rank-based scores (1 / (60 + rank)), where
 * neighbouring ranks differ by ~1.6%, so the prior reorders near-ties and moves
 * a figure a few places at most.
 */
export function priorBoost(r: FigureRecord, nowYear = new Date().getFullYear()): number {
  const tier = journalTier(r.journal);
  const age = r.year ? Math.max(0, nowYear - r.year) : undefined;
  const perYear = Math.min(1000, Math.max(0, r.citations) / ((age ?? 9) + 1)); // undated: treated as ten years old
  const recency = age === undefined ? 0 : 0.015 * Math.max(0, 1 - age / 10);
  return 1 + (0.03 * (3 - tier)) / 2 + 0.01 * Math.log10(1 + perYear) + recency;
}

/**
 * Turn any best-first ranking into rank-based scores, apply the prior, re-sort.
 * Raw scores are not used: BM25 is unbounded and dense cosines bunch within
 * 0.01 of each other, so multiplying them would let the prior swamp relevance.
 * Hybrid rankings are already rank-based (RRF) and keep their fused score.
 */
export function rerank(ranked: Ranked[], records: FigureRecord[], rankBased = false): Ranked[] {
  return ranked
    .map((r, position) => {
      const base = rankBased ? r.score : 1 / (RANK_K + position + 1);
      return { index: r.index, score: base * priorBoost(records[r.index] as FigureRecord) };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index);
}

export function requireFiglib(): FiglibIndex {
  const index = loadFiglib();
  if (!index) {
    throw new Error(
      `No figure library is built in ${figlibDir()}. Harvest and build it in the lnm-writer repository: ` +
        "`npm run figlib:harvest -- --domain ephys` then `npm run figlib:build` (override the location with LNM_FIGLIB_DIR).",
    );
  }
  return index;
}

let bm25: { index: FiglibIndex; bm25: Bm25 } | undefined;

function lexical(index: FiglibIndex): Bm25 {
  if (bm25?.index !== index) bm25 = { index, bm25: new Bm25(index.records.map(recordText)) };
  return bm25.bm25;
}

function dot(q: Float32Array, v: Float32Array, offset: number): number {
  let s = 0;
  for (let i = 0; i < q.length; i += 1) s += (q[i] ?? 0) * (v[offset + i] ?? 0);
  return s;
}

/** CLIP ranking: query vector against image vectors, candidates with an image only, best first. */
export function rankVisual(index: FiglibIndex, q: Float32Array, candidates: Set<number>): Ranked[] {
  const clip = index.clip;
  if (!clip) return [];
  const out: Ranked[] = [];
  clip.rows.forEach((recordIndex, row) => {
    if (candidates.has(recordIndex)) out.push({ index: recordIndex, score: dot(q, clip.vectors, row * clip.dims) });
  });
  return out.sort((a, b) => b.score - a.score || a.index - b.index);
}

/** Every word of the query, whole-word and case-insensitive, in one author's name; "Horn" matches "Andreas Horn". */
function authorMatcher(query: string | undefined): ((name: string) => boolean) | undefined {
  const words = (query ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return undefined;
  const res = words.map((w) => new RegExp(`(?<!\\p{L})${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "iu"));
  return (name) => res.every((re) => re.test(name));
}

export async function searchFigures(query: string, options: FigureSearchOptions): Promise<FigureHit[]> {
  const index = requireFiglib();
  const candidates = new Set<number>();
  const author = authorMatcher(options.author);
  index.records.forEach((r, i) => {
    if (options.domain && r.domain !== options.domain) return;
    if (options.types?.length && !r.figure_types.some((t) => options.types?.includes(t))) return;
    if (options.minCitations && r.citations < options.minCitations) return;
    if (options.minYear && (r.year ?? 0) < options.minYear) return;
    if (options.withImageOnly && !r.image) return;
    if (options.software?.length && !r.software?.some((t) => options.software?.includes(t))) return;
    if (author && !r.authors?.some(author)) return;
    candidates.add(i);
  });
  if (candidates.size === 0) return [];

  if (options.mode === "visual" || options.mode === "multimodal") {
    if (!index.clip) {
      throw new Error(
        `The figure library in ${figlibDir()} has no image vectors. Rebuild it without --no-clip: \`npm run figlib:build\`.`,
      );
    }
  }
  const textual = options.mode !== "visual";
  const lex: Ranked[] = !textual || options.mode === "semantic" ? [] : lexical(index).rank(query, candidates);
  let visual: Ranked[] = [];
  if (options.mode === "visual" || options.mode === "multimodal") {
    const embed = options.clipText ?? (async (q: string) => ((await (await getClip()).text([q]))[0] as Float32Array));
    visual = rankVisual(index, await embed(query), candidates);
  }
  let dense: Ranked[] = [];
  if (textual && options.mode !== "lexical") {
    const [q] = await (await getEmbedder())([QUERY_PREFIX + query]);
    if (!q) throw new Error("The embedding model returned no vector for the query.");
    dense = [...candidates].map((i) => ({ index: i, score: dot(q, index.vectors, i * index.dims) })).sort((a, b) => b.score - a.score);
  }
  const fused =
    options.mode === "lexical"
      ? lex
      : options.mode === "semantic"
        ? dense
        : options.mode === "visual"
          ? visual
          : options.mode === "multimodal"
            ? fuseRankings(lex, dense, visual)
            : fuseRankings(lex, dense);

  const ranked = rerank(fused, index.records, options.mode === "hybrid" || options.mode === "multimodal");

  const perPaper = new Map<string, number>();
  const seen = new Set<string>(); // a figure harvested into two domains appears once
  const hits: FigureHit[] = [];
  for (const r of ranked) {
    const record = index.records[r.index] as FigureRecord;
    if (seen.has(record.id)) continue;
    const key = record.doi.toLowerCase();
    const n = perPaper.get(key) ?? 0;
    if (n >= MAX_PER_PAPER) continue;
    perPaper.set(key, n + 1);
    seen.add(record.id);
    hits.push({ ...record, rank: hits.length + 1, score: r.score, tier: journalTier(record.journal) });
    if (hits.length >= options.k) break;
  }
  return hits;
}
