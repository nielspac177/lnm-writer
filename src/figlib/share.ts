/**
 * The public figure-library bundle: which figures may leave this machine, and
 * which GitHub release the downloader takes.
 *
 * Only harvested CC BY figures are shared. View-only figures (NC, ND, all rights
 * reserved) stay local, and so do hand-written curated entries, which are edited
 * by hand and may duplicate a paper once it reaches PubMed Central.
 *
 * Kept apart from pack.ts and download.ts (which run on import) so it can be unit-tested.
 */

import type { FigureRecord } from "./schema.js";

export const BUNDLE_ASSET = "figlib-ccby.tar.gz";
export const TAG_PREFIX = "figlib-";
export const RELEASE_REPO = process.env.LNM_FIGLIB_REPO ?? "nielspac177/lnm-writer";

// CC BY itself, any version: not BY-NC, BY-SA, BY-ND and the rest.
const CC_BY = /creativecommons\.org\/licenses\/by\/\d/i;

export function isShareable(r: FigureRecord): boolean {
  return r.reusable === true && r.source !== "curated" && CC_BY.test(r.license ?? "");
}

export function shareableRecords(records: FigureRecord[]): FigureRecord[] {
  return records.filter(isShareable);
}

export interface GithubRelease {
  tag_name: string;
  draft: boolean;
  prerelease: boolean;
  published_at: string | null;
  assets: { name: string; browser_download_url: string }[];
}

export interface ChosenRelease {
  tag: string;
  tarUrl: string;
  shaUrl: string;
}

/** The newest published figlib-* release carrying the bundle and its checksum, or the one named by `tag`. */
export function pickRelease(releases: GithubRelease[], tag?: string): ChosenRelease {
  const usable = releases
    .filter((r) => r.tag_name.startsWith(TAG_PREFIX) && !r.draft)
    .map((r) => {
      const url = (name: string) => r.assets.find((a) => a.name === name)?.browser_download_url;
      return { r, tarUrl: url(BUNDLE_ASSET), shaUrl: url(`${BUNDLE_ASSET}.sha256`) };
    })
    .filter((x): x is { r: GithubRelease; tarUrl: string; shaUrl: string } => !!x.tarUrl && !!x.shaUrl);
  if (tag) {
    const hit = usable.find((x) => x.r.tag_name === tag);
    if (!hit) throw new Error(`No release ${tag} with ${BUNDLE_ASSET} and its .sha256 in ${RELEASE_REPO}`);
    return { tag, tarUrl: hit.tarUrl, shaUrl: hit.shaUrl };
  }
  const newest = usable
    .filter((x) => !x.r.prerelease)
    .sort((a, b) => (b.r.published_at ?? "").localeCompare(a.r.published_at ?? ""))[0];
  if (!newest) throw new Error(`No figlib release with ${BUNDLE_ASSET} in ${RELEASE_REPO}`);
  return { tag: newest.r.tag_name, tarUrl: newest.tarUrl, shaUrl: newest.shaUrl };
}

/** The hash from `sha256sum`/`shasum -a 256` output, lower-cased. */
export function parseSha256(text: string): string {
  const m = /\b([0-9a-f]{64})\b/i.exec(text);
  if (!m?.[1]) throw new Error(`Not a sha256 checksum: ${text.slice(0, 80)}`);
  return m[1].toLowerCase();
}
