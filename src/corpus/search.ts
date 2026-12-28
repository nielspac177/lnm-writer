/**
 * Query the corpus index: filter, rank lexically and densely, fuse.
 */

import { Bm25 } from "./bm25.js";
import { fuseRankings, type Ranked } from "./fuse.js";
import { QUERY_PREFIX, getEmbedder, loadCorpus, type CorpusIndex, type PassageRecord, type PaperRecord } from "./store.js";

export type SearchMode = "hybrid" | "lexical" | "semantic";

/** Most passages one paper may contribute to a result, unless filtered to that paper. */
const MAX_PER_PAPER = 2;

export interface SearchOptions {
  k: number;
  papers?: string[]; // PaperRecord.id values
  sections?: string[]; // canonical section names
  mode: SearchMode;
}

export interface SearchHit extends PassageRecord {
  rank: number;
  score: number;
  title: string;
  doi?: string;
  year?: number;
  firstAuthor?: string;
}

let bm25: { corpus: CorpusIndex; index: Bm25 } | undefined;

function lexicalIndex(corpus: CorpusIndex): Bm25 {
  if (bm25?.corpus !== corpus) bm25 = { corpus, index: new Bm25(corpus.passages.map((p) => p.text)) };
  return bm25.index;
}

function dot(a: Float32Array, b: Float32Array, offset: number): number {
  let s = 0;
  for (let i = 0; i < a.length; i += 1) s += (a[i] ?? 0) * (b[offset + i] ?? 0);
  return s;
}

/** Throws a message that tells the agent exactly how to build the index. */
export function requireCorpus(): CorpusIndex {
  const corpus = loadCorpus();
  if (!corpus) {
    throw new Error(
      "No corpus index is built. Build one from a folder of papers (PDF or pdftotext .md/.txt): " +
        "`npm run corpus:build -- /path/to/papers` in the lnm-writer repository. " +
        "The index is stored in ~/.lnm-writer/corpus (override with LNM_CORPUS_DIR) and never inside the package.",
    );
  }
  return corpus;
}

export function listPapers(): PaperRecord[] {
  return requireCorpus().papers;
}

export async function searchCorpus(query: string, options: SearchOptions): Promise<SearchHit[]> {
  const corpus = requireCorpus();
  const known = new Set(corpus.papers.map((p) => p.id));
  const unknown = (options.papers ?? []).filter((id) => !known.has(id));
  if (unknown.length) throw new Error(`Unknown paper id(s): ${unknown.join(", ")}. Call lnm_list_corpus for valid ids.`);

  const sections = options.sections?.map((s) => s.toLowerCase());
  const candidates = new Set<number>();
  corpus.passages.forEach((p, i) => {
    if (options.papers?.length && !options.papers.includes(p.paper)) return;
    if (sections?.length && !sections.includes(p.section)) return;
    candidates.add(i);
  });
  if (candidates.size === 0) return [];

  const lexical: Ranked[] = options.mode === "semantic" ? [] : lexicalIndex(corpus).rank(query, candidates);
  let dense: Ranked[] = [];
  if (options.mode !== "lexical") {
    const [q] = await (await getEmbedder())([QUERY_PREFIX + query]);
    if (!q) throw new Error("The embedding model returned no vector for the query.");
    dense = [...candidates]
      .map((index) => ({ index, score: dot(q, corpus.vectors, index * corpus.dims) }))
      .sort((a, b) => b.score - a.score);
  }

  const ranked = options.mode === "lexical" ? lexical : options.mode === "semantic" ? dense : fuseRankings(lexical, dense);

  // Overlapping passages from one page of one paper otherwise fill the list; a
  // claim about "how the field does it" needs several papers. Uncapped when the
  // caller has narrowed to a single paper on purpose.
  const cap = options.papers?.length === 1 ? Infinity : MAX_PER_PAPER;
  const perPaper = new Map<string, number>();
  const diverse = ranked.filter((r) => {
    const paper = corpus.passages[r.index]?.paper ?? "";
    const n = perPaper.get(paper) ?? 0;
    if (n >= cap) return false;
    perPaper.set(paper, n + 1);
    return true;
  });

  const papers = new Map(corpus.papers.map((p) => [p.id, p]));
  return diverse.slice(0, options.k).map((r, i) => {
    const passage = corpus.passages[r.index] as PassageRecord;
    const paper = papers.get(passage.paper);
    return {
      ...passage,
      rank: i + 1,
      score: r.score,
      title: paper?.title ?? passage.paper,
      doi: paper?.doi,
      year: paper?.year,
      firstAuthor: paper?.firstAuthor,
    };
  });
}
