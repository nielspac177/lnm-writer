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
conventions. With the `lnm-writer` MCP server connected, `lnm_figure_plan` returns the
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
readable straight from the `.mat`. Rendering happens in Python, which gives a vector
figure, a scale shared with the other panels, and a pipeline that runs in CI.

MATLAB is needed only for fibre tracts, which have no NIfTI equivalent. The bundled
`matlab/lnmfig_export.m` runs under `-batch`, opens no window, and writes plain TSV.

One caution worth passing to the user: some Lead-DBS checkouts carry a local patch that
copies files out of `rawdata/` when subject options are read, so *reading* a subject's
options can modify the dataset. Nothing in `lnmfig` calls that path. Be wary of scripting
Lead-DBS functions that do.
