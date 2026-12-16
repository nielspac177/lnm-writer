/**
 * The harvester's pure parts: which figures of an article become records,
 * which S3 file is a figure's image, and how a run merges into the store.
 *
 * Kept apart from harvest.ts (which runs on import) so they can be unit-tested.
 */

import { classifyTypes, detectColormap, detectSoftware } from "./classify.js";
import type { JatsArticle } from "./jats.js";
import type { Domain, FigureRecord, Taxonomy } from "./schema.js";

/**
 * ccby: keep only figures that may be reused (CC-BY article, and no figure-level
 *       permissions saying otherwise). The default.
 * open: keep every open-access figure locally; non-CC-BY ones are view-only.
 */
export type LicenseMode = "ccby" | "open";

const IMAGE_PREFERENCE = [".jpg", ".jpeg", ".png", ".webp", ".gif", ".tif"];
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|tiff?)$/i;

/**
 * The S3 key of a figure's image. `graphic` is the JATS xlink:href, often
 * without an extension and sometimes dotted ("pbio.3001234.g001"), so only a
 * real image extension is stripped before comparing stems.
 */
export function pickImage(keys: string[], graphic: string): string | undefined {
  const stem = graphic.replace(IMAGE_EXT, "");
  const candidates = keys.filter((k) => {
    const base = k.slice(k.indexOf("/") + 1);
    return base === graphic || base.replace(IMAGE_EXT, "") === stem;
  });
  const rank = (k: string) => {
    const i = IMAGE_PREFERENCE.findIndex((ext) => k.toLowerCase().endsWith(ext));
    return i < 0 ? 99 : i;
  };
  return candidates.sort((a, b) => rank(a) - rank(b))[0];
}

export function toRecords(article: JatsArticle, domain: Domain, tax: Taxonomy, mode: LicenseMode = "ccby"): FigureRecord[] {
  if (!article.pmcid || !article.doi) return [];
  if (mode === "ccby" && !article.ccby) return []; // never keep a non-CC-BY caption by default
  const records: FigureRecord[] = [];
  const software = (caption: string, types: string[]) => {
    const ids = detectSoftware(caption, article.body ?? "", types, tax);
    return ids.length ? { software: ids } : {};
  };
  for (const fig of article.figures) {
    // A figure reproduced from elsewhere carries its own <permissions>; those win over the article's.
    const reusable = article.ccby && (fig.permissions?.ccby ?? true);
    if (mode === "ccby" && !reusable) continue;
    const text = `${fig.title} ${fig.caption}`;
    const types = classifyTypes(text, tax);
    if (types.length === 0 || !fig.figId) continue;
    records.push({
      id: `${article.pmcid}-${fig.figId}`,
      domain,
      figure_types: types,
      message: fig.title || fig.caption.split(/(?<=\.)\s/)[0] || fig.label,
      caption: fig.caption,
      panels: fig.panels,
      colormap: detectColormap(text, tax),
      doi: article.doi,
      pmcid: article.pmcid,
      label: fig.label,
      title: article.title,
      journal: article.journal,
      year: article.year,
      citations: 0,
      license: fig.permissions && !fig.permissions.ccby ? fig.permissions.license : article.license,
      reusable,
      ...software(text, types),
      ...(article.authors?.length ? { authors: article.authors } : {}),
      source: "pmc-oa",
      ...(fig.graphic ? { image: fig.graphic } : {}), // the graphic name; the harvester resolves it to a local path
    });
  }
  return records;
}

/** Merge a run into the stored records: one record per id, new fields win, a stored image survives a run without images. */
/**
 * PMCIDs from a seeds file (npm run figlib:seeds), one per line, "PMC123" or
 * "123"; returned as numeric ids for efetch, deduplicated, junk lines ignored.
 */
export function readPmcidFile(text: string): string[] {
  return [...new Set(text.split(/\s+/).map((l) => /^(?:PMC)?(\d+)$/i.exec(l.trim())?.[1]).filter((x): x is string => !!x))];
}

export function mergeRecords(old: FigureRecord[], fresh: FigureRecord[]): FigureRecord[] {
  const merged = new Map(old.map((r) => [r.id, r]));
  for (const r of fresh) {
    const prev = merged.get(r.id);
    const image = r.image ?? prev?.image;
    merged.set(r.id, { ...prev, ...r, ...(image ? { image } : {}) });
  }
  return [...merged.values()].sort((a, b) => a.id.localeCompare(b.id));
}
