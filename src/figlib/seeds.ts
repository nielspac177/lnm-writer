#!/usr/bin/env node
/**
 * Resolve the papers a figure-library domain should be harvested from into a
 * list of PMCIDs, for `figlib:harvest -- --pmcids FILE`.
 *
 *   npm run figlib:seeds -- --domain neuroimaging \
 *     [--search seeds/neuroimaging-search.jsonl] [--selected selected.jsonl] \
 *     [--corpus DIR] [--papers DIR]
 *
 * --search    JSONL from the literature search: {doi, pmcid|null, ...}
 * --selected  JSONL of a corpus selection: {doi, pmcid|null, ...}
 * --corpus    folder whose file names encode DOIs: 10.1001_jamaneurol.2023.0001.txt
 * --papers    folder of PDFs; the DOI is read from the first pages (pdftotext)
 *
 * All inputs are read only. DOIs without a PMCID are looked up with the NCBI ID
 * converter. Writes seeds/<domain>-pmcids.txt (one PMCID per line) and
 * seeds/<domain>-unresolved.txt (DOIs or files that have no PMCID).
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";
import { writeFileSync, mkdirSync } from "node:fs";

import { findDoi } from "../corpus/chunk.js";
import { isDomain } from "./classify.js";
import { figlibDir, readJsonl } from "./store.js";

const IDCONV = "https://www.ncbi.nlm.nih.gov/pmc/utils/idconv/v1.0/";
const HEADERS = { "User-Agent": "lnm-writer-figlib/0.1" };
const BATCH = 100;

/** `10.1001_jamaneurol.2023.0001.txt` → `10.1001/jamaneurol.2023.0001`; undefined for other names. */
export function doiFromCorpusName(name: string): string | undefined {
  const stem = basename(name, extname(name));
  const m = /^(10\.\d{4,9})_(.+)$/.exec(stem);
  return m ? `${m[1]}/${m[2]}`.toLowerCase() : undefined;
}

/** Normalise a PMCID to `PMC123`; undefined when absent or malformed. */
export function normalizePmcid(raw: unknown): string | undefined {
  if (typeof raw !== "string" && typeof raw !== "number") return undefined;
  const m = /^(?:PMC)?(\d+)$/i.exec(String(raw).trim());
  return m ? `PMC${m[1]}` : undefined;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function idconv(dois: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < dois.length; i += BATCH) {
    const batch = dois.slice(i, i + BATCH);
    const url = `${IDCONV}?format=json&tool=lnm-writer-figlib&ids=${batch.map(encodeURIComponent).join(",")}`;
    try {
      const res = await fetch(url, { headers: HEADERS });
      const json = (await res.json()) as { records?: { doi?: string; pmcid?: string }[] };
      for (const r of json.records ?? []) {
        const pmcid = normalizePmcid(r.pmcid);
        if (r.doi && pmcid) out.set(r.doi.toLowerCase(), pmcid);
      }
    } catch (error) {
      console.warn(`  idconv failed for ${batch.length} DOIs: ${String(error)}`);
    }
    await sleep(400);
  }
  return out;
}

function doiFromPdf(file: string): string | undefined {
  try {
    const text = execFileSync("pdftotext", ["-l", "3", file, "-"], { encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
    return findDoi(text)?.toLowerCase();
  } catch {
    return undefined;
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
    console.error("Usage: npm run figlib:seeds -- --domain ephys|neuroimaging [--search F] [--selected F] [--corpus DIR] [--papers DIR]");
    process.exit(2);
  }
  return { domain, search: value("--search"), selected: value("--selected"), corpus: value("--corpus"), papers: value("--papers") };
}

async function main() {
  const opts = args();
  const pmcids = new Set<string>();
  const dois = new Set<string>(); // still need a PMCID
  const unresolved: string[] = [];

  for (const file of [opts.search, opts.selected]) {
    if (!file) continue;
    if (!existsSync(file)) throw new Error(`No such file: ${file}`);
    const rows = readJsonl<{ doi?: string; pmcid?: string | null }>(file);
    for (const r of rows) {
      const pmcid = normalizePmcid(r.pmcid);
      if (pmcid) pmcids.add(pmcid);
      else if (r.doi) dois.add(r.doi.toLowerCase());
    }
    console.log(`  ${basename(file)}: ${rows.length} papers`);
  }
  if (opts.corpus) {
    const names = readdirSync(opts.corpus).filter((n) => !n.startsWith("."));
    let n = 0;
    for (const name of names) {
      const doi = doiFromCorpusName(name);
      if (doi && !dois.has(doi)) {
        dois.add(doi);
        n += 1;
      }
    }
    console.log(`  ${opts.corpus}: ${n} DOIs from file names`);
  }
  if (opts.papers) {
    for (const name of readdirSync(opts.papers).filter((n) => n.toLowerCase().endsWith(".pdf") && !n.startsWith("."))) {
      const doi = doiFromPdf(join(opts.papers, name));
      if (doi) dois.add(doi);
      else unresolved.push(`no DOI found: ${name}`);
    }
  }

  console.log(`Resolving ${dois.size} DOIs to PMCIDs ...`);
  const found = await idconv([...dois]);
  for (const doi of dois) {
    const pmcid = found.get(doi);
    if (pmcid) pmcids.add(pmcid);
    else unresolved.push(doi);
  }

  const dir = join(figlibDir(), "seeds");
  mkdirSync(dir, { recursive: true });
  const out = join(dir, `${opts.domain}-pmcids.txt`);
  writeFileSync(out, [...pmcids].sort().join("\n") + "\n");
  writeFileSync(join(dir, `${opts.domain}-unresolved.txt`), unresolved.join("\n") + (unresolved.length ? "\n" : ""));
  console.log(`Wrote ${pmcids.size} PMCIDs to ${out} (${unresolved.length} without a PMCID)`);
}

// Run only as a CLI, so the tests can import the pure helpers.
if (process.argv[1] && basename(process.argv[1]) === "seeds.js") {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
