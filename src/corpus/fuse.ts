/**
 * Hybrid ranking: combine the lexical (BM25) and dense (embedding) rankings
 * into one list.
 *
 * The two scores live on incomparable scales (BM25 is unbounded, cosine is in
 * [-1, 1]), so fusion works on RANKS: Reciprocal Rank Fusion (Cormack et al.,
 * SIGIR 2009). It needs no score calibration and no tuning per corpus.
 */

export interface Ranked {
  index: number; // passage index into corpus.passages
  score: number; // the retriever's own score; only the order is guaranteed comparable
}

/**
 * Damping constant. Larger k flattens the gap between rank 1 and rank 10, so
 * a passage both retrievers rank moderately beats one only a single retriever
 * ranks first. 60 is the published default and holds up across collections.
 */
const RRF_K = 60;

/**
 * Merge best-first rankings into one best-first list.
 *
 * Each passage scores sum(1 / (k + rank)) over the rankings it appears in. A
 * passage missing from one ranking (BM25 omits passages sharing no query term)
 * simply gets no contribution from it, rather than a guessed rank: the absence
 * is itself evidence that the exact jargon is not there.
 *
 * @param rankings  two or more rankings, best first, e.g. BM25 then embeddings
 *                  (a third, such as CLIP image similarity, may cover fewer items)
 * @returns         fused ranking, best first, each passage once, `score` = fused score
 */
export function fuseRankings(...rankings: Ranked[][]): Ranked[] {
  const fused = new Map<number, number>();
  for (const ranking of rankings) {
    ranking.forEach(({ index }, position) => {
      fused.set(index, (fused.get(index) ?? 0) + 1 / (RRF_K + position + 1));
    });
  }
  return [...fused.entries()]
    .map(([index, score]) => ({ index, score }))
    .sort((a, b) => b.score - a.score || a.index - b.index);
}
