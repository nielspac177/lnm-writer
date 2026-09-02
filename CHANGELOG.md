# Changelog

## 0.3.0

Lead-DBS renders now draw tracts, which is what they were missing.

- **`lnmfig.tracts`** reads Lead-DBS streamline atlases in both on-disk layouts (v5
  `N x 4`, v7.3 HDF5 `4 x N`), validates the run-length index against the point count,
  and subsamples whole streamlines deterministically.
- `render_structures` takes `tracts=`, drawing each bundle as one tube mesh, plus a
  `sagittal` view, an orthographic camera with explicit parallel framing, the Okabe-Ito
  bundle palette, and `leaddbs` / `leaddbs-light` scene presets.
- The glass brain now comes from the Lead-DBS cortex surface rather than a brain-mask
  isosurface, which removes the voxel terracing from the hull silhouette.
- New `lnmfig tracts` CLI subcommand.

## 0.2.1

Fixes both figures that looked wrong.

- **Thresholds.** A signed r-map thresholded at 0.25 leaves 70% of voxels visible, which
  paints the cortex and hides the anatomy. Every render now reports the surviving
  fraction and warns above about a third, and an omitted threshold defaults to roughly
  the top 15%, labelled as a display choice with no statistical meaning.
- **3-D structure rendering** moved from matplotlib to VTK. matplotlib's 3-D axes cannot
  light a surface or depth-sort transparency, so the previous version produced flat
  silhouettes that read as paper cut-outs. Adds scene presets, a translucent glass brain,
  orientation letters, per-structure opacity for enclosing structures, content-trimmed
  framing, and a matplotlib layer for typeset labels.
- `find_leaddbs` no longer carries machine-specific fallback paths, and an explicit root
  is authoritative rather than a hint.

## 0.2.0

Adds the figure layer.

- `lnmfig`, a Python package and `lnmfig` command: inflated cortical surfaces, SUIT
  cerebellar flatmaps, slice montages on an anatomical underlay, glass-brain overlap maps
  with the count arithmetic behind every sensitivity claim, convergence overlays,
  predicted-against-empirical scatters, permutation nulls, JAMA forest tables and
  p-values, caption stubs, and a figure-file audit.
- Lead-DBS geometry read without MATLAB: atlas structures as isosurface meshes with STL
  export, electrode reconstructions straight from the `.mat`, 3-D structure rendering.
  A bundled headless MATLAB exporter covers fibre tracts, which have no NIfTI equivalent.
- Two MCP tools: `lnm_figure_plan` returns the canonical figure sequence for a design
  sized to a journal's column, and `lnm_caption_check` grades a draft caption.
- `lnm-figures` rewritten around the toolkit.
- 39 Python tests, and the MCP smoke test grows to 51 checks.

Ported from figure code written for the MRgFUS-VIM manuscript, generalized off its
hardcoded paths, with the shared-scale, printed-size, and provenance properties made
structural rather than conventional.

## 0.1.0

First release.

- Three Agent Skills: `lnm-paper` (plan and draft), `lnm-review` (referee), `lnm-figures` (figures, captions, tables).
- MCP server over stdio with nine read-only tools, five guidance resources, and two prompts.
- Knowledge base covering six study designs, 66 reporting checklist items, 24 limitations with their counters, 59 sentence frames, 36 audit rules, and five long-form guidance documents.
- Distilled from a structural reading of fourteen published papers in this literature; contains no text from them.
