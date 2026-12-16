#!/usr/bin/env node
/**
 * Harvest exemplar figures from open-access (CC-BY) papers in high-impact
 * journals, via PubMed Central.
 *
 *   npm run figlib:harvest -- --domain ephys [--per-query 40] [--types raster,psth] [--no-images]
 *
 * For each figure type in knowledge/figlib-<domain>.json: search PMC for
 * CC-BY articles in the journals of knowledge/figlib-journals.json, fetch the
 * JATS, keep figures whose caption names a type of this domain, add OpenAlex
 * citation counts, and download the figure image from the PMC Open Access S3
 * bucket. Records merge into records/<domain>.jsonl; existing ids are updated.
 *
 * Network etiquette: NCBI at <= 3 requests/s (no API key), a generic
 * User-Agent, and nothing about the user in any request.
 */

import { createWriteStream, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { classifyTypes, detectColormap, isDomain, loadTaxonomy, pmcJournals } from "./classify.js";
import { parseArticle, splitArticles, type JatsArticle } from "./jats.js";
import type { Domain, FigureRecord, Taxonomy } from "./schema.js";
import { paths, readJson, readJsonl, writeJson, writeJsonl } from "./store.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const S3 = "https://pmc-oa-opendata.s3.amazonaws.com";
const OPENALEX = "https://api.openalex.org/works";
const HEADERS = { "User-Agent": "lnm-writer-figlib/0.1" };
const NCBI_GAP_MS = 350;
const FETCH_BATCH = 20;
const IMAGE_PREFERENCE = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".tif"];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let lastNcbi = 0;
async function ncbi(url: string): Promise<string> {
  const wait = lastNcbi + NCBI_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastNcbi = Date.now();
  return (await get(url)).text();
}

async function get(url: string, tries = 3): Promise<Response> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(60_000) });
      if (res.ok) return res;
      if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} for ${url}`);
      if (attempt >= tries) throw new Error(`HTTP ${res.status} for ${url}`);
    } catch (error) {
      if (attempt >= tries || String(error).includes("HTTP 4")) throw error;
    }
    await sleep(1000 * attempt * attempt);
  }
}

function args() {
  const argv = process.argv.slice(2);
  const value = (flag: string) => {
    const i = argv.indexOf(flag);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const domain = value("--domain") ?? "";
  if (!isDomain(domain)) {
    console.error("Usage: npm run figlib:harvest -- --domain ephys|neuroimaging [--per-query 40] [--types a,b] [--no-images]");
    process.exit(2);
  }
  return {
    domain: domain as Domain,
    perQuery: Number(value("--per-query") ?? 40),
    types: value("--types")?.split(",").map((s) => s.trim()).filter(Boolean),
    images: !argv.includes("--no-images"),
  };
}

async function searchPmc(query: string, retmax: number): Promise<string[]> {
  const journals = pmcJournals().map((j) => `"${j}"[journal]`).join(" OR ");
  const term = `(${journals}) AND (${query}) AND "cc by license"[filter]`;
  const url = `${EUTILS}/esearch.fcgi?db=pmc&retmode=json&sort=relevance&retmax=${retmax}&term=${encodeURIComponent(term)}`;
  const json = JSON.parse(await ncbi(url)) as { esearchresult?: { idlist?: string[] } };
  return json.esearchresult?.idlist ?? [];
}

async function fetchArticles(ids: string[]): Promise<JatsArticle[]> {
  const out: JatsArticle[] = [];
  for (let i = 0; i < ids.length; i += FETCH_BATCH) {
    const batch = ids.slice(i, i + FETCH_BATCH);
    try {
      const xml = await ncbi(`${EUTILS}/efetch.fcgi?db=pmc&id=${batch.join(",")}`);
      for (const article of splitArticles(xml)) out.push(parseArticle(article));
    } catch (error) {
      console.warn(`  efetch failed for ${batch.length} articles: ${String(error)}`);
    }
    process.stdout.write(`\r  fetched ${Math.min(i + FETCH_BATCH, ids.length)}/${ids.length} articles`);
  }
  process.stdout.write("\n");
  return out;
}

async function citations(dois: string[]): Promise<Map<string, number>> {
  const cacheFile = paths.cache("openalex.json");
  const cache = readJson<Record<string, number>>(cacheFile, {});
  for (const doi of dois) {
    const key = doi.toLowerCase();
    if (key in cache) continue;
    try {
      const res = await get(`${OPENALEX}/https://doi.org/${encodeURIComponent(doi)}?select=cited_by_count`, 2);
      cache[key] = ((await res.json()) as { cited_by_count?: number }).cited_by_count ?? 0;
    } catch {
      cache[key] = 0; // not in OpenAlex yet (very recent) or a transient error
    }
    await sleep(120);
  }
  writeJson(cacheFile, cache);
  return new Map(Object.entries(cache));
}

/** S3 keys for one article, latest version only ("PMC123.2/file.jpg" beats "PMC123.1/..."). */
async function s3Keys(pmcid: string): Promise<string[]> {
  const xml = await (await get(`${S3}/?list-type=2&prefix=${pmcid}.&max-keys=1000`)).text();
  const keys = [...xml.matchAll(/<Key>([^<]+)<\/Key>/g)].map((m) => m[1] as string);
  const version = (k: string) => Number(/^PMC\d+\.(\d+)\//.exec(k)?.[1] ?? 0);
  const latest = Math.max(0, ...keys.map(version));
  return keys.filter((k) => version(k) === latest);
}

function pickImage(keys: string[], graphic: string): string | undefined {
  const stem = graphic.replace(/\.[a-z0-9]+$/i, "");
  const candidates = keys.filter((k) => {
    const base = k.slice(k.indexOf("/") + 1);
    return base === graphic || base.replace(/\.[a-z0-9]+$/i, "") === stem;
  });
  const rank = (k: string) => {
    const i = IMAGE_PREFERENCE.findIndex((ext) => k.toLowerCase().endsWith(ext));
    return i < 0 ? 99 : i;
  };
  return candidates.sort((a, b) => rank(a) - rank(b))[0];
}

async function download(key: string, pmcid: string): Promise<string | undefined> {
  const name = key.slice(key.indexOf("/") + 1);
  const rel = join("images", pmcid, name);
  const abs = join(paths.images(), pmcid, name);
  if (existsSync(abs)) return rel;
  mkdirSync(join(paths.images(), pmcid), { recursive: true });
  const res = await get(`${S3}/${key.split("/").map(encodeURIComponent).join("/")}`);
  if (!res.body) return undefined;
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(abs));
  return rel;
}

function toRecords(article: JatsArticle, domain: Domain, tax: Taxonomy): FigureRecord[] {
  if (!article.pmcid || !article.doi) return [];
  const records: FigureRecord[] = [];
  for (const fig of article.figures) {
    const text = `${fig.title} ${fig.caption}`;
    const types = classifyTypes(text, tax);
    if (types.length === 0 || !fig.figId) continue;
    records.push({
      id: `${article.pmcid}-${fig.figId}`,
      domain,
      figure_types: types,
      message: fig.title || fig.caption.split(/(?<=\.)\s/)[0] || fig.label,
      caption: fig.caption,
      panels: fig.panels,
      colormap: detectColormap(text, tax),
      doi: article.doi,
      pmcid: article.pmcid,
      label: fig.label,
      title: article.title,
      journal: article.journal,
      year: article.year,
      citations: 0,
      license: article.license,
      source: "pmc-oa",
      ...(fig.graphic ? { image: fig.graphic } : {}), // the graphic name; resolved to a local path below
    });
  }
  return records;
}

async function main() {
  const opts = args();
  const tax = loadTaxonomy(opts.domain);
  const types = tax.types.filter((t) => !opts.types || opts.types.includes(t.id));
  if (types.length === 0) throw new Error(`No taxonomy types match --types ${opts.types?.join(",")}`);

  const ids = new Set<string>();
  for (const t of types) {
    const found = await searchPmc(t.query, opts.perQuery);
    found.forEach((id) => ids.add(id));
    console.log(`  ${t.id.padEnd(22)} ${String(found.length).padStart(4)} articles`);
  }
  console.log(`Fetching ${ids.size} unique articles from PMC ...`);
  const articles = await fetchArticles([...ids]);

  const fresh: FigureRecord[] = [];
  let skippedLicense = 0;
  for (const article of articles) {
    if (!article.ccby) {
      skippedLicense += 1; // the esearch filter should prevent this; never keep a non-CC-BY caption
      continue;
    }
    fresh.push(...toRecords(article, opts.domain, tax));
  }
  console.log(`${fresh.length} figures of this domain in ${articles.length - skippedLicense} CC-BY articles (${skippedLicense} non-CC-BY skipped)`);

  const cites = await citations([...new Set(fresh.map((r) => r.doi))]);
  for (const r of fresh) r.citations = cites.get(r.doi.toLowerCase()) ?? 0;

  if (opts.images) {
    const byArticle = new Map<string, FigureRecord[]>();
    for (const r of fresh) byArticle.set(r.pmcid as string, [...(byArticle.get(r.pmcid as string) ?? []), r]);
    let n = 0;
    let got = 0;
    for (const [pmcid, recs] of byArticle) {
      n += 1;
      try {
        const keys = await s3Keys(pmcid);
        for (const r of recs) {
          const key = r.image ? pickImage(keys, r.image) : undefined;
          const local = key ? await download(key, pmcid) : undefined;
          if (local) {
            r.image = local;
            got += 1;
          } else delete r.image;
        }
      } catch (error) {
        console.warn(`\n  images failed for ${pmcid}: ${String(error)}`);
        recs.forEach((r) => delete r.image);
      }
      process.stdout.write(`\r  images: ${n}/${byArticle.size} articles, ${got} figures`);
    }
    process.stdout.write("\n");
  } else {
    fresh.forEach((r) => delete r.image);
  }

  const file = paths.records(opts.domain);
  const merged = new Map(readJsonl<FigureRecord>(file).map((r) => [r.id, r]));
  for (const r of fresh) {
    const old = merged.get(r.id);
    const image = r.image ?? old?.image;
    merged.set(r.id, { ...old, ...r, ...(image ? { image } : {}) });
  }
  const rows = [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
  writeJsonl(file, rows);
  console.log(`Wrote ${rows.length} figures (${fresh.length} from this run) to ${file}. Next: annotate, then \`npm run figlib:build\`.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
