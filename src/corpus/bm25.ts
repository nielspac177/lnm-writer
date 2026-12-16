/**
 * Okapi BM25 over passages, built in memory at first query (the corpus is a few
 * thousand passages, so this takes milliseconds and needs no stored index).
 *
 * The tokenizer keeps the jargon intact: "GSP1000", "R-map", "VTA", "MNI152"
 * survive as single tokens, which is the whole reason lexical search earns its
 * place next to embeddings in this literature.
 */

const K1 = 1.2;
const B = 0.75;

const STOP = new Set(
  "a an and are as at be by for from has have in is it its of on or that the this to was were which with we our not".split(" "),
);

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+(?:[-'][a-z0-9]+)*/g) ?? []).filter((t) => !STOP.has(t) && t.length > 1);
}

export class Bm25 {
  private readonly docs: Map<string, number>[];
  private readonly lengths: number[];
  private readonly avgLength: number;
  private readonly df = new Map<string, number>();

  constructor(texts: string[]) {
    this.docs = texts.map((text) => {
      const tf = new Map<string, number>();
      for (const token of tokenize(text)) tf.set(token, (tf.get(token) ?? 0) + 1);
      for (const token of tf.keys()) this.df.set(token, (this.df.get(token) ?? 0) + 1);
      return tf;
    });
    this.lengths = this.docs.map((tf) => [...tf.values()].reduce((a, b) => a + b, 0));
    this.avgLength = this.lengths.reduce((a, b) => a + b, 0) / Math.max(1, this.lengths.length);
  }

  /** Score documents (optionally only `candidates`); best first, zero scores dropped. */
  rank(query: string, candidates?: Set<number>): { index: number; score: number }[] {
    const terms = [...new Set(tokenize(query))];
    const n = this.docs.length;
    const scored: { index: number; score: number }[] = [];
    this.docs.forEach((tf, index) => {
      if (candidates && !candidates.has(index)) return;
      let score = 0;
      for (const term of terms) {
        const f = tf.get(term);
        if (!f) continue;
        const df = this.df.get(term) ?? 0;
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5));
        score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * (this.lengths[index] ?? 0)) / this.avgLength));
      }
      if (score > 0) scored.push({ index, score });
    });
    return scored.sort((a, b) => b.score - a.score);
  }
}
