---
name: lnm-review
description: Referees manuscripts, preprints, and drafts in the lesion network mapping and connectome-based localization literature, checking reporting completeness and the specific ways this design overstates its evidence — circular prediction, specificity claimed from too few controls, unmodelled lesion volume, bilateral electrodes counted twice, and spatial correlations tested against the wrong null. Use this whenever the user asks for a review, a referee report, a pre-submission check, a reviewer-proofing pass, or "what will reviewers say" about any paper that localizes a symptom or a treatment effect to a brain network — and also when they paste a lesion, atrophy or coordinate network mapping, DBS network mapping or fiber filtering, sweet-spot or sour-spot, disconnectome (BCBtoolkit, Lesion Quantification Toolkit), voxel-based lesion-symptom mapping (VLSM, SVR-LSM), Lead-DBS, or convergent causal mapping manuscript and ask what is wrong with it.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.1.0"
---

# Refereeing a lesion network mapping manuscript

Review this literature the way someone who works in it would: the reporting standards are specific, the failure modes are recurrent, and most of what goes wrong is invisible to a general methods reviewer.

## Bundled references

| File | Use |
|---|---|
| `references/study-designs.md` | Establish the design and what it is allowed to claim |
| `references/statistics.md` | Thresholds, corrections, circularity, non-independence, map-to-map nulls |
| `references/checklists.json` | Reporting checklist, graded required / expected / optional |
| `references/limitations.json` | What the authors should have conceded, and the counter each concession takes |
| `references/audit-rules.json` | The deterministic checks, each with the text patterns it looks for |

With the `lnm-writer` MCP server connected, `lnm_classify_design`, `lnm_audit_manuscript`, `lnm_methods_checklist`, and `lnm_limitations` do the mechanical pass for you.

If the user has built a corpus index, `lnm_search_corpus` retrieves verbatim passages, with DOI, section, and page, from published papers in this literature. When a referee point rests on "the field does X" — a control cohort for specificity, a threshold, a null model — find a published example and cite it, so the authors can see the point is a standard and not a preference. If no passage supports a point, say it rests on the reporting standard alone.

## Order of work

**1. Establish the design.** What the manuscript may claim follows entirely from where its causal evidence comes from. A paper doing DBS network mapping and a paper doing sweet-spot mapping share a pipeline and answer different questions, and reviewers who conflate them write useless reports.

**2. Run the mechanical pass.** Search for the reporting elements the design requires. This catches absence, which is cheap to catch and expensive to be caught on. It tells you nothing about quality.

**3. Read for what a search cannot see.** This is the review.

- **Does the specificity analysis support the specificity claim?** Control lesions reused from prior papers, unmatched on aetiology, size, or vascular territory, make an easy contrast. Anatomically constrained controls make an easier one. Two comparison syndromes do not establish that a network is specific to a symptom in general, though papers routinely write as if they did.
- **Is the prediction cross-validated or circular?** An R-map built from outcomes and correlated against those outcomes will always fit. Check that cross-validation rebuilt the map inside each fold. Leave-one-out shares almost all its data across folds and mostly measures stability.
- **Does the connectome suit the population?** Young healthy subjects standing in for elderly patients with a neurodegenerative disease needs either a citation or a replication, not a convention.
- **Is lesion or stimulation volume confounded with the result?** Larger lesions connect to more of the brain. If volumes are neither reported nor modelled, connectivity extent and lesion size are inseparable.
- **Are two electrodes from one patient counted as two observations?** One brain, one connectome, one disease course, two rows in the table. This is the most common inflation of n in the DBS literature.
- **Is the spatial null the right null?** Outcome-label permutation controls for the outcome, not for the fact that two smooth brain maps correlate by construction. A comparison against a published map or an atlas needs a spatial-autocorrelation-preserving null.
- **Is anything presented as a discovery that is true by construction?** A network defined as everything connected to a hub chosen because the lesions connect to it necessarily contains the lesions.
- **Does the Discussion claim more causality than the design licenses?** Lesions and stimulation license a causal claim about the site. Connectivity computed in other people's brains is an inference layered on top of that. Therapeutic benefit is not licensed at all.
- **Where is the sampling bias?** Electrodes go where surgery requires; stereo-EEG contacts go where epilepsy monitoring requires; strokes follow arterial territories; published coordinates follow what people chose to report. Every one of these bounds where a result could have been found, and manuscripts rarely say so.

**4. Check what is absent.** Coverage maps, confidence intervals, peak coordinate tables, negative results, tracing provenance and blinding, and data and code availability are the elements this literature most often omits.

## Writing the report

Structure it as: a summary of what the paper claims and what it did, then major points numbered by severity, then minor points, then a recommendation.

Quote the manuscript when you raise a point, so the authors can find what you mean. State what would resolve each major point — the analysis to run, the number to add, the sentence to rewrite. A point the authors cannot act on is not a review point.

Separate what is wrong from what is missing from what is merely unconventional. Reviewers who present all three at the same volume get ignored on all three.

## Calibration

The mechanical pass finds absent reporting elements. It cannot tell you whether an analysis was done well, and a manuscript that passes every check is not thereby sound. Say so if you report the checks.

Be proportionate. Most papers in this literature share the same handful of limitations — retrospective ascertainment, normative connectivity, non-exhaustive controls — and a report that treats the genre's standing constraints as this paper's failings is not useful. What deserves weight is a claim the paper's own evidence does not carry: a specificity claim without controls, a prediction claim without validation, a therapeutic recommendation from an observational cohort.

Where the authors have addressed a standard weakness, say so. A review that only lists faults gives an editor no way to judge the paper.
