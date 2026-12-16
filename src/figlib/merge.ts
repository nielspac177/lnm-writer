/**
 * Merge harvested records, curated entries and annotations into one library.
 *
 * Kept apart from build.ts (which runs on import) so it can be unit-tested.
 *
 * Sources, applied in this order (later wins):
 *   records/*.jsonl              harvested FigureRecords
 *   curated/*.json               arrays of hand-written records
 *   annotations/*.json           objects keyed by record id
 *   annotations/*.jsonl          one {id, ...fields} per line
 *   annotations.jsonl            same, at the library root (sidecar)
 *
 * A paper can be harvested into two domains (a DBS paper with imaging and LFP
 * panels), giving two records with the same id. Records are therefore keyed
 * by domain and id. An annotation file named after a domain, or starting with
 * it and a hyphen (annotations/neuroimaging.json, annotations/ephys-dbs.json),
 * applies to that domain only; any other annotation applies to every record
 * with that id.
 */

import { existsSync, readdirSync } from "node:fs";
import { basename, extname, join } from "node:path";

import { isDomain } from "./classify.js";
import { DOMAINS, type Annotation, type Annotations, type FigureRecord } from "./schema.js";
import { figlibDir, readJson, readJsonl } from "./store.js";

const CC_BY = /creativecommons\.org\/licenses\/by\/[\d.]+/i;

function listFiles(dir: string, ext: string): string[] {
  return existsSync(dir)
    ? readdirSync(dir)
        .filter((f) => f.endsWith(ext) && !f.startsWith("."))
        .sort()
        .map((f) => join(dir, f))
    : [];
}

/** Fill the fields a hand-written entry may leave out; reject what cannot be cited. */
function normalizeCurated(raw: Partial<FigureRecord>, file: string): FigureRecord | undefined {
  if (!raw.id || !raw.doi || !raw.domain || !isDomain(raw.domain) || !raw.message) {
    console.warn(`  skip curated entry without id, doi, domain or message in ${file}: ${JSON.stringify(raw).slice(0, 120)}`);
    return undefined;
  }
  const record = {
    figure_types: [],
    caption: "",
    panels: [],
    journal: "",
    citations: 0,
    license: "unknown",
    ...raw,
    source: "curated",
  } as FigureRecord;
  record.reusable = CC_BY.test(record.license);
  // A curated entry is usually paywalled: never point at a local image unless it is CC-BY.
  if (!record.reusable) delete record.image;
  return record;
}

/** Every annotation from the three annotation sources, in application order. */
function readAnnotations(dir: string): [string, Annotation, string][] {
  const out: [string, Annotation, string][] = []; // [id, note, file]
  const annotationsDir = join(dir, "annotations");
  for (const file of listFiles(annotationsDir, ".json")) {
    for (const [id, note] of Object.entries(readJson<Annotations>(file, {}))) out.push([id, note, file]);
  }
  for (const file of [...listFiles(annotationsDir, ".jsonl"), join(dir, "annotations.jsonl")]) {
    for (const row of readJsonl<Annotation & { id?: string }>(file)) {
      const { id, ...note } = row;
      if (id) out.push([id, note, file]);
      else console.warn(`  annotation line without id in ${file}`);
    }
  }
  return out;
}

const key = (r: { domain: string; id: string }) => `${r.domain}\u0000${r.id}`;

/** The domain an annotation file is scoped to, from its name; undefined = all domains. */
function fileDomain(file: string): string | undefined {
  const stem = basename(file, extname(file));
  return DOMAINS.find((d) => stem === d || stem.startsWith(`${d}-`));
}

export function mergeLibrary(dir: string = figlibDir()): { records: FigureRecord[]; annotated: number; curated: number } {
  const byId = new Map<string, FigureRecord>(); // keyed by domain + id
  for (const file of listFiles(join(dir, "records"), ".jsonl")) {
    for (const r of readJsonl<FigureRecord>(file)) byId.set(key(r), r);
  }
  let curated = 0;
  for (const file of listFiles(join(dir, "curated"), ".json")) {
    for (const raw of readJson<Partial<FigureRecord>[]>(file, [])) {
      const r = normalizeCurated(raw, file);
      if (r) {
        byId.set(key(r), r);
        curated += 1;
      }
    }
  }
  const keysById = new Map<string, string[]>();
  for (const [k, r] of byId) keysById.set(r.id, [...(keysById.get(r.id) ?? []), k]);
  const annotatedIds = new Set<string>();
  for (const [id, note, file] of readAnnotations(dir)) {
    const scope = fileDomain(file);
    const targets = (keysById.get(id) ?? []).filter((k) => !scope || byId.get(k)?.domain === scope);
    if (targets.length === 0) {
      console.warn(`  annotation for unknown record ${id} (${file})`);
      continue;
    }
    for (const k of targets) {
      byId.set(k, { ...(byId.get(k) as FigureRecord), ...note, annotated_by: note.annotated_by ?? "claude" });
      annotatedIds.add(k);
    }
  }
  const records = [...byId.values()]
    .filter((r) => r.doi)
    .sort((a, b) => a.id.localeCompare(b.id) || a.domain.localeCompare(b.domain));
  return { records, annotated: annotatedIds.size, curated };
}
