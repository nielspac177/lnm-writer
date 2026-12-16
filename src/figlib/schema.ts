/**
 * The figure library's record: one figure from one paper.
 *
 * Shared by every domain (electrophysiology, neuroimaging). A domain differs
 * only in its taxonomy file, knowledge/figlib-<domain>.json, never in code.
 */

export const DOMAINS = ["ephys", "neuroimaging"] as const;
export type Domain = (typeof DOMAINS)[number];

export interface Panel {
  label: string; // "a", "b", ...
  text: string;
}

export interface FigureRecord {
  id: string; // "<PMCID>-<figId>" for harvested figures, a slug for curated ones
  domain: Domain;
  figure_types: string[]; // taxonomy type ids
  /** What the figure shows, in one sentence. Starts as the caption title; a curator may rewrite it. */
  message: string;
  /** Why the design works. Written by a curator, never by the harvester. */
  why_it_works?: string;
  /** Who wrote message/why_it_works when they are not the caption's own words. */
  annotated_by?: "claude" | "user";
  /** The caption (CC-BY sources) or a description in our own words (curated, paywalled). */
  caption: string;
  panels: Panel[];
  colormap?: string; // taxonomy colormap id
  doi: string;
  pmcid?: string;
  label?: string; // "Fig. 3"
  title?: string; // article title
  journal: string;
  year?: number;
  citations: number; // OpenAlex cited_by_count at harvest time; 0 when unknown
  license: string; // license URL or "unknown"
  /** Image path relative to the library directory. */
  image?: string;
  /** True only for CC-BY figures: the image and caption may be reused with attribution. Others are view-only. */
  reusable?: boolean;
  /** How the panels are laid out, e.g. "2x3 grid, raster above PSTH". Written by a curator. */
  panel_layout?: string;
  /** Analysis software the figure was made with, as taxonomy software ids (e.g. "lead-dbs"). */
  software?: string[];
  /** The article's authors, "Given Surname". */
  authors?: string[];
  source: "pmc-oa" | "curated";
}

/** One curator annotation: fields that override the harvested record. */
export interface Annotation {
  message?: string;
  why_it_works?: string;
  colormap?: string;
  figure_types?: string[];
  panel_layout?: string;
  annotated_by?: "claude" | "user";
}

/** Annotations written in the curation step, keyed by record id. */
export type Annotations = Record<string, Annotation>;

export interface TaxonomyType {
  id: string;
  label: string;
  keywords: string[];
  query: string;
}

/**
 * A software package to tag figures with. A figure is tagged when its caption
 * names the package, or when the article's body names it and the figure has
 * one of `types` (the figures that package typically draws).
 */
export interface TaxonomySoftware {
  id: string;
  keywords: string[];
  types: string[];
}

export interface Taxonomy {
  domain: Domain;
  families: Record<string, string[]>;
  types: TaxonomyType[];
  software?: TaxonomySoftware[];
  colormaps: { id: string; keywords: string[] }[];
}
