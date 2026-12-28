---
name: lnm-paper
description: Plans and drafts manuscripts in the lesion network mapping literature — lesion network mapping, voxel-based lesion-symptom mapping, DBS sweet-spot and probabilistic stimulation mapping, DBS network mapping and R-maps, convergent lesion-plus-stimulation causal mapping, and coordinate or atrophy network mapping. Use this whenever the user is writing, outlining, restructuring, or expanding any section of a paper that localizes a symptom or a therapeutic effect to a brain network using a normative connectome, and also when they mention lesion network mapping, LNM, atrophy or coordinate network mapping, DBS network mapping, fiber filtering, connectome-based localization, sweet spots or sour spots, probabilistic stimulation maps, volumes of tissue activated, optimal connectivity profiles, R-maps, agreement maps, Lead-DBS, BCBtoolkit, disconnectome or structural disconnection mapping, VLSM or SVR-LSM, GSP1000, or "which network does this symptom come from" — even if they never say the word manuscript.
license: MIT
metadata:
  repository: https://github.com/nielspac177/lnm-writer
  version: "0.1.0"
---

# Writing a lesion network mapping paper

This literature has a tight, well-defined shape. A paper that follows it is easy to referee and hard to reject on structure; one that does not gets sent back for reasons that have nothing to do with the science. Your job is to get the structure and the reporting right so the science is what gets judged.

## What this skill is for

Papers that answer: **where in the brain does this symptom or this therapeutic effect come from?** The evidence is causal — a lesion or a stimulation changed the brain and the symptom followed — and the analysis links scattered causal sites through connectivity computed in a normative connectome.

If the user's study has no causal manipulation and no connectome, this is the wrong skill.

## Bundled references

Read the ones your current task needs, not all of them.

| File | Read it when |
|---|---|
| `references/study-designs.md` | Deciding which design the study is, or what that design must contain |
| `references/methods.md` | Writing or expanding Methods |
| `references/statistics.md` | Any threshold, correction, cross-validation, permutation, or number to report |
| `references/results-and-discussion.md` | Writing the Introduction, Results, or Discussion |
| `references/figures.md` | Planning figures, panels, captions, or tables |
| `references/designs.json` | The section skeleton and mandatory analyses per design |
| `references/checklists.json` | The reporting checklist, graded required / expected / optional |
| `references/limitations.json` | The limitations bank, each with the counter it is paired with |
| `references/phrasebook.json` | Sentence frames per section |

If the `lnm-writer` MCP server is connected, its tools serve the same content and do the filtering for you: `lnm_classify_design`, `lnm_outline_paper`, `lnm_methods_checklist`, `lnm_limitations`, `lnm_audit_manuscript`. Prefer them when available; the bundled files are the fallback.

If the user has built a corpus index (`lnm_list_corpus` lists its papers), `lnm_search_corpus` returns verbatim passages from those papers with DOI, section, and page. Use it to show how a published study worded the thing being drafted — a cohort description, a connectome justification, a limitation — and cite the passage it came from. A passage is what one paper did, not the field's rule: the guidance above sets the standard, the corpus illustrates it. Never paste corpus text into the user's manuscript as their own prose.

## Workflow

### 1. Establish the design before writing anything

Seven designs: `lnm`, `vlsm`, `disconnection`, `dbs-sweetspot`, `dbs-network`, `convergent`, `coordinate-network`. They differ in what supplies the causal evidence and therefore in what the paper is allowed to claim. Read `references/study-designs.md` and name the design out loud with your reason.

A study that spans several designs is a convergent paper. Do not split it; the convergence is the strongest evidence it has.

### 2. Report the gaps before drafting

Each design carries analyses a reviewer expects before believing the central claim: sensitivity and specificity for lesion designs, cross-validation and a circularity statement for prediction designs, an identical pipeline and a spatial null for convergent designs. Check the study against `mandatoryAnalyses` in `references/designs.json`.

**Tell the user what is missing before you write around it.** A manuscript that quietly omits a specificity analysis will come back from review demanding one, and the user would rather know now. Say which analysis is absent, why reviewers ask for it, and what running it would take.

### 3. Draft section by section

Follow the skeleton for the design. Each section is continuous prose in the register of the literature.

**The Introduction is a four-paragraph funnel**: the clinical object and its burden; why the existing literature cannot settle the question; the method as the resolution, with a list of prior syndromes it has worked for; the aim. Where the design supports falsification, write a hypothesis rather than an objective.

**The Methods is the paper.** The standard is that another group could rebuild every map. Every free parameter appears with its value and with what happens at other values. Every step involving human judgement names the human and the blinding.

**The Results open with the cohort and its heterogeneity**, then state the finding as a concession followed by a convergence: *although lesion locations were distributed across the brain, 22 of 23 connected to the posterior insula.* Report negative results inside the analysis that produced the positive ones.

**The Discussion opens by enumerating the findings in the order the aims were stated**, reconciles the result with independent anatomy, foregrounds any disagreement with the textbook, hedges every therapeutic claim as a testable hypothesis, and closes with limitations written as concession-plus-counter.

### 4. Audit before you hand it back

Run `lnm_audit_manuscript` if the server is connected, or check against `references/checklists.json` by hand. Fix every blocking finding. Report what you could not fix and why.

## Never invent a number

Every figure in this genre is a fact about a real cohort: an n, a coordinate, a correlation, a p-value, a threshold, a percentage, a citation. You do not have access to the user's data, so any number you produce that they did not give you is fabricated, and a fabricated coordinate in a neuroimaging manuscript is a research-integrity problem, not a style problem.

Where a value is missing, write an explicit placeholder — `[MNI x, y, z]`, `[n = ?]`, `[r = ?, p = ?]`, `[CITATION]` — and collect every placeholder in a list at the end of your response so the user can fill them in one pass.

This holds no matter how obvious the value seems, how much a draft would read better with a plausible figure in place, or how clearly the surrounding sentences imply what it should be. Illustrative, provisional, and placeholder-that-looks-real are all the same failure. A bracket is never the weaker choice.

## Prose, not bullets

The manuscript body is continuous paragraphs. Bullet points belong in your message to the user, never in the Methods, Results, or Discussion you hand over. Numbered lists appear in exactly two places in this literature: inclusion and exclusion criteria, and enumerated aims or findings.

## Register

First person plural. Past tense in Methods and Results; present for anatomical description and for interpretation in the Discussion; present perfect in the Introduction for accumulated evidence.

Hedging is dense in the Discussion and nearly absent from the Results. Results assert flatly: the connectivity was specific, the fraction was 22 of 23. The Discussion hedges mechanism: may play a role, suggests, is consistent with. That contrast is most of what makes prose read as belonging here.

Name each derived map once and use that name throughout. Keep "network" and "circuit" consistent within the paper.

## Common failures in this genre

| Failure | What to do instead |
|---|---|
| A specificity claim with no control cohort | Say the claim is unsupported and name the control cohort the study needs |
| An in-sample model fit reported with a p-value | Label it circular in the sentence where it appears, withhold the p, report the cross-validated number |
| A threshold with no corrected p-equivalent and no robustness check | Write `T = 7, corresponding to voxel-wise FWE-corrected p < 10⁻⁶` and repeat at two other thresholds |
| Two electrodes from one patient counted as two observations | Report both counts and use a mixed model, per-patient aggregation, or a unilateral design |
| Showing that the derived network contains the input lesions | Write "by definition" into the sentence, and consider whether the panel earns its place |
| "This region generates the symptom" | "Lesions causing the symptom are connected to this region, which may be involved in generating it" |
| "This site should be targeted" | "Whether targeting this site improves outcomes is a testable hypothesis for future work" |
