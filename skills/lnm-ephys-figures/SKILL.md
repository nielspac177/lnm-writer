---
name: lnm-ephys-figures
description: Finds exemplar electrophysiology figures from high-impact papers (Nature, Science, Cell, Neuron, Nature Neuroscience, Brain, eLife, PNAS, J Neurosci, Annals of Neurology) to model a new figure on, from a searchable local library — EEG/MEG topoplots, ERPs, time-frequency maps, source localisation, connectivity; sEEG/ECoG electrode renders, high-gamma maps, seizure onset and propagation, CCEPs, HFOs; single-unit and Neuropixels rasters, PSTHs, spike waveforms, tuning curves, population trajectories, decoding; LFP spectra and phase-amplitude coupling; DBS beta bursts, evoked potentials and closed-loop recordings. Use this whenever the user is designing, sketching or critiquing an electrophysiology figure, asks "how do people show X", "what would a Nature Neuroscience figure for this look like", wants examples of a raster/PSTH/topoplot/electrode render, or asks which colormap or layout to use for EEG, sEEG, single-neuron, LFP or DBS data. Also covers building and curating the library.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.1.0"
---

# Electrophysiology figure library

A local, searchable library of real figures from high-impact papers, indexed by the
**message** each figure conveys. Ask for what the figure must show ("single neurons fire
before interictal discharges, across cortical depth") and get back figures that showed
something comparable, with journal, citations, DOI, caption, panel layout, colormap,
a "why it works" note, and the image itself when the paper is CC-BY.

The library lives outside this package, in `~/.lnm-writer/figlib/` (override with
`LNM_FIGLIB_DIR`): captions and images belong to their authors and are not redistributed.
The neuroimaging library shares the same index and tool (`domain: "neuroimaging"`).

## Find figures

With the `lnm-writer` MCP server connected:

1. `lnm_figlib_status` — is the library built, how many figures per type.
2. `lnm_find_figures` with `message` = what the figure must show, `domain: "ephys"`.
   - Narrow with `figure_types` (ids in `references/figlib-ephys.json`, e.g.
     `["raster","psth"]`, `["electrode_render","high_gamma"]`, `["beta_burst"]`),
     `min_citations`, `with_image_only: true` when the user wants to see the figure.
   - `mode: "lexical"` for exact jargon (CCEP, ERNA, wPLI, FOOOF); the default hybrid
     handles paraphrase.
3. **Look at the images** of the top hits (`Image:` path in each result) before advising:
   the caption says what was plotted, only the image shows how. Then tell the user, per
   example, what to borrow (layout, encoding, colormap, annotation) and what to avoid.

Write the query as a message, not a plot type: "beta bursts are longer off medication"
finds better examples than "beta burst figure". Spell out abbreviations once
("interictal epileptiform discharges (IEDs)"): captions use both forms.

## Advise on the design

Ground every recommendation in `references/figlib-ephys-principles.md`: per figure
family it lists what the figure must show and report (e.g. PSTH bin width and a raster
beside it; topography reference; TF baseline and normalisation; aperiodic fit before
calling a peak; burst threshold rule; electrode localisation pipeline) and which colormaps
to use, each with verified references. `references/figures.md` covers journal sizing and
captions for the lnm-writer figure workflow.

Rules:

- **Borrow the design, never the figure.** Redraw with the user's data. When a layout is
  distinctive, say so and suggest citing the source.
- A result's "why it works" marked *Claude's annotation* is a curator's reading, not the
  authors' claim; present it as such.
- Paywalled exemplars carry a description in our words and a DOI only; send the user to
  the DOI to see the figure.
- Do not invent figures or DOIs. If the library has nothing relevant, say so and offer
  to harvest more (below) rather than describing a figure from memory.

## Build and grow the library

Fastest start: `npm run figlib:download` in the lnm-writer repository installs the ready-built CC BY library (ephys and neuroimaging, already indexed, about 1 GB) into `~/.lnm-writer/figlib`. Build it yourself, as below, to add view-only figures or your own seeds; the neuroimaging seed lists are in the repository's `figlib-seeds/`.

In the lnm-writer repository (`npm run build` first):

```bash
npm run figlib:harvest -- --domain ephys --per-query 25
npm run figlib:build
```

The harvester searches PubMed Central for **CC-BY** articles in the journals of
`references/figlib-journals.json`, one query per figure type in
`references/figlib-ephys.json`, keeps figures whose caption names a type, adds OpenAlex
citation counts, and downloads images from the PMC Open Access S3 bucket. It respects
NCBI's 3 requests/s and sends nothing about the user. `--types beta_burst,dbs_evoked`
targets a gap; reruns merge and keep earlier records. To add a figure type, add it to
`knowledge/figlib-ephys.json` (keywords + PMC query), not to code.

A figure that carries its own `<permissions>` (a panel reprinted from another
publisher) is not kept, even inside a CC-BY article. `--license open` widens the search
to every open-access licence: those figures are kept locally with `reusable: false`, and
`lnm_find_figures` labels them "view only". Use them to study a design, never to reuse
the image or caption; say so when you show one.

### Annotate (the "why it works" step)

Harvested records start with the caption title as their message and no "why it works".
Annotations make retrieval and advice much better. For the figures worth it (well-cited,
clear designs, one or two per figure type first):

1. Open the image (`~/.lnm-writer/figlib/images/...`) and read the caption.
2. Write to `~/.lnm-writer/figlib/annotations/ephys.json`, keyed by record id:

```json
{
  "PMC1234567-Fig2": {
    "message": "One sentence, full words, saying what the figure shows.",
    "why_it_works": "Two or three sentences on the design choices that make the message legible, tied to a principle in figlib-ephys-principles.md where one applies.",
    "colormap": "diverging",
    "panel_layout": "2 x 3 grid: raster above PSTH, one column per condition",
    "annotated_by": "claude"
  }
}
```

   The same fields also load from JSON lines, one `{"id": ..., ...}` per line, in
   `annotations/*.jsonl` or `~/.lnm-writer/figlib/annotations.jsonl`.
3. `npm run figlib:build`.

Describe only what is visible in the image or stated in the caption. Mark uncertainty
("appears to use a diverging map").

### Curated entries (paywalled exemplars)

Landmark figures in paywalled papers can be added by hand, without caption text or image:
a JSON array in `~/.lnm-writer/figlib/curated/<name>.json` of records with `id`, `domain`,
`doi`, `message`, `figure_types`, `journal`, `year`, `citations`, a `caption` **written
in our own words** (what the figure shows and how), `why_it_works`, and
`"annotated_by": "claude"`. Add one only when its DOI resolves and the title and authors
match (check on CrossRef or OpenAlex), and only describe a figure whose caption you have
read or whose image you have seen (the user's PDF, the open version, or a full-text
reader); never from memory of the paper.

## Without the MCP server

The same data is in `~/.lnm-writer/figlib/records/ephys.jsonl` (one JSON record per
line): grep it by figure type or keyword, and read images from `images/`.
