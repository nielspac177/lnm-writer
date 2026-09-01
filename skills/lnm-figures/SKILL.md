---
name: lnm-figures
description: Plans figure sets, panel layouts, captions, and tables for papers in the lesion network mapping and connectome-based localization literature, following the canonical sequence this field expects — lesion overlay plus method cartoon, sensitivity beside specificity, the robustness grid, the derived network, and the convergence or translational figure. Use this whenever the user is planning, rebuilding, critiquing, or captioning figures for a lesion network mapping, DBS sweet-spot, DBS network mapping, or convergent causal mapping paper, or asks how to display brain maps, connectivity maps, sweet spots, electrode reconstructions, agreement maps, cerebellar results, or predicted-versus-empirical scatter plots.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.1.0"
---

# Figures for connectome-based localization papers

Figures in this literature follow a fixed sequence and readers expect it. A paper that reorders its panels is harder to referee and gains nothing.

## Bundled references

- `references/figures.md` — the canonical sequence, the convergence figure, caption requirements, colour conventions, and the two tables every paper needs. Read this first.
- `references/statistics.md` — what the colour scale actually encodes, and what a confidence band means.

## The sequence

1. **Inputs and method.** Causal sites traced on the template, plus a method cartoon showing one site becoming a connectivity map becoming an overlap. The cartoon is a genre obligation, not decoration: it is what lets a reader outside the subfield follow everything after it.
2. **The core result, sensitivity beside specificity.** In one figure. Separating them separates the claim from its control.
3. **The robustness grid.** Control cohort crossed with statistical test, alternative thresholds, subgroups.
4. **The derived network**, with the input sites shown falling inside it. If that containment is true by construction, the caption must say so.
5. **The convergence or translational figure.** In a convergent paper this one is the argument: overlay the second modality on the first rather than placing them side by side, and include the similarity statistic against its null.

DBS papers shift the sequence: pipeline schematic, electrode reconstructions with atlas structures, sweet-spot maps in three orthogonal views with the centre of gravity marked, connectivity maps with a predicted-against-empirical scatter, then validation and comparison with published targets.

## Captions

A caption stands alone, because figures are read out of order and lifted into talks. Every one carries what each panel shows by letter, the statistic encoded in the colour scale with its units, the threshold and correction restated, the test and its sidedness, what any shaded band represents, whether multiple comparisons were corrected, and every abbreviation expanded. T, R, and z maps look identical and mean different things.

## Display

Keep colour semantics constant across the paper and state them in the first caption. Warm for positive connectivity or overlap, cool for negative, symmetric diverging scales for maps carrying both signs, the reference map outlined rather than filled when another is overlaid on it.

Choose scales that survive greyscale and colour-vision deficiency. Papers in this field still say "green in the online version of this figure", which is a caption admitting the figure did not survive.

Use a cerebellar flat map for cerebellar results. Cerebellar anatomy on standard slices is unreadable to most readers.

Any prediction claim needs a scatter of predicted against empirical outcome with its confidence band. A correlation coefficient hides leverage, and in cohorts this size one patient often carries the result.

## Tables

A case or cohort table, and a peak coordinate table with the statistic, cluster extent, anatomical label, and the atlas the labels came from. The coordinate table is what makes the result reusable by other groups, and its absence is a standing complaint about this literature.

## Numbers in captions

Every number in a caption is a fact about the user's data. Where you do not have it, write an explicit placeholder such as `[n = ?]` or `[FWE-corrected p < ?]` and list the placeholders at the end of your response. Never supply a plausible-looking value to make a caption read better.
