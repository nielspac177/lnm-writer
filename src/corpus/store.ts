/**
 * The corpus index: where it lives, its on-disk format, and the embedding model.
 *
 * The index sits OUTSIDE this repository (default ~/.lnm-writer/corpus) on
 * purpose: it holds text from copyrighted papers, and the published package
 * promises it contains none. Each user builds their own from PDFs they hold.
 *
 *   corpus.json   { version, model, dims, built, papers[], passages[] }
 *   vectors.f32   passages.length x dims little-endian float32, L2-normalised
 */

import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";

export const INDEX_VERSION = 1;
export const EMBED_MODEL = "Xenova/bge-small-en-v1.5";
export const EMBED_DIMS = 384;
/** bge models are trained with this prefix on queries, and none on passages. */
export const QUERY_PREFIX = "Represent this sentence for searching relevant passages: ";

export interface PaperRecord {
  id: string; // short stable slug
  title: string;
  doi?: string;
  year?: number;
  firstAuthor?: string;
  venue?: string;
  file: string; // source file name, not a path
  passages: number;
}

export interface PassageRecord {
  paper: string; // PaperRecord.id
  section: string;
  page: number;
  text: string;
}

export interface CorpusIndex {
  version: number;
  model: string;
  dims: number;
  built: string; // ISO 8601
  papers: PaperRecord[];
  passages: PassageRecord[];
  vectors: Float32Array; // passages.length * dims
}

export function corpusDir(): string {
  return resolve(process.env.LNM_CORPUS_DIR ?? join(homedir(), ".lnm-writer", "corpus"));
}

export function modelCacheDir(): string {
  return resolve(process.env.LNM_MODEL_CACHE ?? join(homedir(), ".cache", "lnm-writer", "models"));
}

let cached: CorpusIndex | null | undefined;

/** Load the index once per process; null when none has been built. */
export function loadCorpus(): CorpusIndex | null {
  if (cached !== undefined) return cached;
  const dir = corpusDir();
  const meta = join(dir, "corpus.json");
  const vec = join(dir, "vectors.f32");
  if (!existsSync(meta) || !existsSync(vec)) return (cached = null);

  const parsed = JSON.parse(readFileSync(meta, "utf8")) as Omit<CorpusIndex, "vectors">;
  if (parsed.version !== INDEX_VERSION) {
    throw new Error(
      `Corpus index at ${dir} is version ${parsed.version}; this server reads version ${INDEX_VERSION}. Rebuild it with \`npm run corpus:build -- <folder>\`.`,
    );
  }
  const buf = readFileSync(vec);
  // Copy into an aligned buffer: Node's Buffer pool can hand back an offset that is not a multiple of 4.
  const vectors = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  if (vectors.length !== parsed.passages.length * parsed.dims) {
    throw new Error(
      `Corpus index at ${dir} is inconsistent: ${parsed.passages.length} passages but ${vectors.length / parsed.dims} vectors. Rebuild it.`,
    );
  }
  return (cached = { ...parsed, vectors });
}

type Embedder = (texts: string[]) => Promise<Float32Array[]>;
let embedderPromise: Promise<Embedder> | undefined;

/**
 * Lazily load the embedding model. The first call downloads ~35 MB into the
 * model cache and takes a few seconds; later calls in the same process reuse it.
 */
export function getEmbedder(): Promise<Embedder> {
  embedderPromise ??= (async () => {
    const { pipeline, env } = await import("@huggingface/transformers");
    env.cacheDir = modelCacheDir();
    const extract = await pipeline("feature-extraction", EMBED_MODEL, { dtype: "q8" });
    return async (texts: string[]) => {
      const out = await extract(texts, { pooling: "cls", normalize: true });
      const flat = out.data as Float32Array;
      return texts.map((_, i) => flat.slice(i * EMBED_DIMS, (i + 1) * EMBED_DIMS));
    };
  })();
  return embedderPromise;
}
