/**
 * The neuroimaging taxonomy classifies the captions this literature writes.
 * Run after `npm run build`: imports the compiled dist/.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const { loadTaxonomy, classifyTypes, detectColormap } = await import("../dist/figlib/classify.js");

const tax = loadTaxonomy("neuroimaging");
const has = (caption, id) => {
  const types = classifyTypes(caption, tax);
  assert.ok(types.includes(id), `${id} not in [${types.join(", ")}] for: ${caption}`);
};

test("lesion network map", () => has("Lesion network mapping: lesions connect to a common network.", "network_map"));
test("sweet spot", () => has("Volumes of tissue activated and the probabilistic sweet spot.", "sweet_spot"));
test("VTA", () => has("Volumes of tissue activated and the probabilistic sweet spot.", "vta"));
test("lesion overlap", () => has("Overlap of lesion locations across patients.", "lesion_overlap"));
test("prediction scatter", () => has("Predicted versus observed improvement.", "prediction_scatter"));
test("fiber filtering", () => has("Discriminative fibers associated with tremor improvement.", "fiber_filtering"));
test("disconnectome", () => has("Disconnectome maps of patients with neglect.", "disconnectome"));
test("glass brain", () => has("Results shown on a glass brain.", "glass_brain"));

test("an ephys-only caption is not a neuroimaging figure type", () => {
  assert.deepEqual(classifyTypes("Raster plot of units", tax), []);
});

test("every type sits in exactly one family, and every family member is a type", () => {
  const ids = tax.types.map((t) => t.id);
  const members = Object.values(tax.families).flat();
  assert.equal(new Set(ids).size, ids.length, "duplicate type id");
  assert.deepEqual([...members].sort(), [...ids].sort());
});

test("every type has keywords and a PMC query", () => {
  for (const t of tax.types) {
    assert.ok(t.keywords.length > 0, t.id);
    assert.ok(t.query.length > 0, t.id);
  }
});

test("diverging colormap from caption", () => {
  assert.equal(detectColormap("Positive and negative correlations shown in red and blue.", tax), "red_blue");
});

const { doiFromCorpusName, normalizePmcid } = await import("../dist/figlib/seeds.js");

test("doiFromCorpusName decodes DOI-named corpus files", () => {
  assert.equal(doiFromCorpusName("10.1001_jamaneurol.2023.0001.txt"), "10.1001/jamaneurol.2023.0001");
  assert.equal(doiFromCorpusName("10.1002_acn3.51967.pdf"), "10.1002/acn3.51967");
  assert.equal(doiFromCorpusName("A vertigo network derived from human brain lesions.pdf"), undefined);
});

test("normalizePmcid accepts PMC123 and 123, rejects junk", () => {
  assert.equal(normalizePmcid("PMC4671478"), "PMC4671478");
  assert.equal(normalizePmcid("4671478"), "PMC4671478");
  assert.equal(normalizePmcid(null), undefined);
  assert.equal(normalizePmcid("n/a"), undefined);
});

const { toRecords, readPmcidFile } = await import("../dist/figlib/records.js");

const article = (ccby) => ({
  pmcid: "PMC1", doi: "10.1/x", journal: "Brain", title: "T", year: 2020, license: ccby ? "https://creativecommons.org/licenses/by/4.0/" : "author manuscript", ccby,
  figures: [{ figId: "f1", label: "Figure 1", title: "Lesion network mapping of tremor", caption: "Lesion network mapping of tremor.", panels: [], graphic: "f1.jpg" }],
});

test("--license open keeps a non-CC-BY neuroimaging figure, not reusable; ccby drops it", () => {
  assert.equal(toRecords(article(false), "neuroimaging", tax, "open")[0]?.reusable, false);
  assert.equal(toRecords(article(true), "neuroimaging", tax, "open")[0]?.reusable, true);
  assert.equal(toRecords(article(false), "neuroimaging", tax, "ccby").length, 0);
});

test("readPmcidFile takes PMC123 or 123, dedupes, ignores junk", () => {
  assert.deepEqual(readPmcidFile("PMC12\n12\n34\n\nfoo\n"), ["12", "34"]);
});
