/**
 * What may leave this machine in the public figure-library bundle, and how the
 * downloader picks a release. Run after `npm run build`: imports the compiled dist/.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

const { isShareable, shareableRecords, pickRelease, parseSha256 } = await import("../dist/figlib/share.js");

const rec = (over = {}) => ({
  id: "PMC1-F1",
  domain: "neuroimaging",
  figure_types: ["sweet_spot"],
  message: "m",
  caption: "c",
  panels: [],
  doi: "10.1/x",
  pmcid: "PMC1",
  journal: "J",
  year: 2024,
  citations: 3,
  license: "https://creativecommons.org/licenses/by/4.0/",
  reusable: true,
  source: "pmc-oa",
  image: "images/PMC1/f1.jpg",
  ...over,
});

test("a harvested CC BY figure is shareable", () => assert.equal(isShareable(rec()), true));

test("a view-only figure is not shareable", () => {
  assert.equal(isShareable(rec({ reusable: false, license: "https://creativecommons.org/licenses/by-nc-nd/4.0/" })), false);
});

test("a figure marked reusable but carrying a non-CC-BY license is not shareable", () => {
  assert.equal(isShareable(rec({ license: "https://creativecommons.org/licenses/by-nc/4.0/" })), false);
  assert.equal(isShareable(rec({ license: "unknown" })), false);
});

test("a hand-written curated entry is not shareable, even when CC BY", () => {
  assert.equal(isShareable(rec({ source: "curated" })), false);
});

test("shareableRecords keeps only the shareable ones, in order", () => {
  const out = shareableRecords([rec({ id: "a" }), rec({ id: "b", reusable: false }), rec({ id: "c" })]);
  assert.deepEqual(out.map((r) => r.id), ["a", "c"]);
});

const release = (tag, over = {}) => ({
  tag_name: tag,
  draft: false,
  prerelease: false,
  published_at: "2026-12-16T00:00:00Z",
  assets: [
    { name: "figlib-ccby.tar.gz", browser_download_url: `https://example.org/${tag}/figlib-ccby.tar.gz` },
    { name: "figlib-ccby.tar.gz.sha256", browser_download_url: `https://example.org/${tag}/figlib-ccby.tar.gz.sha256` },
  ],
  ...over,
});

test("pickRelease takes the newest published figlib release", () => {
  const got = pickRelease([
    release("figlib-2026.11.01", { published_at: "2026-11-01T00:00:00Z" }),
    release("v0.2.0"),
    release("figlib-2026.12.16"),
    release("figlib-2027.01.01", { draft: true }),
  ]);
  assert.equal(got.tag, "figlib-2026.12.16");
  assert.equal(got.tarUrl, "https://example.org/figlib-2026.12.16/figlib-ccby.tar.gz");
  assert.equal(got.shaUrl, "https://example.org/figlib-2026.12.16/figlib-ccby.tar.gz.sha256");
});

test("pickRelease honours an explicit tag and fails clearly without one", () => {
  const all = [release("figlib-2026.11.01"), release("figlib-2026.12.16")];
  assert.equal(pickRelease(all, "figlib-2026.11.01").tag, "figlib-2026.11.01");
  assert.throws(() => pickRelease(all, "figlib-1999.01.01"), /figlib-1999\.01\.01/);
  assert.throws(() => pickRelease([release("v1")]), /No figlib release/);
});

test("pickRelease skips a release that lacks the bundle or its checksum", () => {
  const broken = release("figlib-2026.12.20", { assets: [{ name: "figlib-ccby.tar.gz", browser_download_url: "u" }] });
  assert.equal(pickRelease([broken, release("figlib-2026.12.16")]).tag, "figlib-2026.12.16");
});

test("parseSha256 reads the hash from sha256sum or shasum output", () => {
  const h = "a".repeat(64);
  assert.equal(parseSha256(`${h}  figlib-ccby.tar.gz\n`), h);
  assert.equal(parseSha256(h.toUpperCase()), h);
  assert.throws(() => parseSha256("not a hash"), /sha256/);
});
