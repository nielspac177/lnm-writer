#!/usr/bin/env node
/**
 * End-to-end smoke test: starts the server over stdio with a real MCP client,
 * lists tools, resources and prompts, then calls every tool including error
 * paths. Exercises the actual protocol rather than the handlers directly, so
 * schema and transport problems surface here rather than in a user's session.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
let failures = 0;
let checks = 0;

function check(label, condition, detail = "") {
  checks += 1;
  if (condition) {
    console.log(`  ok   ${label}`);
  } else {
    failures += 1;
    console.log(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

function textOf(result) {
  return (result.content ?? []).map((c) => c.text ?? "").join("\n");
}

const MANUSCRIPT_GOOD = `
We identified 21 cases of lesion-induced vertigo through a systematic PubMed search using the terms
"vertigo" AND "stroke" AND "lesion", published between 1990 and 2023, following PRISMA. Inclusion
criteria were: (1) rotatory vertigo; (2) a published lesion figure; (3) acute onset. Lesions were
manually traced onto the MNI152 2009b template at 0.5 mm by two raters blinded to the hypothesis;
inter-rater agreement was high. Lesion volume was recorded and included as a covariate. Connectivity
was computed in a normative connectome of resting-state fMRI from 1000 healthy participants (GSP1000).
Correlations were converted with Fisher's r-to-z transformation and combined with a one-sample t-test.
Maps were thresholded at T = 7, corresponding to voxel-wise FWE-corrected p < 10^-6; we repeated the
analysis at alternative thresholds of T = 5 and T = 9. Specificity was assessed against control lesions
causing other syndromes (n = 68) with a two-sample t-test, voxel-wise FWE-corrected p < 0.05.
Twenty-two of 23 lesions (96%) connected to the posterior insula. Similarity between maps was tested
against a null built by permuting outcomes 10,000 times; a BrainSMASH surrogate null was also used.
The study was approved by the institutional review board in accordance with the Declaration of Helsinki
and informed consent was obtained. Peak coordinates were x = -38, y = -18, z = 6 (rho(21) = 0.44,
p = 0.004, 95% CI [0.12, 0.68]). Limitations include the retrospective ascertainment of cases.
Data are available on reasonable request; code is openly available on GitHub. The authors declare no
competing interests. This work was supported by grant 12345.
`.repeat(1);

const MANUSCRIPT_BAD = `
We collected patients who underwent deep brain stimulation and correlated connectivity with outcome.
Connectivity from each volume of tissue activated was correlated with percentage improvement to build
an R-map, and connectivity to the R-map predicted clinical improvement across the cohort (r = 0.62,
p = 0.000). The result was highly significant and a second comparison showed a trend toward
significance. Voxel-wise analysis identified a peak cluster. This proves that the region generates the
symptom and should be targeted in future surgery. We analysed 96 electrodes from 48 patients, treating
each hemisphere separately. This is the first study of its kind.
`.repeat(3);

// Point the corpus at an empty directory: the smoke test must not depend on, or
// read, whatever index the person running it has built from their own papers.
const emptyCorpus = mkdtempSync(join(tmpdir(), "lnm-corpus-"));
const emptyFiglib = mkdtempSync(join(tmpdir(), "lnm-figlib-"));
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [join(root, "dist", "index.js")],
  env: { ...process.env, LNM_CORPUS_DIR: emptyCorpus, LNM_FIGLIB_DIR: emptyFiglib },
});
const client = new Client({ name: "lnm-writer-smoke", version: "0.1.0" });
await client.connect(transport);

console.log("\n== discovery ==");
const { tools } = await client.listTools();
const names = tools.map((t) => t.name).sort();
check(`15 tools registered (${names.length})`, names.length === 15, names.join(", "));
check("all tools prefixed lnm_", names.every((n) => n.startsWith("lnm_")));
check("all tools have descriptions over 200 chars",
  tools.every((t) => (t.description ?? "").length > 200),
  tools.filter((t) => (t.description ?? "").length <= 200).map((t) => t.name).join(","));
check("all tools annotated read-only",
  tools.every((t) => t.annotations?.readOnlyHint === true),
  tools.filter((t) => !t.annotations?.readOnlyHint).map((t) => t.name).join(","));

const { resources } = await client.listResources();
check(`5 guidance resources listed (${resources.length})`, resources.length === 5);
const { prompts } = await client.listPrompts();
check(`2 prompts registered (${prompts.length})`, prompts.length === 2);

console.log("\n== tools ==");
const listDesigns = await client.callTool({ name: "lnm_list_designs", arguments: {} });
check("lnm_list_designs names all seven designs",
  ["lnm", "vlsm", "disconnection", "dbs-sweetspot", "dbs-network", "convergent", "coordinate-network"]
    .every((id) => textOf(listDesigns).includes(id)));
check("lnm_list_designs returns structured content", Boolean(listDesigns.structuredContent));

const classify = await client.callTool({
  name: "lnm_classify_design",
  arguments: {
    description:
      "We traced 21 published lesion case reports causing acute-onset vertigo, compared them with 30 " +
      "control lesions causing other syndromes, and seeded connectivity in a normative connectome.",
  },
});
check("lnm_classify_design picks lnm for a lesion cohort",
  classify.structuredContent?.best_match === "lnm", String(classify.structuredContent?.best_match));

const classifyDbs = await client.callTool({
  name: "lnm_classify_design",
  arguments: {
    description:
      "We localized electrodes with Lead-DBS, modelled the volume of tissue activated for each " +
      "hemisphere, and correlated connectivity from each VTA with clinical improvement to build an R-map.",
  },
});
check("lnm_classify_design picks dbs-network for an R-map study",
  classifyDbs.structuredContent?.best_match === "dbs-network",
  String(classifyDbs.structuredContent?.best_match));

const classifyDisconnection = await client.callTool({
  name: "lnm_classify_design",
  arguments: {
    description:
      "In 120 stroke patients with lesion segmentation we computed disconnectome maps with BCBtoolkit " +
      "and related structural disconnection to a behavioural score of neglect.",
  },
});
check("lnm_classify_design picks disconnection for a disconnectome study",
  classifyDisconnection.structuredContent?.best_match === "disconnection",
  String(classifyDisconnection.structuredContent?.best_match));

const classifyVlsm = await client.callTool({
  name: "lnm_classify_design",
  arguments: {
    description:
      "In 120 stroke patients with lesion segmentation we ran voxel-based lesion-symptom mapping of a " +
      "behavioural score, with lesion volume as covariate.",
  },
});
check("lnm_classify_design still picks vlsm for a voxel-based lesion study",
  classifyVlsm.structuredContent?.best_match === "vlsm", String(classifyVlsm.structuredContent?.best_match));

const classifyNothing = await client.callTool({
  name: "lnm_classify_design",
  arguments: { description: "We measured the height of several tall buildings in the city centre." },
});
check("lnm_classify_design declines to guess on an unrelated description",
  classifyNothing.structuredContent?.best_match === null);

const outline = await client.callTool({
  name: "lnm_outline_paper",
  arguments: {
    design: "lnm",
    topic: "freezing of gait",
    cohorts: ["14 published lesion cases", "59 control lesions causing hemichorea or asterixis"],
    connectome: "GSP1000 resting-state fMRI, n = 1000",
    analyses_done: ["overlap of thresholded maps", "two-sample comparison with control lesions"],
  },
});
check("lnm_outline_paper returns a section plan",
  (outline.structuredContent?.sections ?? []).length === 6);
check("lnm_outline_paper detects the missing threshold-robustness analysis",
  (outline.structuredContent?.coverage?.gaps ?? []).some((g) => g.id === "threshold-robustness"),
  JSON.stringify(outline.structuredContent?.coverage?.gaps?.map((g) => g.id)));
check("lnm_outline_paper credits the analyses already done",
  (outline.structuredContent?.coverage?.satisfied ?? []).length >= 2);

const badDesign = await client.callTool({ name: "lnm_outline_paper", arguments: { design: "nope", topic: "freezing of gait" } });
check("lnm_outline_paper rejects an unknown design with the valid list",
  textOf(badDesign).includes("Available designs"));

const guidanceList = await client.callTool({ name: "lnm_list_guidance", arguments: {} });
check("lnm_list_guidance lists 5 documents", guidanceList.structuredContent?.count === 5);

const stats = await client.callTool({ name: "lnm_get_guidance", arguments: { id: "statistics" } });
check("lnm_get_guidance returns the statistics document", textOf(stats).includes("Circularity") || textOf(stats).includes("circular"));

const section = await client.callTool({
  name: "lnm_get_guidance",
  arguments: { id: "statistics", section: "Coverage" },
});
check("lnm_get_guidance slices to one heading",
  textOf(section).includes("Coverage") && textOf(section).length < 4000, String(textOf(section).length));

const missingDoc = await client.callTool({ name: "lnm_get_guidance", arguments: { id: "nope" } });
check("lnm_get_guidance reports unknown ids as an error result",
  missingDoc.isError === true && textOf(missingDoc).includes("Available documents"));

const checklist = await client.callTool({ name: "lnm_methods_checklist", arguments: { design: "dbs-network" } });
check("lnm_methods_checklist returns items for dbs-network",
  (checklist.structuredContent?.count ?? 0) > 20, String(checklist.structuredContent?.count));
check("lnm_methods_checklist includes the brain-shift item",
  textOf(checklist).toLowerCase().includes("brain-shift"));

const phrases = await client.callTool({ name: "lnm_phrasebook", arguments: { section: "Results" } });
check("lnm_phrasebook returns Results frames", (phrases.structuredContent?.count ?? 0) >= 2);

const lims = await client.callTool({
  name: "lnm_limitations",
  arguments: {
    design: "lnm",
    study_features: ["prospective cohort", "3d lesion volumes", "lesion volume as a covariate"],
  },
});
check("lnm_limitations retires limitations the study answers",
  (lims.structuredContent?.retired ?? []).length >= 2,
  JSON.stringify(lims.structuredContent?.retired));
const limIds = (lims.structuredContent?.applies ?? []).map((l) => l.id);
check("lnm_limitations still returns the untriggerable limitations",
  limIds.includes("normative-connectome") && limIds.includes("correlational-design"),
  limIds.join(","));
check("lnm_limitations drops the ones the study answers",
  !limIds.includes("lesion-volume-confound") && !limIds.includes("2d-tracing"), limIds.join(","));

const auditGood = await client.callTool({
  name: "lnm_audit_manuscript",
  arguments: { manuscript: MANUSCRIPT_GOOD, design: "lnm" },
});
check("audit of a complete Methods reports no blocking findings",
  auditGood.structuredContent?.counts?.error === 0,
  JSON.stringify(auditGood.structuredContent?.findings?.filter((f) => f.severity === "error").map((f) => f.id)));

const auditBad = await client.callTool({
  name: "lnm_audit_manuscript",
  arguments: { manuscript: MANUSCRIPT_BAD, design: "dbs-network" },
});
const badIds = (auditBad.structuredContent?.findings ?? []).map((f) => f.id);
for (const expected of ["proves", "efficacy-claim", "p-equals-zero", "trend-toward-significance",
                        "very-significant", "crossval-present", "ethics", "hemisphere-independence"]) {
  check(`audit flags ${expected}`, badIds.includes(expected), badIds.join(","));
}
check("audit orders blocking findings first",
  (auditBad.structuredContent?.findings ?? [])[0]?.severity === "error");

const auditShort = await client.callTool({ name: "lnm_audit_manuscript", arguments: { manuscript: "too short" } });
check("audit refuses text under 120 words", auditShort.structuredContent?.error === "too_short");

console.log("\n== figures ==");
const plan = await client.callTool({
  name: "lnm_figure_plan",
  arguments: { design: "convergent", journal: "nature", column: "double" },
});
check("lnm_figure_plan sizes to the journal column",
  plan.structuredContent?.width_mm === 180 && plan.structuredContent?.min_dpi === 300,
  JSON.stringify({ w: plan.structuredContent?.width_mm, d: plan.structuredContent?.min_dpi }));
check("lnm_figure_plan returns the convergence figure",
  (plan.structuredContent?.figures ?? []).some((f) => /convergence/i.test(f.title)));
check("lnm_figure_plan states the minimum pixel width",
  (plan.structuredContent?.min_pixels_wide ?? 0) > 2000,
  String(plan.structuredContent?.min_pixels_wide));

const badJournal = await client.callTool({
  name: "lnm_figure_plan", arguments: { design: "lnm", journal: "nope" },
});
check("lnm_figure_plan rejects an unknown journal with the list",
  textOf(badJournal).includes("Known:"));

const badColumn = await client.callTool({
  name: "lnm_figure_plan", arguments: { design: "lnm", journal: "science", column: "one_half" },
});
check("lnm_figure_plan reports a column the journal does not have",
  badColumn.structuredContent?.error === "unknown_column",
  textOf(badColumn).slice(0, 80));

const thinCaption = await client.callTool({
  name: "lnm_caption_check",
  arguments: { caption: "Figure 2. The tremor network derived from beneficial lesions." },
});
const capMissing = (thinCaption.structuredContent?.missing ?? []).map((m) => m.element);
for (const element of ["threshold", "correction", "test", "template", "n"]) {
  check(`caption check flags missing ${element}`, capMissing.includes(element), capMissing.join(","));
}
check("caption check grades threshold and correction as blocking",
  thinCaption.structuredContent?.counts?.blocking === 2,
  JSON.stringify(thinCaption.structuredContent?.counts));

const fullCaption = await client.callTool({
  name: "lnm_caption_check",
  arguments: {
    caption:
      "Figure 2. Lesions causing tremor relief map to a common network. (A) The 11 lesion " +
      "locations traced on the MNI152 template at 2 mm. (B) Overlap of thresholded lesion " +
      "networks; colour encodes the number of lesions connected to each voxel, thresholded " +
      "at T = 7 (voxel-wise FWE-corrected p < 10-6). (C) Specificity against 30 control " +
      "lesions, two-sided two-sample t-test, FWE-corrected p < 0.05. Based on n = 11 cases. " +
      "Shaded bands show 95% confidence intervals. Abbreviations: FWE, family-wise error; " +
      "VIM, ventral intermediate nucleus.",
  },
});
check("caption check passes a complete caption",
  fullCaption.structuredContent?.counts?.blocking === 0,
  JSON.stringify(fullCaption.structuredContent?.missing?.map((m) => m.element)));

console.log("\n== corpus (no index built) ==");
const corpusList = await client.callTool({ name: "lnm_list_corpus", arguments: {} });
check("lnm_list_corpus reports no index and how to build one",
  corpusList.structuredContent?.built === false && textOf(corpusList).includes("corpus:build"));
const corpusSearch = await client.callTool({ name: "lnm_search_corpus", arguments: { query: "control lesions" } });
check("lnm_search_corpus without an index is an error that says how to build one",
  corpusSearch.isError === true && textOf(corpusSearch).includes("corpus:build"));

console.log("\n== figure library (no index built) ==");
const figStatus = await client.callTool({ name: "lnm_figlib_status", arguments: {} });
check("lnm_figlib_status reports no library and how to build one",
  figStatus.structuredContent?.built === false && textOf(figStatus).includes("figlib:build"));
const figFind = await client.callTool({ name: "lnm_find_figures", arguments: { message: "beta bursts in the subthalamic nucleus", domain: "ephys" } });
check("lnm_find_figures without a library is an error that says how to build one",
  figFind.isError === true && textOf(figFind).includes("figlib:build"));

console.log("\n== resources and prompts ==");
const doc = await client.readResource({ uri: "lnm://guidance/figures" });
check("resource lnm://guidance/figures reads", (doc.contents?.[0]?.text ?? "").includes("canonical figure sequence"));

const prompt = await client.getPrompt({
  name: "write_lnm_paper",
  arguments: { topic: "freezing of gait", study: "14 lesion cases and 36 DBS patients" },
});
check("prompt write_lnm_paper embeds the arguments",
  (prompt.messages?.[0]?.content?.text ?? "").includes("freezing of gait"));

console.log("\n== json format ==");
const asJson = await client.callTool({ name: "lnm_list_designs", arguments: { response_format: "json" } });
check("response_format json returns parseable JSON", (() => {
  try { return Array.isArray(JSON.parse(textOf(asJson)).designs); } catch { return false; }
})());

await client.close();

console.log(`\n${checks - failures}/${checks} checks passed`);
process.exit(failures ? 1 : 0);
