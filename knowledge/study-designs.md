# Study designs in lesion network mapping and connectome-based localization

All the designs in this literature answer one question: **where in the brain does this symptom or this therapeutic effect come from?** They differ in what supplies the causal evidence and in what the evidence licenses you to say.

The shared premise is worth stating once, because every Introduction in this genre restates it. Correlative neuroimaging in patients shows abnormalities, but cannot separate a cause from a consequence or a compensation. A lesion or a stimulation changes the brain and the symptom follows, which is a causal manipulation. The problem is that causal sites for one symptom scatter across the brain. The resolution is that they need not share a location if they share a connection: symptoms can emerge from regions connected to the lesion, not only from the lesion itself. That is diaschisis, and it is the whole conceptual basis of the field.

---

## Lesion network mapping (`lnm`)

**Claim it supports.** Heterogeneous lesions causing one symptom are functionally connected to a common region, so that region and its network are causally implicated in the symptom.

**Data.** Lesions, usually traced from figures in published case reports found by a systematic search; sometimes from a prospective cohort. Plus a control lesion cohort causing a different syndrome. Plus a normative connectome.

**The pipeline, in the order every paper reports it.**
1. Systematic search, numbered inclusion and exclusion criteria, and a phenotype definition.
2. Each lesion traced onto a reference template, true to laterality.
3. Each lesion volume used as a seed in the normative connectome: extract the seed time course per connectome subject, correlate with every voxel, Fisher z transform, one-sample t-test across subjects. This yields one T-map per lesion.
4. **Sensitivity.** Threshold and binarize each T-map, overlay them all, and find where the largest fraction of lesions overlap. Report that fraction.
5. **Specificity.** Compare the lesion networks against the control lesion networks, voxel-wise, with a named correction.
6. **Robustness.** Repeat at other thresholds and on a homogeneous subset of lesions.

**Two conventions for defining the final network.** Some papers use the overlap map itself as a seed and report its whole-brain connectivity. Others compute a conjunction of the sensitivity and specificity maps to get a "hub", then define the network as everything connected to that hub. The second is cleaner but note that showing the resulting network contains the original lesions is true by construction, and honest papers say "by definition" when they show it.

**The characteristic result sentence** is a concession followed by a convergence: lesion locations were heterogeneous and no single region was necessary, but 13 of 14 were connected to a focal region in the dorsal medial cerebellum.

**Where it fails review.** No control cohort, or controls that were anatomically constrained in a way that made the contrast easy. Lesion volume not reported, so connectivity extent tracks lesion size. A single threshold with no robustness check. A specificity claim resting on two comparison syndromes and phrased as if it were general.

---

## Voxel-based lesion-symptom mapping (`vlsm`)

**Claim it supports.** Damage at a voxel is associated with worse performance on a measured behaviour, localizing the symptom to the damaged tissue itself.

This is the older, non-network design, and it appears in this literature mostly as a **control analysis**: run it alongside a network analysis to show that location alone does not explain the outcome, which is what makes the network claim necessary rather than decorative.

**What it requires that network designs do not.** A coverage or power map, because voxels damaged in too few patients cannot be tested and their absence from a result is not evidence of anything. Lesion volume as a covariate. And an acknowledgement that stroke lesions follow arterial territories, so the map is biased toward where strokes happen.

---

## Structural disconnection mapping (`disconnection`)

**Claim it supports.** Interruption of a white matter pathway is associated with a behaviour, even when the lesions that interrupt it sit at different points along its length and never overlap.

**Data.** A lesion cohort with a behavioural score, as in lesion-symptom mapping, plus a normative tractogram. Patient diffusion imaging is not needed, which is the appeal of the design and also its main weakness.

**The pipeline.**
1. Segment and normalize the lesions, as in lesion-symptom mapping.
2. Intersect each lesion with the tractogram to estimate what it disconnects. BCBtoolkit returns, per voxel, the proportion of healthy people with a streamline through the lesion. The Lesion Quantification Toolkit returns the percentage of streamlines lost, per voxel, tract, or parcel pair. Those are different quantities; name the one you used.
3. Decide whether to keep the values continuous or binarize them. A cutoff of 50% is common and arbitrary.
4. Test the association with behaviour at each voxel, tract, or parcel pair, with lesion volume in the model, a minimum-coverage rule, and permutation-based correction.
5. Repeat the analysis on the lesions alone and compare.

**The comparison with lesion location is the paper.** Disconnection is computed from the lesion, so the two are correlated by construction. Some published comparisons find that disconnection explains more, others find it comparable or no better. Neither can be assumed for a new behaviour.

**Where it fails review.** The toolkit is named but the tractogram and its sample are not. One cutoff, no sensitivity analysis. No lesion-only comparison. Wording that says a tract "was disconnected" in patients whose tracts were never imaged; "estimated disconnection" is accurate. In tumour cohorts, displaced tissue makes a normative tractogram a poorer fit, and that has to be addressed.

**Not to be confused with** lesion network mapping, which seeds functional connectivity from the lesion, or with fibre filtering, which starts from stimulation volumes and belongs to `dbs-network`.

---

## DBS sweet-spot and probabilistic stimulation mapping (`dbs-sweetspot`)

**Claim it supports.** Stimulating this location is associated with better outcome than stimulating nearby locations.

**Data.** A DBS cohort with per-hemisphere clinical improvement, post-operative imaging, and stimulation settings.

**The pipeline.**
1. Electrode localization: co-register pre- and post-operative imaging, correct for brain shift, normalize to a standard template, reconstruct the lead.
2. Model the stimulated tissue, either as a volume of tissue activated or as an electric field thresholded at a stated value.
3. Mirror all volumes to one hemisphere, stating the direction and the cost.
4. Mask to voxels covered by at least N stimulation volumes.
5. At each surviving voxel, test whether outcomes differ between hemispheres whose volume covers it and those it does not. The test varies across published papers: weighted mean images with permutation FWE, voxel-wise Wilcoxon with a global permutation, signed t-maps with cluster thresholds, or voxel-wise Spearman with FDR. Any of these is defensible; leaving the choice unstated is not.
6. Report the peak twice: as a centre-of-gravity coordinate and in words relative to named nuclei. Compare it against previously published targets.

**Where it fails review.** Bilateral electrodes treated as independent observations. No coverage threshold, so a voxel sampled three times drives the peak. No cross-validation. Sampling bias unaddressed: electrodes cluster at the surgical target, so the map is sharpest exactly where it is least informative.

---

## DBS network mapping (`dbs-network`)

**Claim it supports.** Connectivity from the stimulation site to a particular set of regions predicts clinical outcome, so the therapeutic object is a connectivity profile rather than a coordinate.

**The pipeline** starts identically to the sweet-spot design through electrode localization and stimulation-volume modelling, then diverges.
1. Seed the normative connectome from each stimulation volume to get one connectivity profile per hemisphere.
2. Correlate connectivity with clinical improvement at every voxel across the cohort. The resulting map of correlation coefficients is the **R-map**, the model of optimal connectivity.
3. Predict by spatially correlating each hemisphere's profile with the R-map, producing a similarity index, then correlate that index with actual improvement.
4. Validate. Leave-one-out or k-fold with the R-map recomputed inside each fold is the floor. Cross-cohort prediction in both directions is better. A cohort held out from the start, ideally different in kind, is the strongest claim the design can make.

**Structural connectivity variants** replace the seed map with fibre filtering: test each streamline in a normative tractogram for whether hemispheres it passes through improved more, and display the discriminative tracts.

**The circularity problem is this design's defining hazard.** The R-map is built from the same outcomes it is then correlated against, so the in-sample fit is guaranteed. Papers that survive review report it as a ceiling on explainable variance and withhold its p-value.

---

## Convergent causal mapping (`convergent`)

**Claim it supports.** Two or more independent causal sources point at the same network, and the agreement is itself the evidence.

The sources used in the published literature are lesions, deep brain stimulation, focused ultrasound lesioning, direct electrical stimulation during stereo-EEG, transcranial magnetic stimulation, atrophy patterns, and task or EMG-coupled fMRI. Any network derived from one source is biased toward that source's sampling; convergence across sources is the argument that the network is a property of the symptom.

**The convergence toolkit**, in rough order of strength:
- **Map-to-outcome prediction.** Take the map from source A, compute how strongly each of source B's sites connects to it, and correlate that with source B's outcomes. This does not rest on a spatial statistic at all, which is why it is the strongest move available.
- **Held-out cohort.** A cohort withheld before any analysis, ideally different in kind from everything used to build the map.
- **Cross-cohort prediction in both directions.**
- **Spatial correlation of unthresholded maps** against a null built by permuting outcome labels, conventionally 10,000 times.
- **Conjunction or agreement map.** Retain voxels with the same sign in every input map, multiply the retained values, and z-score. Note which modality could inform which voxels: a map defined only in the cerebellum cannot contribute to a cortical claim.
- **Within-subject negative condition.** Sites in the same patients that did not produce the effect. This removes subject-level confounds that no between-cohort comparison can.

**The pipeline must be identical across arms.** Any difference in connectome, preprocessing, or threshold becomes an alternative explanation for agreement or disagreement.

**Note on nulls.** Published papers in this genre almost all use outcome-label permutation and almost none use spatial-autocorrelation-preserving nulls such as spin tests or BrainSMASH. Outcome permutation controls for the outcome, not for the fact that two smooth brain maps correlate by construction. Saying which you used, and what it does not control for, is what separates a careful paper from a conventional one.

---

## Coordinate network mapping (`coordinate-network`)

**Claim it supports.** Peak coordinates reported across a scattered imaging literature, or atrophy foci, share connectivity to a common network, reconciling findings that disagree at the region level.

**The pipeline** is lesion network mapping with spheres in place of lesions: systematic search, coordinate extraction, conversion into a common space, spheres of a stated radius as seeds, then sensitivity and specificity exactly as in lesion network mapping.

**Its two distinctive weaknesses.** The seed radius is an assumption standing in for a point estimate, and it changes the connectivity profile; run a sensitivity analysis over it. And the coordinates inherit publication bias plus whatever thresholds the original authors chose, so a control condition's coordinates are not optional. Randomly placed grey-matter seeds already produce plausible-looking networks, so the null has to be over seeds, not voxels.

---

## Choosing between them

| If your causal evidence is | Use |
|---|---|
| Lesions and a symptom's presence or absence | `lnm` |
| Lesions and a graded behavioural score, in one cohort with dense coverage | `vlsm`, usually alongside `lnm` |
| Lesions and a behavioural score, asking *which white matter connections* | `disconnection`, with `vlsm` as the comparison |
| Stimulation sites and graded outcome, asking *where* | `dbs-sweetspot` |
| Stimulation sites and graded outcome, asking *connected to what* | `dbs-network` |
| Two or more of the above, from independent sources | `convergent` |
| Published coordinates or atrophy foci | `coordinate-network` |

A study that genuinely spans several rows is a convergent paper, not several papers. Splitting it discards the convergence, which is the strongest evidence you have.
