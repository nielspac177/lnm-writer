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

// ------------------------------------------------------------------ CLIP ---

const { mkdtempSync, writeFileSync } = await import("node:fs");
const { tmpdir } = await import("node:os");
const { join } = await import("node:path");
const { searchFigures, rankVisual } = await import("../dist/figlib/search.js");

const nrec = (id, over = {}) => ({
  id, domain: "neuroimaging", figure_types: ["surface_render"], message: "Cortical surface map", caption: "Surface render.",
  panels: [], doi: `10.1/${id}`, journal: "Brain", citations: 10, license: "unknown", source: "pmc-oa", ...over,
});

/** records[i] gets CLIP row clipRows.indexOf(i); CLIP vectors are 2-d unit vectors for the test. */
function clipIndex(records, clipRows, clipVecs) {
  const dir = mkdtempSync(join(tmpdir(), "figlib-clip-"));
  const meta = { version: 1, model: "test", dims: 2, built: "2026-01-01T00:00:00Z", records };
  if (clipRows) meta.clip = { model: "test-clip", dims: 2, rows: clipRows };
  writeFileSync(join(dir, "figlib.json"), JSON.stringify(meta));
  writeFileSync(join(dir, "vectors.f32"), Buffer.from(new Float32Array(records.length * 2).buffer));
  if (clipRows) writeFileSync(join(dir, "clip.f32"), Buffer.from(new Float32Array(clipVecs.flat()).buffer));
  process.env.LNM_FIGLIB_DIR = dir;
}

const recs = () => [nrec("noimg"), nrec("red", { image: "images/r.jpg" }), nrec("blue", { image: "images/b.jpg" })];
const query = async () => new Float32Array([1, 0]);

test("visual mode ranks only figures with an image, by CLIP similarity", async () => {
  clipIndex(recs(), [1, 2], [[0.6, 0.8], [1, 0]]);
  const hits = await searchFigures("anything", { k: 5, mode: "visual", clipText: query });
  assert.deepEqual(hits.map((h) => h.id), ["blue", "red"]);
});

test("visual mode respects filters (domain excludes everything)", async () => {
  clipIndex(recs(), [1, 2], [[0.6, 0.8], [1, 0]]);
  assert.deepEqual(await searchFigures("x", { k: 5, mode: "visual", domain: "ephys", clipText: query }), []);
});

test("visual mode without image vectors says how to rebuild", async () => {
  clipIndex(recs());
  await assert.rejects(searchFigures("x", { k: 5, mode: "visual", clipText: query }), /figlib:build/);
});

test("hybrid still works on an index without image vectors", async () => {
  clipIndex(recs());
  assert.equal((await searchFigures("cortical surface", { k: 5, mode: "lexical" })).length, 3);
});

test("rankVisual: candidates without a CLIP row are absent, not ranked last", () => {
  const index = { records: recs(), clip: { model: "t", dims: 2, rows: [1, 2], vectors: new Float32Array([0.6, 0.8, 1, 0]) } };
  assert.deepEqual(rankVisual(index, new Float32Array([0, 1]), new Set([0, 1, 2])).map((r) => r.index), [1, 2]);
});

// --------------------------------------------------- cross-domain merge ---

test("mergeLibrary keeps a figure harvested in two domains; domain annotations stay in their domain", async () => {
  const { mergeLibrary } = await import("../dist/figlib/merge.js");
  const { mkdirSync, rmSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "figlib-merge-"));
  mkdirSync(join(dir, "records"));
  mkdirSync(join(dir, "annotations"));
  const fig = (domain) => JSON.stringify(nrec("PMC9-F1", { domain, doi: "10.1/dbs" }));
  writeFileSync(join(dir, "records", "ephys.jsonl"), fig("ephys") + "\n");
  writeFileSync(join(dir, "records", "neuroimaging.jsonl"), fig("neuroimaging") + "\n");
  writeFileSync(join(dir, "annotations", "neuroimaging.json"), JSON.stringify({ "PMC9-F1": { why_it_works: "imaging note" } }));
  writeFileSync(join(dir, "annotations.jsonl"), JSON.stringify({ id: "PMC9-F1", message: "shared message" }) + "\n");
  const { records } = mergeLibrary(dir);
  rmSync(dir, { recursive: true, force: true });
  assert.deepEqual(records.map((r) => r.domain).sort(), ["ephys", "neuroimaging"]);
  const by = Object.fromEntries(records.map((r) => [r.domain, r]));
  assert.equal(by.neuroimaging.why_it_works, "imaging note");
  assert.equal(by.ephys.why_it_works, undefined);
  assert.equal(by.ephys.message, "shared message"); // an unscoped annotation applies to every domain
  assert.equal(by.neuroimaging.message, "shared message");
});

test("annotation files named <domain>-*.json are scoped to that domain", async () => {
  const { mergeLibrary } = await import("../dist/figlib/merge.js");
  const { mkdirSync, rmSync } = await import("node:fs");
  const dir = mkdtempSync(join(tmpdir(), "figlib-merge-"));
  mkdirSync(join(dir, "records"));
  mkdirSync(join(dir, "annotations"));
  const fig = (domain) => JSON.stringify(nrec("PMC9-F1", { domain, doi: "10.1/dbs" }));
  writeFileSync(join(dir, "records", "ephys.jsonl"), fig("ephys") + "\n");
  writeFileSync(join(dir, "records", "neuroimaging.jsonl"), fig("neuroimaging") + "\n");
  writeFileSync(join(dir, "annotations", "ephys-intracranial-dbs.json"), JSON.stringify({ "PMC9-F1": { why_it_works: "ephys note" } }));
  const by = Object.fromEntries(mergeLibrary(dir).records.map((r) => [r.domain, r]));
  rmSync(dir, { recursive: true, force: true });
  assert.equal(by.ephys.why_it_works, "ephys note");
  assert.equal(by.neuroimaging.why_it_works, undefined);
});

test("a search across domains returns a figure once, not once per domain", async () => {
  clipIndex([nrec("PMC9-F1", { domain: "ephys" }), nrec("PMC9-F1"), nrec("other")]);
  const ids = (await searchFigures("cortical surface", { k: 5, mode: "lexical" })).map((h) => h.id);
  assert.deepEqual(ids.filter((id) => id === "PMC9-F1").length, 1);
});

// ------------------------------------------------- software and authors ---

const { parseArticle } = await import("../dist/figlib/jats.js");

const leadArticle = (captions, body) => ({
  pmcid: "PMC9", doi: "10.1/lead", journal: "Brain", title: "T", year: 2021, license: "https://creativecommons.org/licenses/by/4.0/", ccby: true,
  authors: ["Andreas Horn", "Ningfei Li"], body,
  figures: captions.map((c, i) => ({ figId: `f${i}`, label: `Figure ${i}`, title: c, caption: c, panels: [] })),
});

test("a caption naming Lead-DBS tags the figure lead-dbs", () => {
  const [r] = toRecords(leadArticle(["Lesion network mapping of tremor, rendered with Lead-DBS."], ""), "neuroimaging", tax, "open");
  assert.deepEqual(r?.software, ["lead-dbs"]);
});

test("a body naming Lead-DBS tags its DBS-imaging figures, not its flow diagram", () => {
  const recs = toRecords(
    leadArticle(["Electrode localizations of all patients.", "PRISMA flow diagram of included studies."], "Electrodes were localized using LeadDBS (www.lead-dbs.org)."),
    "neuroimaging", tax, "open",
  );
  assert.deepEqual(recs.map((r) => r.software), [["lead-dbs"], undefined]);
});

test("no Lead-DBS anywhere: no software field", () => {
  const [r] = toRecords(leadArticle(["Electrode localizations of all patients."], "We used our own pipeline."), "neuroimaging", tax, "open");
  assert.equal(r?.software, undefined);
});

test("records carry the article's authors", () => {
  const [r] = toRecords(leadArticle(["Electrode localizations of all patients."], ""), "neuroimaging", tax, "open");
  assert.deepEqual(r?.authors, ["Andreas Horn", "Ningfei Li"]);
});

test("parseArticle reads author names and the body text", () => {
  const xml = `<article><front><article-meta><contrib-group>
    <contrib contrib-type="author"><name><surname>Horn</surname><given-names>Andreas</given-names></name></contrib>
    <contrib contrib-type="author"><name><surname>Li</surname><given-names>Ningfei</given-names></name></contrib>
    <contrib contrib-type="editor"><name><surname>Ed</surname><given-names>Itor</given-names></name></contrib>
    </contrib-group></article-meta></front><body><sec><p>Electrodes were localized with <italic>Lead-DBS</italic>.</p></sec></body></article>`;
  const a = parseArticle(xml);
  assert.deepEqual(a.authors, ["Andreas Horn", "Ningfei Li"]);
  assert.match(a.body, /localized with Lead-DBS\./);
});

test("search filters by software and by author", async () => {
  clipIndex([
    nrec("lead", { software: ["lead-dbs"], authors: ["Andreas Horn"] }),
    nrec("other", { authors: ["Jochen Lehmann"] }),
  ]);
  const ids = async (o) => (await searchFigures("cortical surface", { k: 5, mode: "lexical", ...o })).map((h) => h.id);
  assert.deepEqual(await ids({ software: ["lead-dbs"] }), ["lead"]);
  assert.deepEqual(await ids({ author: "horn" }), ["lead"]);
  assert.deepEqual(await ids({ author: "Andreas Horn" }), ["lead"]);
  assert.deepEqual(await ids({ author: "Ningfei Li" }), []);
});

// ------------------------------------------------------------- recency ---

const { priorBoost } = await import("../dist/figlib/search.js");

test("prior counts citations per year: a 2024 paper with 200 beats a 2010 paper with 1,000", () => {
  const old = nrec("old", { year: 2010, citations: 1000 });
  const recent = nrec("recent", { year: 2024, citations: 200 });
  assert.ok(priorBoost(recent, 2026) > priorBoost(old, 2026));
});

test("prior: with equal citations per year, the newer paper gets the higher boost", () => {
  assert.ok(priorBoost(nrec("a", { year: 2025, citations: 20 }), 2026) > priorBoost(nrec("b", { year: 2018, citations: 90 }), 2026));
});

test("prior stays a small nudge: under +8% for a tier-1, new, highly cited paper", () => {
  assert.ok(priorBoost(nrec("x", { journal: "Nature", year: 2026, citations: 5000 }), 2026) < 1.08);
});

test("min_year keeps papers from that year on and drops undated ones", async () => {
  clipIndex([nrec("y2015", { year: 2015 }), nrec("y2023", { year: 2023 }), nrec("nodate")]);
  const hits = await searchFigures("cortical surface", { k: 5, mode: "lexical", minYear: 2020 });
  assert.deepEqual(hits.map((h) => h.id), ["y2023"]);
});
