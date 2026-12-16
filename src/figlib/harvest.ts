#!/usr/bin/env node
/**
 * Harvest exemplar figures from open-access (CC-BY) papers in high-impact
 * journals, via PubMed Central.
 *
 *   npm run figlib:harvest -- --domain ephys [--license ccby|open] [--per-query 40] [--types raster,psth] [--no-images]
 *
 * --license ccby (default) keeps only reusable CC-BY figures. --license open
 * keeps every open-access figure locally and marks non-CC-BY ones view-only
 * (reusable: false); their captions and images never leave this machine.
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

import { createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { isDomain, loadTaxonomy, pmcJournals } from "./classify.js";
import { parseArticle, splitArticles, type JatsArticle } from "./jats.js";
import { mergeRecords, pickImage, readPmcidFile, toRecords, type LicenseMode } from "./records.js";
import type { Domain, FigureRecord } from "./schema.js";
import { paths, readJson, readJsonl, writeJson, writeJsonl } from "./store.js";

const EUTILS = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils";
const S3 = "https://pmc-oa-opendata.s3.amazonaws.com";
const OPENALEX = "https://api.openalex.org/works";
const HEADERS = { "User-Agent": "lnm-writer-figlib/0.1" };
const NCBI_GAP_MS = 350;
const FETCH_BATCH = 20;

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
    console.error(
      "Usage: npm run figlib:harvest -- --domain ephys|neuroimaging [--license ccby|open] [--per-query 40] [--types a,b] [--no-images] [--pmcids FILE]",
    );
    process.exit(2);
  }
  const raw = value("--license") ?? "ccby";
  const license = raw === "oa" ? "open" : raw; // "oa" is an alias
  if (license !== "ccby" && license !== "open") {
    console.error(`--license must be ccby or open, not ${license}`);
    process.exit(2);
  }
  return {
    domain: domain as Domain,
    license: license as LicenseMode,
    perQuery: Number(value("--per-query") ?? 40),
    types: value("--types")?.split(",").map((s) => s.trim()).filter(Boolean),
    images: !argv.includes("--no-images"),
    pmcids: value("--pmcids"),
  };
}

async function searchPmc(query: string, retmax: number, license: LicenseMode): Promise<string[]> {
  const journals = pmcJournals().map((j) => `"${j}"[journal]`).join(" OR ");
  const filter = license === "ccby" ? `"cc by license"[filter]` : `"open access"[filter]`;
  const term = `(${journals}) AND (${query}) AND ${filter}`;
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
    } catch (error) {
      // A 404 is an answer (not in OpenAlex yet); a 429/5xx/timeout is not: leave it for the next run.
      if (String(error).includes("HTTP 404")) cache[key] = 0;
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

async function download(key: string, pmcid: string): Promise<string | undefined> {
  const name = key.slice(key.indexOf("/") + 1);
  const rel = join("images", pmcid, name);
  const abs = join(paths.images(), pmcid, name);
  if (existsSync(abs)) return rel;
  mkdirSync(join(paths.images(), pmcid), { recursive: true });
  const res = await get(`${S3}/${key.split("/").map(encodeURIComponent).join("/")}`);
  if (!res.body) return undefined;
  // Write to .part and rename: an interrupted download must not look finished to the next run.
  const part = `${abs}.part`;
  try {
    await pipeline(Readable.fromWeb(res.body as never), createWriteStream(part));
  } catch (error) {
    rmSync(part, { force: true });
    throw error;
  }
  renameSync(part, abs);
  return rel;
}

async function main() {
  const opts = args();
  const tax = loadTaxonomy(opts.domain);
  const types = tax.types.filter((t) => !opts.types || opts.types.includes(t.id));
  if (types.length === 0) throw new Error(`No taxonomy types match --types ${opts.types?.join(",")}`);

  const ids = new Set<string>();
  if (opts.pmcids) {
    // A seed list (npm run figlib:seeds) replaces the per-type PMC searches.
    readPmcidFile(readFileSync(opts.pmcids, "utf8")).forEach((id) => ids.add(id));
    console.log(`  ${ids.size} articles from ${opts.pmcids}`);
  } else {
    for (const t of types) {
      const found = await searchPmc(t.query, opts.perQuery, opts.license);
      found.forEach((id) => ids.add(id));
      console.log(`  ${t.id.padEnd(22)} ${String(found.length).padStart(4)} articles`);
    }
  }
  console.log(`Fetching ${ids.size} unique articles from PMC ...`);
  const articles = await fetchArticles([...ids]);

  const fresh: FigureRecord[] = [];
  let skippedLicense = 0;
  for (const article of articles) {
    const recs = toRecords(article, opts.domain, tax, opts.license);
    if (opts.license === "ccby" && !article.ccby) skippedLicense += 1;
    fresh.push(...recs);
  }
  const viewOnly = fresh.filter((r) => !r.reusable).length;
  console.log(
    `${fresh.length} figures of this domain from ${articles.length - skippedLicense} articles` +
      (opts.license === "ccby" ? ` (${skippedLicense} non-CC-BY articles skipped)` : ` (${viewOnly} view-only, not CC-BY)`),
  );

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
  const rows = mergeRecords(readJsonl<FigureRecord>(file), fresh);
  writeJsonl(file, rows);
  console.log(`Wrote ${rows.length} figures (${fresh.length} from this run) to ${file}. Next: annotate, then \`npm run figlib:build\`.`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
