# Neuroimaging figure library — design

Date: 2026-12-16 · Status: approach A approved; shared core with the ephys session pending its reply

## Intent
A searchable library of high-impact neuroimaging figures. The user describes the message a
figure must carry ("lesions and DBS sites converge on one circuit") and gets published
figures that already carry it well: image, caption, why it works, DOI, licence.

## Goals
- Find example figures by message (text), by look (CLIP), or both.
- Every hit carries DOI, PMCID, journal, year, citations, licence and a reusable flag.
- Local image for every PMC open-access figure; CC-BY marked reusable.
- Annotation: keyword rules on the caption for all figures (figure types, colormap, panel
  count); Claude vision annotations ("what it communicates", "why it works") for the most
  cited, merged from a sidecar file.

## Non-goals / anti-goals
- Nothing from the corpus (text, images, index) enters the public repo.
- No sci-hub, no PDF image cropping in v1, no Zotero writes.
- Not a substitute for the user checking a licence before reusing an image.

## Sources
1. Seed list from a new literature search (Undermind, reviewpyper, lit-review,
   literature-review, deep-research) → `~/.lnm-writer/figlib/seeds/neuroimaging-search.jsonl`.
2. PMC-OA papers from `/Volumes/Niels_mac/lnm_corpus/meta/selected.jsonl` (read-only).
3. `lnm_corpus/pdfs` and `/Volumes/Niels_mac/lnm_papers`: resolved to PMCIDs by DOI; image
   only if the paper is in PMC-OA, otherwise caption-only.

## Approaches
- **A (picked): all TypeScript in the server.** Harvest via NCBI efetch (JATS `<fig>`) and
  `pmc-oa-opendata.s3.amazonaws.com` for images; CLIP via `@huggingface/transformers`
  (already a dependency); RRF over BM25, bge-small and CLIP text→image.
- B: Python harvest + open_clip. Better CLIP, but torch and a second language for one index.

## Shared core (proposed by the ephys-figure-library session)
One core in `src/figlib/` and one tool `lnm_find_figures` with a `domain` filter
(`ephys` | `neuroimaging` | `any`), built on the ephys branch. This branch adds
`knowledge/figlib/neuroimaging.json` (figure types, keyword rules, colormaps, journals, PMC
query terms), `skills/lnm-figure-library/SKILL.md`, and — if the core lacks them — local
images for all OA figures with `reusable`, the CLIP channel (`mode: "visual"`), and the
`annotations.jsonl` merge.

## Index layout (outside the repo)
`~/.lnm-writer/figlib/`: `records/<domain>.jsonl`, `images/`, `annotations.jsonl`,
`figlib.json` + `vectors.f32` (bge) + `clip_vectors.f32`.

## Left to the builder
Batch sizes, rate limits (NCBI ≤3 req/s without a key), the cut for the vision pass
(default: top 150 figures by paper citations).
