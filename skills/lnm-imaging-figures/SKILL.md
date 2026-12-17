---
name: lnm-imaging-figures
description: Finds exemplar neuroimaging figures from published papers to model a new figure on, from a searchable local library built from PubMed Central and the user's own corpus — lesion overlap maps, lesion network maps, specificity and convergence panels, VLSM and disconnectome maps, atrophy network maps, DBS electrode localisation, VTAs, sweet spots, fiber filtering and R-maps, seed connectivity maps, tractography, connectivity matrices and connectograms, glass brains, surface renders, slice montages, flatmaps, 3D scenes, predicted-versus-observed scatters, cross-validation, forest plots, permutation nulls, flow diagrams and pipeline schematics. Use this whenever the user is designing, sketching or critiquing a figure for a lesion network mapping, DBS network mapping, disconnectome, lesion-symptom mapping or connectomics paper, asks "how do people show X", "what would a Brain or Nature Neuroscience figure for this look like", wants examples of a figure type, or asks which layout, view or colormap to use. Searches by message (caption text) or by look (CLIP over the images). Also covers building and curating the library.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.1.0"
---

# Neuroimaging figure library

A local, searchable library of real figures, indexed by the **message** each one conveys
and, through CLIP, by how it **looks**. Ask for what the figure must show ("lesions causing
the same symptom map to one network that DBS also hits") and get back published figures
that showed something comparable, each with its DOI, journal, year, citations, caption,
panel layout, colormap, licence, an optional "why it works" note, and a local image.

The library lives outside this package, in `~/.lnm-writer/figlib/` (override with
`LNM_FIGLIB_DIR`): captions and images belong to their authors and are not redistributed.
It shares one index and one tool with the electrophysiology library (`lnm-ephys-figures`);
this skill uses `domain: "neuroimaging"`.

## Find figures

With the `lnm-writer` MCP server connected:

1. `lnm_figlib_status`: is the library built, how many figures per type.
2. `lnm_find_figures` with `message` = what the figure must show, `domain: "neuroimaging"`.
   - Write a message, not a plot type: "connectivity to one region predicts DBS outcome in
     an independent cohort" beats "R-map figure".
   - Narrow with `figure_types` (ids in `references/figlib-neuroimaging.json`, e.g.
     `["network_map","network_specificity"]`, `["sweet_spot","vta"]`,
     `["fiber_filtering"]`, `["prediction_scatter","cross_validation"]`), `min_citations`,
     and `with_image_only: true` when the user wants to see figures.
   - **Prefer recent figures.** The user renders with current tools (E-fields, streamlines,
     glass brains, modern surface renders), so a 2012 figure is a layout idea at best. When
     the question is how to draw or render something, pass `min_year` = this year minus 5,
     and widen to minus 10 only if that returns too little. Always give each figure's year.
     Use older figures for the argument a figure makes (an LNM specificity test), not for
     its look. The ranking already counts citations per year, not raw citations.
   - `software: ["lead-dbs"]` keeps Lead-DBS figures: the caption names Lead-DBS, or the
     paper does and the figure is a DBS-imaging type (electrodes, VTA, sweet spot, fiber
     filtering, R-map). `author: "Andreas Horn"` (or `"Horn"`) keeps one author's papers;
     Seeded authors: Andreas Horn (`seeds/horn-pmcids.txt`) and Michael D. Fox, Aaron E. L.
     Warren, Garance M. Meyer, Calvin W. Howard (`seeds/fox-group-pmcids.txt`), built from
     their OpenAlex works; papers outside PubMed Central are not in the library.
   - `mode`:
     - `hybrid` (default): caption words plus caption meaning. Best for content.
     - `lexical`: exact jargon (VTA, LQT, BCBtoolkit, PSM, DRTT).
     - `visual`: CLIP over the images. Use it for a look: "glass brain, red and blue
       clusters", "inflated surface, lateral and medial views, hot colormap",
       "3D scene of subthalamic nucleus with electrode and fibre tracts".
     - `multimodal`: all three channels. Use it when the query names both the content
       and the look.
3. **Look at the images** of the top hits (the `Image:` path in each result) before
   advising. The caption says what was plotted; only the image shows how. Then tell the
   user, example by example, what to borrow (panel order, view, encoding, colormap,
   annotation) and what to avoid.

## Read the licence on every hit

- **CC-BY** (`reusable: true`): the figure may be reused or adapted with attribution.
- **Open access but not CC-BY** (author manuscripts, CC-BY-NC-ND, "all rights reserved"
  deposits): **view only**. The image is in the library for the user's reference. Borrow
  the design, redraw with the user's data, and cite the paper; never paste the figure.
- **Curated entries**: a description in our own words plus the DOI. Send the user to the
  DOI to see the figure.

## Advise on the design

- Ground the sequence and the captions in `references/figures.md`: which figures a
  connectome-localisation paper owes (lesion overlap → network map → specificity →
  convergence or validation), and what every caption must carry (threshold, correction,
  connectome, template, n).
- To draw the figure, hand off to the `lnm-figures` skill (`lnmfig` toolkit), which
  renders the same families at the journal's column width.
- A "why it works" note marked *Claude's annotation* is a curator's reading, not the
  authors' claim. Present it that way.
- Do not invent figures or DOIs. If the library has nothing relevant, say so and offer to
  grow it (below). Do not describe a figure from memory.

## Build and grow the library

Fastest start: `npm run figlib:download` in the lnm-writer repository installs the ready-built CC BY library (ephys and neuroimaging, already indexed, about 1 GB) into `~/.lnm-writer/figlib`. Build it yourself, as below, to add view-only figures or your own seeds; the neuroimaging seed lists are in the repository's `figlib-seeds/`.


In the lnm-writer repository (`npm run build` first):

```bash
# 1. Which papers: literature-search results, the user's corpus selection, DOI-named
#    corpus files and a folder of PDFs, resolved to PMCIDs (all inputs read only)
npm run figlib:seeds -- --domain neuroimaging \
  --search ~/.lnm-writer/figlib/seeds/neuroimaging-search.jsonl \
  --selected /path/to/corpus/meta/selected.jsonl \
  --corpus /path/to/corpus/pdfs --papers /path/to/papers

# 2. Harvest figures, captions, licences, citations and images from PubMed Central.
#    --license open keeps every article PMC serves and marks which are CC-BY.
npm run figlib:harvest -- --domain neuroimaging \
  --pmcids ~/.lnm-writer/figlib/seeds/neuroimaging-pmcids.txt --license open

# 3. Index caption text (BM25 + bge) and images (CLIP)
npm run figlib:build
```

Without `--pmcids`, the harvester runs the PubMed Central query of each figure type in
`references/figlib-neuroimaging.json` against the journals in
`references/figlib-journals.json`. `--types sweet_spot,fiber_filtering` targets a gap.
Reruns merge with earlier records. To add a figure type, add it to
`knowledge/figlib-neuroimaging.json` (label, caption keywords, PMC query), not to code.
The taxonomy was checked against the captions of the user's corpus and classified 96% of
them; a figure whose caption names no type is not kept, so a type that is missing means
figures that are missing.

### Annotate (the "why it works" step)

Harvested records start with the caption title as their message. Annotations make search
and advice much better. Annotate the figures worth it first: the most cited papers, and
one or two clear designs per figure type.

1. Open the image (`~/.lnm-writer/figlib/images/<PMCID>/...`) and read the caption.
2. Write the note to `~/.lnm-writer/figlib/annotations/neuroimaging.json`, keyed by record id:

```json
{
  "PMC4671478-F2": {
    "message": "One sentence, in full words, saying what the figure shows.",
    "why_it_works": "Two or three sentences on the design choices that make the message legible: panel order, shared colour scale, views chosen, what is annotated.",
    "figure_types": ["network_map", "network_specificity"],
    "colormap": "hot",
    "annotated_by": "claude"
  }
}
```

3. `npm run figlib:build`.

Describe only what is visible in the image or stated in the caption. Mark uncertainty
("appears to threshold at t > 7").

### Curated entries (paywalled exemplars)

Landmark figures in paywalled papers go in by hand, without caption text or image: a JSON
array in `~/.lnm-writer/figlib/curated/<name>.json` of records with `id`,
`"domain": "neuroimaging"`, `doi`, `message`, `figure_types`, `journal`, `year`,
`citations`, a `caption` **in our own words**, `why_it_works`, and
`"annotated_by": "claude"`. Add one only when its DOI resolves on CrossRef or PubMed with
a matching title. Describe only a figure you have seen (the user's PDF, the open version);
never from memory of the paper.

## Without the MCP server

The same data is in `~/.lnm-writer/figlib/records/neuroimaging.jsonl` (one JSON record per
line). Search it by figure type or keyword, and open images from `images/`.
