---
name: lnm-figures
description: Plans, renders, and audits figures for lesion network mapping and connectome-based localization papers, using the bundled lnmfig toolkit — inflated cortical surfaces, SUIT cerebellar flatmaps, slice montages on an anatomical underlay, glass-brain overlap maps, convergence overlays, predicted-versus-empirical scatters, permutation nulls, forest tables, Lead-DBS atlas meshes, and a check of a finished figure file against a journal's column width, resolution, and caption requirements. Use this whenever the user wants to make, rebuild, critique, size, or caption a brain figure for this literature, mentions nilearn, nibabel, SUITPy, surface plots, flatmaps, glass brains, sweet spots, VTAs, Lead-DBS atlases, R-maps, or asks how to display a connectivity map, what figures a paper needs, or why a figure was rejected for resolution or font size.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.2.0"
---

# Figures for connectome-based localization papers

Two halves. The **conventions** say which figures a paper owes and what each caption must
carry. The **toolkit**, `lnmfig`, draws them. Use both: a beautiful figure missing its
threshold is unpublishable, and a complete caption on a 150 dpi panel is too.

## Before drawing anything

Read `references/figures.md` for the canonical sequence, caption requirements, and colour
conventions. If the user has built a corpus index, `lnm_search_corpus` with `sections: ["results"]`
finds how published papers captioned a comparable panel (threshold, correction, template). With the `lnm-writer` MCP server connected, `lnm_figure_plan` returns the
sequence for a design already sized to a journal's column, and `lnm_caption_check` grades
a draft caption. Without it, `references/figure-plans.json` and `references/journals.json`
hold the same data.

**Author at the journal's true printed width, in inches, from the start.** A figure made
at an arbitrary size and scaled afterwards has no defined font size, which is how papers
reach print with 4 pt axis labels. Every `lnmfig` command takes `--journal` and
`--column` and sizes the canvas accordingly.

## The toolkit

`lnmfig` lives in this repository. Install it once:

```bash
pip install -e '/path/to/lnm-writer[all]'
```

Then check what the user's environment can do before promising a render: the cortical
surface needs `nilearn`, the cerebellar flatmap needs `SUITPy`, and atlas meshes need
`scikit-image`. Each missing one raises with the command that installs it.

### Commands

```bash
lnmfig whole-brain  map.nii.gz -o fig3 --threshold 2.5 --journal nature --column double
lnmfig surface      map.nii.gz -o fig3a --threshold 2.5 --mesh fsaverage6
lnmfig flatmap      map.nii.gz -o fig3b --threshold 2.5
lnmfig montage      map.nii.gz -o fig2 --plane axial --cuts=-26,-14,2,18,34 --threshold 2.5
lnmfig overlap      lesions/*.nii.gz -o fig1a --save-counts overlap.nii.gz
lnmfig convergence  mapA.nii.gz mapB.nii.gz -o fig4 --threshold 2.5 --similarity
lnmfig atlas        "DISTAL Medium (Ewert 2017)"
lnmfig mesh         VIM.nii.gz -o VIM.stl
lnmfig audit        fig3.pdf --journal nature --column double --caption caption.txt
lnmfig caption      --figure-number 3 --what "..." --test "..." --correction "..."
```

`--mesh fsaverage6` renders in seconds and is right while drafting. `--mesh fsaverage` is
the 164k-vertex mesh, takes about a minute, and is right for the final figure.

### From Python

```python
from lnmfig import cortex_and_cerebellum, montage, audit_figure
from lnmfig.stats import prediction_scatter, permutation_null, forest
from lnmfig.panels import sensitivity_specificity, convergence_panel, spatial_similarity
from lnmfig.leaddbs import atlas_structures, structure_mesh, render_structures
```

Every renderer returns a `RenderResult` carrying the figure and the scale that produced
it, so `lnmfig.caption_stub(result)` can build a caption from the render rather than from
memory.

## Thresholds decide whether a figure reads as a network

This is the single easiest way to produce a bad brain figure, and it is not obvious from
looking at your own render. A signed connectivity map is dense: on a typical r-map, a
threshold of 0.25 leaves **seventy per cent of voxels visible**, which paints most of the
cortex and hides the anatomy underneath. The result looks like a heat blanket, not a
localization.

Published circuit figures usually show **under fifteen per cent** of non-zero voxels.

`lnmfig` reports the surviving fraction on every render and warns above about a third, so
check that line before accepting a figure:

```
scale: scale -0.7 to 0.7, thresholded at |0.55|, showing 20% of non-zero voxels
```

With no threshold given it picks one showing roughly the top fifteen per cent and labels
it as a display choice with no statistical meaning. That is a drafting convenience. A
figure in a paper should carry a threshold with a statistical meaning, and the caption has
to say which kind it is.

Use `--mesh fsaverage6` while you iterate on the threshold, then re-render the accepted
one at `--mesh fsaverage`.

## What the toolkit enforces, and why

**One scale, resolved once.** A cortex panel and a cerebellum panel of the same map get
identical limits, threshold, and colormap. Readers compare them, and they are only
comparable if the scale is shared. This is worth checking in figures made by other tools:
some contrast each map independently, which makes the panels look comparable when they
are not.

**Sub-threshold voxels are transparent, not neutral-coloured.** That is what lets the
anatomy underneath show through, and it is the convention in this literature.

**Asymmetric limits recentre the colormap.** A diverging colormap fixes its neutral at
its midpoint. Under linear normalization with asymmetric limits, zero lands elsewhere and
the sign-to-hue contract silently breaks. `lnmfig` warps the colormap so zero stays
neutral.

**Exports are not cropped to content.** `bbox_inches="tight"` changes the delivered width,
so a figure authored at a column width silently stops being that width.

## Sequence

1. **Plan.** `lnm_figure_plan` for the design and target journal, or `references/figure-plans.json`.
2. **Render.** Draft at `fsaverage6`, then re-render final panels at `fsaverage`.
3. **Compose** at true printed size with `lnmfig.compose.grid` and `label_panels`.
4. **Caption.** `lnmfig caption` produces a stub whose every unknown is a bracketed
   placeholder, listed at the end.
5. **Audit.** `lnmfig audit` on the file, `lnm_caption_check` on the text. Fix every
   blocking finding.

## Numbers in figures and captions

Every number in a caption is a fact about the user's data: an n, a threshold, a
correction, a coordinate, a p-value. Where you do not have it, write an explicit
placeholder such as `[n = ?]` or `[FWE-corrected p < ?]` and collect the placeholders at
the end of your response. Never supply a plausible-looking value to make a caption read
better. `lnmfig caption` does this for you.

The same holds for display thresholds. A threshold you chose to make a figure look good
is a display choice and has to be labelled as one; it is not a statistical threshold, and
a caption that lets a reader think it is has misreported the result.

## Lead-DBS

`lnmfig.leaddbs` reads Lead-DBS geometry **without MATLAB** wherever it can: atlases are
one NIfTI per structure, so an isosurface gives a mesh, and electrode reconstructions are
readable straight from the `.mat`. Rendering goes through VTK, which is what makes a
scene look anatomical rather than schematic: surfaces are smooth-shaded with real
lighting, and transparency is depth-peeled so overlapping nuclei composite in the right
order. matplotlib's 3-D axes can do neither.

```python
from lnmfig.leaddbs import atlas_structures, render_structures, structures_panel

structures = atlas_structures("DISTAL Medium (Ewert 2017)")["lh"]
image, labels = render_structures(
    {k: structures[k] for k in ("VIM", "STN", "RN")},
    view="left", scene="leaddbs",          # black ground, glass brain, orientation letters
    points=[[-13.5, -18.0, 2.0]],          # a target or contact
    trajectories=[[[-10, -4, 40], [-13.5, -18.0, 2.0]]],
    return_labels=True,
)
structures_panel(image, labels, title="DISTAL atlas, left hemisphere")
```

### Tracts are what make it look like Lead-DBS

A render of nuclei alone reads as a diagram of blobs. The streamline bundles are the
anatomy the figure is about, and their absence is the single biggest reason a Python
render fails to look like a Lead-DBS one.

```bash
lnmfig tracts \
  --tract "DBS Tractography Atlas (Middlebrooks 2020):DRTT" \
  --tract "DBS Tractography Atlas (Middlebrooks 2020):NDRTT" \
  --tract "Essential Tremor Hypointensity (Neudorfer 2022):CerebellothalamicTract" \
  --structure "DISTAL Medium (Ewert 2017):VIM" \
  --scene leaddbs -o fig_tracts
```

`lnmfig.tracts` reads Lead-DBS fibre atlases directly. They come in two on-disk layouts:
MATLAB v5 stores `fibers` as `N x 4` of `[x, y, z, streamline id]`, while v7.3 writes
HDF5 with the dimensions reversed, so the same array arrives as `4 x N`. The loader
decides from the shape and then checks that the run-length index accounts for every
point, because a silently transposed fibre array still renders — as a cloud of noise that
looks like a tractography failure rather than a bug.

Defaults that match the published renders: 220 streamlines per bundle at a fixed seed,
every fifth point kept, drawn as 0.1 mm-radius tubes at 0.55 opacity, orthographic
camera, Okabe-Ito colours.

### Everything else that makes the scene

Four things, all defaults in `scene="leaddbs"` (black) and `scene="leaddbs-light"`
(white):

- **The glass brain, from the cortex surface.** Lead-DBS draws its hull from
  `cortex/CortexLowRes_15000V.mat`, not from a thresholded brain mask. The difference
  shows: a mask isosurface carries voxel terracing and a blocky outline, while the cortex
  mesh gives the smooth silhouette the published renders have.
- **An orthographic camera.** Under perspective the near end of a long bundle draws larger
  than the far end, so two tracts of equal length look unequal. Framing then comes from
  `parallel_scale`, not camera distance.
- **Orientation letters, not a legend.** VTK cannot typeset, so the scene carries only
  the four single letters that say which way the reader is looking. Labels with words in
  them go in the matplotlib layer, via `structures_panel`, where they match the rest of
  the figure's type.
- **Per-structure opacity.** One value cannot serve a nucleus and the structure that
  encloses it. The external pallidum wraps the internal pallidum completely, so at a
  shared opacity the inner nucleus is invisible from every angle. Pass a mapping:
  `opacity={"GPe": 0.14, "GPi": 0.42, "VIM": 0.8}`.

Set `LEADDBS_ROOT` to the installation, or pass `root=`. An explicit root is
authoritative: a wrong one raises rather than falling back, because rendering against a
different template space produces a figure that looks right and is not.

MATLAB is needed only for fibre tracts, which have no NIfTI equivalent. The bundled
`matlab/lnmfig_export.m` runs under `-batch`, opens no window, and writes plain TSV.

One caution worth passing to the user: some Lead-DBS checkouts carry a local patch that
copies files out of `rawdata/` when subject options are read, so *reading* a subject's
options can modify the dataset. Nothing in `lnmfig` calls that path. Be wary of scripting
Lead-DBS functions that do.
