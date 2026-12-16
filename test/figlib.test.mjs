/**
 * Unit tests for the figure library's pure parts (classifier, JATS parser,
 * ranking). Run after `npm run build`: they import the compiled dist/.
 *
 *   npm run test:unit
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const { loadTaxonomy, classifyTypes, detectColormap, journalTier } = await import("../dist/figlib/classify.js");

const ephys = loadTaxonomy("ephys");

test("classifyTypes finds raster and PSTH in one caption", () => {
  const types = classifyTypes("Raster plot and PSTH of example units aligned to cue onset.", ephys);
  assert.ok(types.includes("raster"), types.join(","));
  assert.ok(types.includes("psth"), types.join(","));
});

test("classifyTypes matches a prefix keyword (topograph*)", () => {
  assert.ok(classifyTypes("Cortical topography of alpha power after stimulation.", ephys).includes("topoplot"));
});

test("classifyTypes returns [] when nothing matches", () => {
  assert.deepEqual(classifyTypes("Behavioural accuracy across sessions.", ephys), []);
});

test("classifyTypes does not match inside a longer word (PAC in 'space')", () => {
  assert.ok(!classifyTypes("Neurons tile the space of the arena.", ephys).includes("pac"));
});

test("detectColormap", () => {
  assert.equal(detectColormap("Power is shown on a colour scale (jet).", ephys), "jet");
  assert.equal(detectColormap("Blue-to-red scale shows t values.", ephys), "diverging");
  assert.equal(detectColormap("No colour words here.", ephys), undefined);
});

test("journalTier", () => {
  assert.equal(journalTier("Nature Neuroscience"), 1);
  assert.equal(journalTier("The Journal of Neuroscience"), 2);
  assert.equal(journalTier("eLife"), 2);
  assert.equal(journalTier("Some Regional Journal"), 3);
});

// ------------------------------------------------------------------ JATS ---

const { parseArticle } = await import("../dist/figlib/jats.js");

// Synthetic article: structure mirrors PMC JATS, text is invented for the test.
const JATS = `<article><front><journal-meta><journal-title-group><journal-title>Nature Neuroscience</journal-title></journal-title-group></journal-meta>
<article-meta><article-id pub-id-type="pmcid">PMC1234567</article-id><article-id pub-id-type="doi">10.1000/test.1</article-id>
<title-group><article-title>A <italic>test</italic> article</article-title></title-group>
<pub-date pub-type="epub"><day>3</day><month>2</month><year>2024</year></pub-date>
<permissions><license><ali:license_ref xmlns:ali="x" content-type="ccbylicense">https://creativecommons.org/licenses/by/4.0/</ali:license_ref><license-p>Open Access</license-p></license></permissions>
</article-meta></front><body>
<fig id="Fig1" position="float"><label>Fig. 1</label><caption><title>Units encode cue &amp; outcome.</title><p><bold>a</bold>, Raster of an example unit <inline-formula><alternatives><tex-math>\\documentclass{minimal}\\begin{document}$x$\\end{document}</tex-math></alternatives></inline-formula>. <bold>b</bold>, PSTH of the same unit.</p></caption><graphic xmlns:xlink="http://www.w3.org/1999/xlink" xlink:href="nn_Fig1_HTML"/></fig>
<fig id="F2"><label>Figure 2.</label><caption><title>Single panel.</title><p>Spectra across sessions.</p></caption><graphic xlink:href="f2.jpg"/></fig>
</body></article>`;

test("parseArticle reads article metadata and CC-BY license", () => {
  const a = parseArticle(JATS);
  assert.equal(a.pmcid, "PMC1234567");
  assert.equal(a.doi, "10.1000/test.1");
  assert.equal(a.journal, "Nature Neuroscience");
  assert.equal(a.year, 2024);
  assert.equal(a.title, "A test article");
  assert.equal(a.ccby, true);
  assert.match(a.license, /licenses\/by\/4\.0/);
});

test("parseArticle splits title, caption and panels; strips TeX; decodes entities", () => {
  const [f1, f2] = parseArticle(JATS).figures;
  assert.equal(f1.figId, "Fig1");
  assert.equal(f1.label, "Fig. 1");
  assert.equal(f1.title, "Units encode cue & outcome.");
  assert.equal(f1.graphic, "nn_Fig1_HTML");
  assert.deepEqual(f1.panels.map((p) => p.label), ["a", "b"]);
  assert.equal(f1.panels[1].text, "PSTH of the same unit.");
  assert.ok(!f1.caption.includes("documentclass"), f1.caption);
  assert.ok(!f1.caption.includes("<"), f1.caption);
  assert.deepEqual(f2.panels, []);
  assert.equal(f2.caption, "Spectra across sessions.");
});

test("parseArticle: eLife-style (<bold>A</bold>) panels", () => {
  const xml = `<article><fig id="fig1"><caption><title>T.</title><p>(<bold>A</bold>) First panel. (<bold>B</bold>) Second panel.</p></caption></fig></article>`;
  assert.deepEqual(parseArticle(xml).figures[0].panels.map((p) => p.label), ["A", "B"]);
});

test("parseArticle: no license or non-BY license is not CC-BY", () => {
  assert.equal(parseArticle("<article></article>").ccby, false);
  const nc = `<article><license xlink:href="https://creativecommons.org/licenses/by-nc/4.0/"><license-p>x</license-p></license></article>`;
  assert.equal(parseArticle(nc).ccby, false);
});

test("parseArticle: bold letters cited mid-sentence are not new panels", () => {
  const xml = `<article><fig id="f"><caption><title>T.</title><p><bold>a</bold>, Raster. <bold>b</bold>, Same as <bold>a</bold> where colour is speed. <bold>c</bold>, Colour code as in <bold>a</bold> and <bold>b</bold>.</p></caption></fig></article>`;
  const panels = parseArticle(xml).figures[0].panels;
  assert.deepEqual(panels.map((p) => p.label), ["a", "b", "c"]);
  assert.equal(panels[1].text, "Same as a where colour is speed.");
});

// ---------------------------------------------------------------- search ---

const { mkdtempSync, writeFileSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { searchFigures } = await import("../dist/figlib/search.js");

function rec(id, over = {}) {
  return {
    id, domain: "ephys", figure_types: ["raster"], message: "Raster of hippocampal units during sleep",
    caption: "Spike raster of example units.", panels: [], doi: `10.1/${id}`, journal: "Some Journal",
    citations: 10, license: "unknown", source: "pmc-oa", ...over,
  };
}

function indexWith(records) {
  const dir = mkdtempSync(join(tmpdir(), "figlib-"));
  writeFileSync(join(dir, "figlib.json"), JSON.stringify({ version: 1, model: "test", dims: 2, built: "2026-01-01T00:00:00Z", records }));
  writeFileSync(join(dir, "vectors.f32"), Buffer.from(new Float32Array(records.length * 2).buffer));
  process.env.LNM_FIGLIB_DIR = dir;
}

test("searchFigures: higher journal tier wins at equal relevance", async () => {
  indexWith([rec("low"), rec("high", { journal: "Nature Neuroscience" })]);
  const hits = await searchFigures("hippocampal raster", { k: 5, mode: "lexical" });
  assert.deepEqual(hits.map((h) => h.id), ["high", "low"]);
});

test("searchFigures: domain, image and citation filters", async () => {
  indexWith([rec("a", { image: "images/a.jpg", citations: 500 }), rec("b", { domain: "neuroimaging" }), rec("c")]);
  assert.deepEqual((await searchFigures("raster", { k: 5, mode: "lexical", domain: "ephys" })).map((h) => h.id).sort(), ["a", "c"]);
  assert.deepEqual((await searchFigures("raster", { k: 5, mode: "lexical", withImageOnly: true })).map((h) => h.id), ["a"]);
  assert.deepEqual((await searchFigures("raster", { k: 5, mode: "lexical", minCitations: 100 })).map((h) => h.id), ["a"]);
});

test("searchFigures: at most 2 figures per paper", async () => {
  indexWith([rec("x1", { doi: "10.1/same" }), rec("x2", { doi: "10.1/same" }), rec("x3", { doi: "10.1/same" })]);
  assert.equal((await searchFigures("raster", { k: 5, mode: "lexical" })).length, 2);
});

test("searchFigures without an index says how to build one", async () => {
  process.env.LNM_FIGLIB_DIR = mkdtempSync(join(tmpdir(), "figlib-empty-"));
  await assert.rejects(searchFigures("raster", { k: 5, mode: "lexical" }), /figlib:build/);
});

test("rerank: the prior reorders near-ties but cannot jump a figure 5 places", async () => {
  const { rerank } = await import("../dist/figlib/search.js");
  const records = [rec("best"), rec("r1"), rec("r2"), rec("r3"), rec("r4"), rec("flagship", { journal: "Nature", citations: 5000 })];
  // Dense cosines are nearly equal: raw-score boosting would let "flagship" leap to the top.
  const ranked = [1.94, 1.938, 1.936, 1.934, 1.932, 1.93].map((score, index) => ({ index, score }));
  const order = rerank(ranked, records).map((r) => records[r.index].id);
  assert.equal(order[0], "best");
  assert.ok(order.indexOf("flagship") >= 2, order.join(","));
});
