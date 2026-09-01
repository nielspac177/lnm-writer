# Statistics in connectome-based localization

The statistics in this literature are not difficult, but they are easy to misreport, and the same handful of errors recur across published papers. This document covers what each test is for, what it does not control for, and how to write it down.

---

## The connectivity statistic

A seed-to-whole-brain map is built from a Pearson correlation per connectome subject, transformed with Fisher's r-to-z so the values are approximately normal, then combined across subjects with a one-sample t-test. The resulting T at each voxel is a statement about **consistency across the connectome sample**, not about effect size in your patients. A T of 7 across 1000 subjects can accompany a small average correlation.

This matters for how you write it. "Strongly connected" describes a correlation magnitude. "Consistently connected" describes the T-map. Papers routinely say the first and mean the second.

---

## Thresholds

Every threshold in this literature is a free parameter, and none has a principled value. The commonly used ones exist because previous papers used them.

Report a threshold with its corrected equivalent, always: `T > 7, corresponding to voxel-wise FWE-corrected p < 10⁻⁶`. Then run the primary analysis again at two or three other thresholds and report what happened. This costs almost nothing and removes the most obvious line of attack.

The asymmetric convention is worth knowing: **thresholded, binarized maps for sensitivity; unthresholded maps for specificity.** Sensitivity asks how many sites share a connection, which needs a binary decision per site. Specificity compares connectivity strength between groups, and thresholding first throws away the information the comparison uses.

---

## Multiple comparisons

Whole-brain voxel-wise testing needs a named correction. In practice this literature uses:

- **Voxel-wise family-wise error**, usually parametric, for two-sample comparisons of connectivity maps.
- **Permutation-based FWE**, often through PALM, for GLMs with covariates.
- **Threshold-free cluster enhancement** where the effect is expected to be spatially extended.
- **Cluster-level correction** with a stated forming threshold and minimum cluster size.
- **False discovery rate**, more common in sweet-spot mapping.

Two rules. Name the correction in the same sentence as the p-value it governs, including in figure captions. And where a result is uncorrected, say "uncorrected" in that same sentence and label the analysis exploratory in the Results, not only in the Discussion.

R-maps are usually not thresholded for inference at all, because they are used to predict rather than to localize. If that is what you are doing, say so; otherwise a reader will assume the map is a significance map.

---

## Coverage

Voxel-wise mapping over stimulation volumes or lesions produces its most extreme statistics where it has the least data. A voxel covered by three stimulation volumes will happily return a large correlation.

State the coverage rule as a number, mask the map to voxels that meet it, and publish the coverage map. Published thresholds range from four stimulation volumes to fifteen percent of the sample; any defensible rule is acceptable and no rule is not.

---

## Non-independence

The most common inflation of n in this literature is treating two electrodes from one patient as two observations. One brain, one connectome, one disease course, two rows in the table.

Three acceptable solutions: a unilateral design, aggregation to one value per patient, or a mixed model with a patient-level random effect. Report both counts regardless, and if you pool hemispheres, say what mirroring discards.

The same issue applies to a lesion cohort where one paper contributed several cases, and to multi-cohort analyses without a cohort regressor.

---

## Prediction, cross-validation, and circularity

An R-map is built by correlating connectivity with outcome across the cohort. Correlating each patient's similarity to that map with their outcome, in the same cohort, is circular: the map was constructed to make that correlation large.

How to handle it, in the order the best papers do:

1. Report the in-sample fit if it is useful, describe it as the degree of fit between model and data or as a ceiling on explainable variance, and **withhold its p-value**. A p-value on a circular fit is not a claim about anything.
2. Report cross-validation with the map recomputed inside each fold. Give the fold count and the assignment rule.
3. Report cross-cohort prediction where two cohorts exist, ideally in both directions.
4. Report an out-of-sample cohort withheld from the start.

Leave-one-out is optimistic: the folds share almost all their data, so the maps are nearly identical and the procedure mostly measures stability rather than generalization. It is the floor, not the standard.

---

## Comparing two brain maps

Two smooth brain maps correlate above zero because they are smooth. Any claim that two maps are "more similar than expected by chance" needs a null that says what chance means.

**Outcome-label permutation** rebuilds one map many times with the outcomes shuffled and compares the observed similarity against that distribution. It controls for the outcome-map relationship. It does not control for spatial autocorrelation, because every permuted map is just as smooth as the real one and the null is therefore built from smooth maps too. This is the genre's default and it is defensible for the question "does the outcome structure matter", which is usually the question.

**Spatial-autocorrelation-preserving nulls**, such as spin tests on surface data or BrainSMASH variogram-matched surrogates for volumetric data, generate random maps with the same smoothness. Use one when the claim is about spatial correspondence between two maps that were not both built from your outcomes, such as comparing your network against a published atlas or another study's map.

Almost no published paper in this literature uses the second kind. Stating which you used, and in one clause what it does not control for, puts you ahead of the field rather than behind it.

The strongest convergence evidence avoids the problem entirely: take map A, compute how strongly source B's sites connect to it, and correlate that with source B's clinical outcomes. That is a correlation over patients, not over voxels, and spatial smoothness does not enter.

---

## Reporting numbers

Every statistic carries four things: the test, the sample it was computed over, the p-value with its correction, and an interval.

```
rho(135) = 0.25, p = 0.003, 95% CI [0.09, 0.40], two-sided, permutation-based
```

Specific points:

- **Confidence intervals.** Most papers in this literature omit them. In a cohort of sixty, an r of 0.25 has an interval that nearly touches zero, and the interval is the honest summary.
- **Fractions before percentages.** `22/23 (96%)` is checkable; `96%` is not.
- **Never write p = 0.** Give an inequality at the resolution your test supports, and for a permutation p, that resolution is set by the iteration count.
- **No degrees of significance.** A result is significant at a stated threshold or it is not. "Highly significant" is an adverb, not a statistic.
- **No trends toward significance.** Report the estimate, its interval, and the conclusion that the comparison did not reach the threshold.
- **Explained variance in the same breath as the correlation.** An r of 0.4 explains sixteen percent of the variance, and saying so keeps the Discussion honest.
- **Effect sizes in clinical units** where they exist: mean prediction error in points on the scale is more informative than a correlation.

---

## Covariates worth modelling

Cohort or site, when pooling. Baseline severity, since improvement scales with room to improve. Lesion volume or stimulation volume, since both drive connectivity extent. Total motor improvement, when the claim is that a network is specific to one symptom rather than to general benefit. Age and disease duration where the cohorts differ.

Say which covariates were modelled and, where you report both, give the raw and adjusted estimates.

---

## A note on what significance buys you

Nearly every result in this literature is an association computed over patients whose brains were never scanned for connectivity. The causal weight comes from the design, from the fact that a lesion or a stimulation preceded the change in symptoms, and not from the p-value. A tiny p on a circular fit is worth nothing; a modest cross-cohort correlation that holds in a cohort withheld from the start is worth a great deal. Write the Results so a reader can tell which kind of number they are looking at.
