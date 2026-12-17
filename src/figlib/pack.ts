/**
 * Export the shareable part of the local figure library into a fresh folder,
 * ready to be indexed and published as a release bundle.
 *
 *   npm run figlib:pack -- --out DIR
 *   LNM_FIGLIB_DIR=DIR npm run figlib:build
 *   tar -czf figlib-ccby.tar.gz -C DIR . && shasum -a 256 figlib-ccby.tar.gz > figlib-ccby.tar.gz.sha256
 *
 * Copies the harvested CC BY records (see share.ts), their images and the
 * annotations on them. View-only figures, curated entries and caches stay behind.
 */

import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";

import type { Annotations, FigureRecord } from "./schema.js";
import { shareableRecords } from "./share.js";
import { figlibDir, readJson, readJsonl, writeJson, writeJsonl } from "./store.js";

function main(): void {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--out");
  const out = i >= 0 ? argv[i + 1] : undefined;
  if (!out) {
    console.error("Usage: npm run figlib:pack -- --out DIR");
    process.exit(2);
  }
  if (existsSync(out) && readdirSync(out).length) {
    console.error(`${out} is not empty; give a new folder.`);
    process.exit(2);
  }
  const src = figlibDir();
  const kept = new Set<string>();
  const counts: Record<string, { figures: number; images: number }> = {};
  const recordsDir = join(src, "records");
  for (const file of existsSync(recordsDir) ? readdirSync(recordsDir).filter((f) => f.endsWith(".jsonl")) : []) {
    const records = shareableRecords(readJsonl<FigureRecord>(join(recordsDir, file))).map((r) => {
      if (!r.image) return r;
      const from = join(src, r.image);
      if (!existsSync(from)) {
        const { image: _missing, ...rest } = r;
        return rest as FigureRecord;
      }
      mkdirSync(dirname(join(out, r.image)), { recursive: true });
      copyFileSync(from, join(out, r.image));
      return r;
    });
    for (const r of records) kept.add(r.id);
    writeJsonl(join(out, "records", file), records);
    counts[basename(file, ".jsonl")] = { figures: records.length, images: records.filter((r) => r.image).length };
  }

  // Annotations on kept figures only.
  const annotationsDir = join(src, "annotations");
  for (const file of existsSync(annotationsDir) ? readdirSync(annotationsDir) : []) {
    if (file.endsWith(".json")) {
      const notes = readJson<Annotations>(join(annotationsDir, file), {});
      const keep = Object.fromEntries(Object.entries(notes).filter(([id]) => kept.has(id)));
      if (Object.keys(keep).length) writeJson(join(out, "annotations", file), keep);
    } else if (file.endsWith(".jsonl")) {
      const rows = readJsonl<{ id?: string }>(join(annotationsDir, file)).filter((row) => row.id && kept.has(row.id));
      if (rows.length) writeJsonl(join(out, "annotations", file), rows);
    }
  }

  const lines = Object.entries(counts).map(([d, c]) => `- ${d}: ${c.figures} figures, ${c.images} images`);
  writeFileSync(
    join(out, "ATTRIBUTION.md"),
    [
      "# lnm-writer figure library: CC BY subset",
      "",
      `Built ${new Date().toISOString().slice(0, 10)} from PubMed Central open-access articles.`,
      "",
      ...lines,
      "",
      "Every figure here was published under a Creative Commons Attribution (CC BY) license.",
      "Each record in records/*.jsonl carries the article's DOI, PMCID, journal, year and license URL.",
      "Reusing a figure requires crediting its source article (authors, title, journal, year, DOI) and its license.",
      "Captions and images remain the work of their authors; this bundle only collects them.",
      "",
    ].join("\n"),
  );
  console.log(`Packed into ${out}:\n${lines.join("\n")}`);
  console.log(`Next: LNM_FIGLIB_DIR=${out} npm run figlib:build`);
}

main();
