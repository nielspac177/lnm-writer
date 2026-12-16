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
