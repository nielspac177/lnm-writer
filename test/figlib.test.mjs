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

const { mkdtempSync, mkdirSync, writeFileSync } = await import("node:fs");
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

test("mergeLibrary: annotations from .json, annotations/*.jsonl and root annotations.jsonl", async () => {
  const { mergeLibrary } = await import("../dist/figlib/merge.js");
  const dir = mkdtempSync(join(tmpdir(), "figlib-merge-"));
  mkdirSync(join(dir, "records"));
  mkdirSync(join(dir, "annotations"));
  mkdirSync(join(dir, "curated"));
  const rec = (id) => ({ id, domain: "ephys", figure_types: ["erp"], message: `caption ${id}`, caption: "", panels: [], doi: `10.1/${id}`, journal: "eLife", citations: 0, license: "x", source: "pmc-oa" });
  writeFileSync(join(dir, "records", "ephys.jsonl"), ["A", "B", "C", "D"].map((id) => JSON.stringify(rec(id))).join("\n") + "\n");
  writeFileSync(join(dir, "annotations", "ephys.json"), JSON.stringify({ A: { message: "from json" } }));
  writeFileSync(join(dir, "annotations", "more.jsonl"), JSON.stringify({ id: "B", message: "from dir jsonl", panel_layout: "2x2" }) + "\n");
  writeFileSync(join(dir, "annotations.jsonl"), JSON.stringify({ id: "C", why_it_works: "root", annotated_by: "user" }) + "\n\n" + JSON.stringify({ id: "ZZ", message: "unknown" }) + "\n");
  writeFileSync(join(dir, "curated", "x.json"), JSON.stringify([{ id: "cur", domain: "ephys", doi: "10.1/cur", message: "curated" }, { id: "bad" }]));
  const { records, annotated, curated } = mergeLibrary(dir);
  const by = Object.fromEntries(records.map((r) => [r.id, r]));
  assert.equal(by.A.message, "from json");
  assert.equal(by.B.message, "from dir jsonl");
  assert.equal(by.B.panel_layout, "2x2");
  assert.equal(by.B.annotated_by, "claude");
  assert.equal(by.C.why_it_works, "root");
  assert.equal(by.C.annotated_by, "user");
  assert.equal(by.D.annotated_by, undefined);
  assert.equal(by.cur.source, "curated");
  assert.equal(annotated, 3);
  assert.equal(curated, 1);
  assert.equal(records.length, 5);
});

// ------------------------------------------------- harvest record logic ---

const { pickImage, toRecords, mergeRecords } = await import("../dist/figlib/records.js");

const ccbyMeta = `<permissions><license><ali:license_ref content-type="ccbylicense">https://creativecommons.org/licenses/by/4.0/</ali:license_ref></license></permissions>`;
const ncMeta = `<permissions><license xlink:href="https://creativecommons.org/licenses/by-nc/4.0/"><license-p>NC</license-p></license></permissions>`;
const article = (meta, figs) => `<article><front><journal-meta><journal-title>eLife</journal-title></journal-meta><article-meta><article-id pub-id-type="pmcid">PMC42</article-id><article-id pub-id-type="doi">10.1/x</article-id>${meta}</article-meta></front><body>${figs}</body></article>`;
const fig = (id, extra = "") => `<fig id="${id}"><label>Fig</label><caption><title>Raster of units.</title><p>PSTH.</p></caption>${extra}<graphic xlink:href="${id}.jpg"/></fig>`;

test("pickImage: dotted, extension-less PLoS/PNAS hrefs find their jpg", () => {
  const keys = ["PMC1.1/pbio.3001234.g001.jpg", "PMC1.1/pbio.3001234.g001.tif", "PMC1.1/pbio.3001234.g002.jpg", "PMC1.1/pnas.2101234118fig01.jpg"];
  assert.equal(pickImage(keys, "pbio.3001234.g001"), "PMC1.1/pbio.3001234.g001.jpg");
  assert.equal(pickImage(keys, "pnas.2101234118fig01"), "PMC1.1/pnas.2101234118fig01.jpg");
  assert.equal(pickImage(["PMC1.1/f2.png", "PMC1.1/f2.jpg"], "f2.jpg"), "PMC1.1/f2.jpg");
  assert.equal(pickImage(["PMC1.1/nn_Fig1_HTML.png"], "nn_Fig1_HTML"), "PMC1.1/nn_Fig1_HTML.png");
  assert.equal(pickImage(keys, "pbio.3001234.g003"), undefined);
});

test("toRecords: a non-CC-BY article gives no records by default, view-only records with --license open", () => {
  const nc = parseArticle(article(ncMeta, fig("F1")));
  assert.equal(nc.ccby, false);
  assert.deepEqual(toRecords(nc, "ephys", ephys), []);
  const open = toRecords(nc, "ephys", ephys, "open");
  assert.equal(open.length, 1);
  assert.equal(open[0].reusable, false);
  const by = toRecords(parseArticle(article(ccbyMeta, fig("F1"))), "ephys", ephys);
  assert.equal(by[0].reusable, true);
});

test("toRecords: a figure with its own non-CC-BY permissions is not kept in a CC-BY article", () => {
  const thirdParty = `<permissions><copyright-statement>© Elsevier, reprinted with permission</copyright-statement></permissions>`;
  const a = parseArticle(article(ccbyMeta, fig("F1") + fig("F2", thirdParty)));
  assert.deepEqual(toRecords(a, "ephys", ephys).map((r) => r.id), ["PMC42-F1"]);
  const open = toRecords(a, "ephys", ephys, "open");
  assert.equal(open.find((r) => r.id === "PMC42-F2").reusable, false);
});

test("parseArticle: a CC-BY license inside one figure does not make the article CC-BY", () => {
  const figCc = `<permissions>${ccbyMeta.slice(13, -14)}</permissions>`;
  const a = parseArticle(article("", fig("F1", figCc)));
  assert.equal(a.ccby, false);
});

test("mergeRecords: same id once, new fields win, an old image survives a run without images", () => {
  const old = [{ id: "A", message: "old", image: "images/PMC1/a.jpg" }, { id: "B", message: "b" }];
  const merged = mergeRecords(old, [{ id: "A", message: "new" }, { id: "A", message: "newer" }, { id: "C", message: "c" }]);
  assert.deepEqual(merged.map((r) => r.id), ["A", "B", "C"]);
  assert.equal(merged[0].message, "newer");
  assert.equal(merged[0].image, "images/PMC1/a.jpg");
});
