# Changelog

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
