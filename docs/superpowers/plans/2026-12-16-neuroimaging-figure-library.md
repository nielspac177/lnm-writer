# Neuroimaging figure library Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the neuroimaging domain to the shared figure library (`src/figlib/`, tool `lnm_find_figures`), with images for every PMC-OA figure, a CLIP visual channel, seeded from the new literature search, the user's corpus and lnm_papers.

**Architecture:** Builds on branch `claude/ephys-figure-library-bfc64d` (the ephys session's core: schema, JATS parser, harvest, build, BM25+bge RRF search with journal/citation prior). This branch adds data (`knowledge/figlib-neuroimaging.json`), a seed resolver, an all-OA harvest mode with a `reusable` flag, a CLIP image channel, and the skill.

**Tech Stack:** TypeScript ESM, Node ≥ 18, `@huggingface/transformers` (bge + `Xenova/clip-vit-base-patch32`), node:test, NCBI E-utilities + idconv, OpenAlex, PMC OA S3.

**Spec:** `docs/superpowers/specs/2026-12-16-figure-library-design.md` (+ the core's `docs/superpowers/specs/2026-12-16-figlib-design.md`)

## Global Constraints

- Nothing from papers (captions, images, index, seeds) in the repo; all under `~/.lnm-writer/figlib` (`LNM_FIGLIB_DIR`).
- Images for every PMC-OA figure; `reusable: true` only when the licence is CC-BY.
- Never modify, move or delete anything in `/Volumes/Niels_mac/lnm_corpus` or `/Volumes/Niels_mac/lnm_papers` (read only).
- No personal data in outside requests; User-Agent `lnm-writer-figlib`; NCBI ≥ 340 ms apart.
- Never commit `lnmfig.egg-info`. `npm run build`, `npm run test:unit`, `node test/smoke.mjs` pass.
- Commits end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Non-CC-BY OA figure → image saved, `reusable: false`, tool says "OA, not CC-BY: view only, do not reuse".
2. Index built without CLIP vectors (old index, or `--no-clip`) → `mode: "visual"` errors naming `figlib:build`; hybrid still works.
3. Curated / no-image records in a CLIP-enabled index → still rank in hybrid via the text channels.
4. Seed DOI with no PMCID or not OA → listed in `seeds/unresolved.txt`, harvest continues.
5. Ephys caption mentioning "connectivity" → not classified neuroimaging (domain comes from the run, not keywords).

---

### Task 0: Base on the shared core
- [ ] When the ephys PR exists, rebase this branch onto `claude/ephys-figure-library-bfc64d` (only docs here until then). `npm run build && npm run test:unit` pass.

### Task 1: Neuroimaging taxonomy
**Files:** Create `knowledge/figlib-neuroimaging.json` (same shape as `figlib-ephys.json`); Test `test/figlib-neuroimaging.test.mjs`.
Types (id): `glass_brain`, `surface_render`, `slice_montage`, `lesion_overlap`, `network_map`, `convergence`, `sweet_spot`, `fiber_filtering`, `connectivity_matrix`, `connectogram`, `disconnectome`, `lesion_symptom`, `prediction_scatter`, `forest_plot`, `flatmap`, `pipeline_schematic`. Families: lesion, dbs, connectome, stats. Colormaps: hot, red_blue (diverging), viridis, jet, grayscale.
- [ ] Test: `"Lesion network mapping: lesions connect to a common network"` ⊇ `network_map`; `"Volumes of tissue activated and probabilistic sweet spot"` ⊇ `sweet_spot`; `"Overlap of lesion locations across patients"` ⊇ `lesion_overlap`; `"Predicted versus observed improvement"` ⊇ `prediction_scatter`; `"Raster plot of units"` → `[]`.
- [ ] Commit.

### Task 2: Seed resolver
**Files:** Create `src/figlib/seeds.ts` (script `figlib:seeds`).
**Produces:** `doiFromCorpusName(name): string | undefined` (`10.1001_jamaneurol.2023.0001.txt` → `10.1001/jamaneurol.2023.0001`); CLI `--search FILE --selected FILE --corpus DIR --papers DIR` → `seeds/neuroimaging-pmcids.txt` (OA PMCIDs) and `seeds/unresolved.txt`. lnm_papers DOIs via `findDoi(pdftotext)`; DOI→PMCID via idconv, batches of 100.
- [ ] Test `doiFromCorpusName` (two DOIs, one non-DOI name → undefined). Commit.

### Task 3: All-OA harvest + `reusable` (edits core files)
**Files:** Modify `src/figlib/schema.ts` (`reusable?: boolean`), `src/figlib/harvest.ts` (`--pmcids FILE` skips esearch; `--license oa|ccby`, default `ccby` so ephys is unchanged; with `oa` keep non-CC-BY articles and images, `reusable = ccby`), `src/tools/figlib.ts` (licence line).
- [ ] Unit test on the pure record-building function: non-CC-BY article, `oa` → kept, `reusable: false`; `ccby` → dropped. Commit.

### Task 4: CLIP channel
**Files:** Create `src/figlib/clip.ts`: `getClip(): Promise<{ image(paths: string[]): Promise<Float32Array[]>; text(q: string[]): Promise<Float32Array[]> }>` (512-d, L2-normalised). Modify `store.ts` (`paths.clip()` = `clip.f32`; index meta `clip?: { model, dims, rows: number[] }` row → record index), `build.ts` (`--no-clip`; embed records with a local image), `search.ts` (mode `"visual"`; hybrid fuses a third ranking when CLIP exists; extend `fuseRankings` to n lists if it takes two).
- [ ] Test (no model): synthetic index, 3 records, CLIP rows for 2, injected query vector → visual ranks only imaged records; hybrid keeps the no-image record. Commit.

### Task 5: Skill
**Files:** Create `skills/lnm-imaging-figures/SKILL.md`; Modify `scripts/sync-knowledge.mjs` (ship the neuroimaging taxonomy), README section.
Content: query by message; read hits (reusable vs view-only); adapt, don't copy; cite the DOI; curation loop (seeds → harvest `--license oa` → view top images → `annotations/neuroimaging.json` → build); hand off to `lnm-figures` for rendering.
- [ ] `npm run sync && npm run build` pass. Commit.

### Task 6: Seed the real library (not committed)
- [ ] seeds → harvest → build; Claude views the top ~150 images by citations and writes annotations; rebuild; 5 queries return sensible figures.

### Task 7: PR
- [ ] Push, open the PR stacked on the ephys PR (body ends with the Claude Code line); link in the notes folder.
