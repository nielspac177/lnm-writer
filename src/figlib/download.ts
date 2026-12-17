/**
 * Install the public CC BY figure library from a GitHub release, ready to search.
 *
 *   npm run figlib:download                      newest figlib-* release
 *   npm run figlib:download -- --tag figlib-2026.12.16
 *   npm run figlib:download -- --force           replace an existing library
 *
 * Installs into ~/.lnm-writer/figlib (or $LNM_FIGLIB_DIR). The bundle carries
 * a built index, so lnm_find_figures works as soon as this finishes. Its sha256
 * is checked before anything is unpacked.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

import { BUNDLE_ASSET, RELEASE_REPO, parseSha256, pickRelease, type GithubRelease } from "./share.js";
import { figlibDir, readJson } from "./store.js";

const HEADERS = { "User-Agent": "lnm-writer-figlib", Accept: "application/vnd.github+json" };

async function getText(url: string): Promise<string> {
  const res = await fetch(url, { headers: HEADERS });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  return res.text();
}

/** Stream `url` to `file`, returning its sha256 and size. */
async function downloadTo(url: string, file: string): Promise<{ sha: string; bytes: number }> {
  const res = await fetch(url, { headers: { "User-Agent": HEADERS["User-Agent"] } });
  if (!res.ok || !res.body) throw new Error(`${res.status} ${res.statusText} for ${url}`);
  const total = Number(res.headers.get("content-length") ?? 0);
  const hash = createHash("sha256");
  let bytes = 0;
  let shown = -1;
  const body = Readable.fromWeb(res.body as import("node:stream/web").ReadableStream);
  body.on("data", (chunk: Buffer) => {
    hash.update(chunk);
    bytes += chunk.length;
    const pct = total ? Math.floor((100 * bytes) / total) : -1;
    if (pct !== shown && pct % 5 === 0) {
      shown = pct;
      process.stdout.write(`\r  ${(bytes / 1e6).toFixed(0)} MB${total ? ` of ${(total / 1e6).toFixed(0)} MB` : ""}`);
    }
  });
  await pipeline(body, createWriteStream(file));
  process.stdout.write("\n");
  return { sha: hash.digest("hex"), bytes };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const i = argv.indexOf("--tag");
  const tag = i >= 0 ? argv[i + 1] : undefined;
  const force = argv.includes("--force");
  const target = figlibDir();

  const recordsDir = join(target, "records");
  if (!force && existsSync(recordsDir) && readdirSync(recordsDir).some((f) => f.endsWith(".jsonl"))) {
    console.error(
      `A figure library already exists in ${target}.\n` +
        "Run with --force to replace its records and index with the release (your images stay; files of the same name are overwritten),\n" +
        "or set LNM_FIGLIB_DIR to install somewhere else.",
    );
    process.exit(2);
  }

  const releases = JSON.parse(
    await getText(`https://api.github.com/repos/${RELEASE_REPO}/releases?per_page=50`),
  ) as GithubRelease[];
  const chosen = pickRelease(releases, tag);
  console.log(`Release ${chosen.tag} from ${RELEASE_REPO}`);
  const expected = parseSha256(await getText(chosen.shaUrl));

  const tmp = mkdtempSync(join(tmpdir(), "figlib-"));
  try {
    const file = join(tmp, BUNDLE_ASSET);
    const { sha, bytes } = await downloadTo(chosen.tarUrl, file);
    if (sha !== expected) throw new Error(`Checksum mismatch for ${BUNDLE_ASSET}: got ${sha}, expected ${expected}. Nothing was installed.`);
    console.log(`Checksum OK (${(bytes / 1e6).toFixed(0)} MB). Unpacking into ${target} ...`);
    mkdirSync(target, { recursive: true });
    const tar = spawnSync("tar", ["-xzf", file, "-C", target], { stdio: "inherit" });
    if (tar.status !== 0) throw new Error(`tar exited with ${tar.status}`);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  const meta = readJson<{ records?: unknown[] }>(join(target, "figlib.json"), {});
  console.log(`Installed ${meta.records?.length ?? "?"} figures. Restart your agent and search with lnm_find_figures.`);
}

main().catch((error: unknown) => {
  console.error(String(error instanceof Error ? error.message : error));
  process.exit(1);
});
