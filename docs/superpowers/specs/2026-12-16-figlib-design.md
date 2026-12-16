# Figure library (figlib): exemplar figures from high-impact papers

Status: approved 2026-12-16. Shared by the electrophysiology library (this branch) and the
neuroimaging library (sibling session, branch `claude/figure-library-a1e76c`).

## Intent

The user designs figures for their own papers (LNM, DBS, sEEG, EEG). They want to ask "I need to
show X" and get back real figures from high-impact papers that showed something similar, with the
source and DOI, plus what the figure communicates and why that design works.

## Goals, non-goals, anti-goals

- Goal: query by the *message* of a figure, not only by plot type; results ranked by relevance,
  then journal tier and citations.
- Goal: one schema, one builder, one tool for both domains; a domain is data only.
- Non-goal: hosting or redistributing paywalled figures. Paywalled papers get a description in our
  own words and a DOI link, nothing more.
- Anti-goal: invented references or invented figure content. Every record carries a DOI that
  resolved at harvest time; every Claude-written annotation is marked as such.

## Constraints

- Captions, images and the index stay outside the public repo: `~/.lnm-writer/figlib/`
  (override `LNM_FIGLIB_DIR`). The repo ships code and the per-domain taxonomy only.
- Images only for CC-BY articles. Fetched from the PMC Open Access S3 bucket
  (`pmc-oa-opendata`), because `pmc.ncbi.nlm.nih.gov/articles/.../bin/` returns 404 to scripts.
- NCBI E-utilities at <= 3 requests/s without a key. Europe PMC is down; not used.
- Citations from OpenAlex by DOI; no personal data in requests (generic User-Agent).

## Approaches considered

1. **Shared core + per-domain taxonomy JSON (picked).** `src/figlib/` reuses the corpus BM25,
   RRF and embedder; domains differ only in `knowledge/figlib/<domain>.json`. One tool with a
   `domain` filter. Cheapest to maintain; the sibling adds a JSON file and a skill.
2. Reuse the corpus index as is, one "passage" per figure. Rejected: the corpus schema has no
   place for figure type, colormap, image, journal or citations, and its per-paper cap and
   section filters do not fit figures.
3. Two separate libraries, one per session. Rejected: duplicate code and two tools that the agent
   must choose between.

CLIP image embeddings: not now. Text over caption + annotation is what a "message" query matches;
images are returned for the user to look at.

## Decided with the user

- "Why it works" is written by Claude in a curation step and marked `annotated_by: "claude"`
  (chosen over caption-only data and over generic per-type principles).

## Design

Layout on disk (`~/.lnm-writer/figlib/`):

```
records/<domain>.jsonl    harvested figures, one JSON record per line
curated/*.json            hand or Claude entries (paywalled: description + DOI only)
annotations/<domain>.json Claude-written message / why_it_works keyed by record id
images/<pmcid>/<file>     CC-BY figure images
figlib.json + vectors.f32 the built index
```

Record (`src/figlib/schema.ts`): `id, domain, figure_types[], message, why_it_works?,
annotated_by?, caption, panels[{label,text}], colormap?, doi, pmcid?, journal, year, citations,
license, image?, source ("pmc-oa" | "curated")`.

Pipeline:

1. `npm run figlib:harvest -- --domain ephys` — PMC esearch per figure-type query × journal list ×
   `"cc by license"[filter]`; efetch JATS; split `<fig>` into title (initial `message`), caption,
   panels (bold letters); classify figure types and colormap by the domain's keyword rules; drop
   figures that match no type; OpenAlex citations; download images from S3.
2. Curation (in the skill, by Claude): read top records (image or caption) and write `message`
   and `why_it_works` to `annotations/<domain>.json`, `annotated_by: "claude"`. Paywalled
   exemplars found through literature search go in `curated/`.
3. `npm run figlib:build` — merge records + curated + annotations, embed
   `message + why + types + caption`, write the index.
4. `lnm_find_figures { message, domain?, figure_types?, min_citations?, with_image_only?, k }` —
   hybrid BM25 + dense with RRF, then a prior from journal tier and log citations, max 2 figures
   per paper; returns message, why, types, colormap, caption excerpt, journal, year, citations,
   DOI link, image path and license.

## Left to the builder

Exact tier weights and the relevance/prior blend; the keyword lists; per-query harvest limits.
