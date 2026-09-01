# Writing the Methods

The Methods carries the paper. Everything else in this genre is interpretation of a pipeline, and a reviewer who cannot rebuild the pipeline will not believe the interpretation. The standard is not "enough detail to follow" but **enough detail that another group could reproduce every map**.

Two habits distinguish the good Methods sections in this literature. First, every free parameter appears with the value used *and* a statement of what happens at other values. Second, every step that involved human judgement names the human and what they were blinded to.

Write in the past tense and the passive for procedures, present tense for definitions. Use "we" for decisions you made.

---

## Ordering

Follow the order of the analysis, not the order of your discovery. The conventional order is: who or what was studied, how the causal sites were localized, what connectome was used, how connectivity was computed, the primary analysis, the control analyses, the validation, the statistics, ethics, and availability. Put ethics with the arm it governs when only one arm involves prospective human subjects.

---

## Cohort description

For a literature-derived cohort, print the search string verbatim, the databases, the date window, and any language restriction. Then numbered inclusion criteria, of which the first should be the phenotype definition, and numbered exclusion criteria. The phenotype definition is the weakest link in this design and writing it as a numbered criterion forces it to be explicit rather than assumed.

For a clinical cohort: the centre, the recruitment window, the diagnostic criteria by citation, and the participant flow with reasons for exclusion. Give both the number of patients and the number of hemispheres or electrodes, because they are different numbers and reviewers will look for both.

For every cohort in a multi-source study, **declare its role before describing any analysis**: discovery or validation. A cohort whose role appears only in the Results reads as one that was assigned a role after the results were known.

Where you excluded patients below a minimum baseline severity, say so and give the reason. It is standard and defensible, and it restricts the outcome range, so it has to be visible.

---

## Localizing the causal sites

### Lesions

Name the template with its version and voxel size. MNI152 2009b at 0.5 mm and MNI152 at 2 mm are different spaces. Name the software. Say who traced, whether more than one person traced, whether they were blinded to the hypothesis or to the case's clinical details, and report agreement if two people traced.

State the laterality convention: whether lesions were mapped true to their side or mirrored, and if mirrored, why. Where a case had more than one lesion, say how they were combined.

Where lesions came from published two-dimensional figures, say so and cite the published validation of that approximation. It is the objection every reviewer raises and it costs one sentence to pre-empt.

Report lesion volumes. Larger lesions connect to more of the brain, so volume confounds both the overlap map and any comparison with controls.

### Electrodes and stimulation volumes

Name the pipeline and its version, then walk the steps in order: co-registration of pre-operative to post-operative imaging and the tool used, brain-shift correction, non-linear normalization to the template with the algorithm named, the reconstruction method, and any manual refinement with the criterion for applying it. A localization Methods paragraph that omits brain-shift correction reads as one that omitted the step.

For the stimulation volume, name the model, the conductivity assumptions, the activation threshold with its units, and the source of the per-patient stimulation parameters. A sweet spot is a function of this model, so the model is not a detail.

State the mirroring direction and acknowledge that mirroring discards lateralized effects.

### Coordinates

Give the extraction rule, the original space of each source, and the conversion applied. Give the sphere radius and a reason for it, and run a sensitivity analysis over the radius.

---

## The connectome

Name it, give its n, its field strength, its acquisition, and its preprocessing. State explicitly whether the global signal was regressed, because global signal regression creates the anticorrelations that many papers in this literature then interpret as negative connectivity.

Then justify it against your population. A connectome of healthy 22-year-olds standing in for a cohort of 70-year-olds with a neurodegenerative disease is the first substantive question a reviewer asks. The two acceptable answers are a citation showing that age- or disease-matched connectomes produce similar maps for this kind of analysis, and a replication of your main result in a matched connectome. "It is the standard connectome in this field" is not an answer.

---

## Computing connectivity

The canonical recipe, stated in this order:

> The time course of the BOLD signal within the seed volume was extracted for each participant in the normative cohort. Correlations between this time course and every other brain voxel were computed, converted to normally distributed values with Fisher's r-to-z transformation, and combined across participants with a one-sample t-test, yielding one T-map per seed.

State the threshold and its corrected p-equivalent together. "Thresholded at T = 7" means nothing on its own; "thresholded at T = 7, corresponding to voxel-wise family-wise-error-corrected p < 10⁻⁶" is a claim a reader can check. Then repeat the primary analysis at two or more other thresholds and report the outcome, because the threshold is a parameter you chose.

For structural connectivity, name the tractography algorithm and the tractogram's n, and acknowledge that streamline counts are not connection strengths.

---

## The primary analysis

### Sensitivity and specificity

Define both in one sentence before you use them, the way the best papers in this literature do in the abstract itself: sensitivity assessed by identifying the most common connection across the sites, specificity by comparison with control sites.

For sensitivity, say whether maps were thresholded and binarized before overlap, and give the overlap criterion you report against.

For specificity, name each control cohort with its syndrome, its n, and its source. Say whether the comparison used thresholded or unthresholded maps; the convention is thresholded for sensitivity and unthresholded for specificity, and doing otherwise is fine as long as it is stated. Name the test and the correction.

Running two different statistical tests for the same comparison, such as a Liebermeister test and a two-sample t-test, is a recognized move in this literature: one treats connectivity as binary and one uses its strength, and reporting both pre-empts an argument about which was appropriate.

### Outcome models

Define clinical improvement as arithmetic, not as a phrase. Which scale, which items, whether hemi-scores assigned to the contralateral side, and the formula. "Percentage improvement" hides at least four different quantities.

For an R-map, say which correlation, computed across which units, against which outcome. Spearman across hemispheres against improvement normalized by the maximum reachable score is a different map from Pearson across patients against absolute change.

---

## Validation

Describe the cross-validation completely enough that a reader can tell it was real. The map must be **recomputed inside each fold**; a cross-validation that scores left-out data against a map built on all the data is not one. Give the number of folds and the assignment rule.

Where a cohort was held out, say that it was withheld before the analysis began and why it was chosen, particularly if it differs in kind from the discovery data. That difference is the point: a map that generalizes to a different target or a different disorder is making a stronger claim than one that generalizes to more of the same.

For map-to-map similarity, describe the permutation: what was shuffled, how many iterations, and what the null represents. Then state whether the null preserves spatial autocorrelation. Most published work here uses outcome-label permutation and does not, and saying so plainly is better than leaving a reader to work it out.

---

## Statistics and software

A short subsection is enough if the detail lives with each analysis. Say which correlation type was used throughout, how p-values were obtained, how scores were made comparable across cohorts, and what covariates were modelled. Multi-cohort analyses need a cohort or site regressor; without one the network is confounded with the centre.

Name every package with its version. Lead-DBS v2 and v3 normalize differently.

---

## Ethics and availability

Ethics: the approving body, the protocol number, the consent basis or the exemption, and a reference to the Declaration of Helsinki. Secondary analyses of published data usually need an exemption, and naming the vote number is the convention.

Availability: keep data and code separate. Patient imaging is usually restricted and analysis code usually is not, and one combined sentence lets the code stay unpublished by implication. Give the repository and the version.
