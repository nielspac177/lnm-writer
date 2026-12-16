/**
 * Domain taxonomy, caption classification and journal tiers. Pure functions
 * over the JSON in knowledge/: adding a figure type or a journal is a data
 * change, not a code change.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { KNOWLEDGE_DIR } from "../knowledge.js";
import { DOMAINS, type Domain, type Taxonomy } from "./schema.js";

const taxonomies = new Map<Domain, Taxonomy>();

export function isDomain(value: string): value is Domain {
  return (DOMAINS as readonly string[]).includes(value);
}

export function loadTaxonomy(domain: Domain): Taxonomy {
  const cached = taxonomies.get(domain);
  if (cached) return cached;
  const file = join(KNOWLEDGE_DIR, `figlib-${domain}.json`);
  let tax: Taxonomy;
  try {
    tax = JSON.parse(readFileSync(file, "utf8")) as Taxonomy;
  } catch (error) {
    throw new Error(
      `No taxonomy for figure-library domain "${domain}" (${file}): ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  taxonomies.set(domain, tax);
  return tax;
}

const patterns = new Map<string, RegExp>();

/**
 * Whole-word, case-insensitive. A trailing `*` matches any word ending
 * ("topograph*" → topography, topographic). Letters or digits on either side
 * block a match, so "PAC" does not fire inside "space" nor "ictal" inside
 * "interictal".
 */
function keywordPattern(keyword: string): RegExp {
  let re = patterns.get(keyword);
  if (!re) {
    const prefix = keyword.endsWith("*");
    const body = (prefix ? keyword.slice(0, -1) : keyword).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    re = new RegExp(`(?<![A-Za-z0-9])${body}${prefix ? "[\\w-]*" : "(?![A-Za-z0-9])"}`, "i");
    patterns.set(keyword, re);
  }
  return re;
}

function matchesAny(text: string, keywords: string[]): boolean {
  return keywords.some((k) => keywordPattern(k).test(text));
}

/** Taxonomy type ids whose keywords occur in the text, in taxonomy order. */
export function classifyTypes(text: string, tax: Taxonomy): string[] {
  return tax.types.filter((t) => matchesAny(text, t.keywords)).map((t) => t.id);
}

/** The first colormap the text names, if any. Captions rarely say; curators fill the rest. */
export function detectColormap(text: string, tax: Taxonomy): string | undefined {
  return tax.colormaps.find((c) => matchesAny(text, c.keywords))?.id;
}

/**
 * Software ids for one figure: named in its caption, or named in the article's
 * body when the figure has one of the types that software draws.
 */
export function detectSoftware(caption: string, body: string, types: string[], tax: Taxonomy): string[] {
  return (tax.software ?? [])
    .filter((s) => matchesAny(caption, s.keywords) || (types.some((t) => s.types.includes(t)) && matchesAny(body, s.keywords)))
    .map((s) => s.id);
}

interface JournalFile {
  tiers: Record<string, string[]>;
  pmc: string[];
}

let journals: { tierOf: Map<string, number>; pmc: string[] } | undefined;

function normalizeJournal(name: string): string {
  return name
    .toLowerCase()
    .replace(/^the\s+/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function journalData() {
  if (!journals) {
    const file = JSON.parse(readFileSync(join(KNOWLEDGE_DIR, "figlib-journals.json"), "utf8")) as JournalFile;
    const tierOf = new Map<string, number>();
    for (const [tier, names] of Object.entries(file.tiers)) {
      for (const name of names) tierOf.set(normalizeJournal(name), Number(tier));
    }
    journals = { tierOf, pmc: file.pmc };
  }
  return journals;
}

/** 1 = flagship, 2 = high-impact specialty, 3 = anything else. */
export function journalTier(journal: string): 1 | 2 | 3 {
  const tier = journalData().tierOf.get(normalizeJournal(journal));
  return tier === 1 || tier === 2 ? tier : 3;
}

/** NLM journal names searched in PubMed Central. */
export function pmcJournals(): string[] {
  return journalData().pmc;
}
