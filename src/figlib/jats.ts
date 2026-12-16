/**
 * Pull figures out of a PubMed Central JATS article.
 *
 * Regex, not an XML parser: we read a handful of well-known elements, PMC's
 * JATS is regular enough for that, and it keeps the package free of an XML
 * dependency. Anything we do not recognise is dropped rather than guessed.
 */

import type { Panel } from "./schema.js";

export interface JatsFigure {
  figId: string;
  label: string;
  title: string; // caption <title>: usually the figure's one-line message
  caption: string; // caption body without the title, as plain text
  panels: Panel[];
  graphic?: string; // xlink:href of the first <graphic>
  /** The figure's own <permissions>, when it has them (e.g. a panel reprinted from another publisher). */
  permissions?: { license: string; ccby: boolean };
}

export interface JatsArticle {
  pmcid?: string;
  doi?: string;
  journal: string;
  title: string;
  year?: number;
  license: string; // license URL, or "unknown"
  ccby: boolean;
  /** Authors (not editors), "Given Surname", in byline order. */
  authors: string[];
  /** The article body as plain text, figures included; "" when PMC withholds the full text. */
  body: string;
  figures: JatsFigure[];
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") {
      const code = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Remove maths (TeX and MathML render as noise in plain text), then all tags. */
function toText(xml: string): string {
  const noMath = xml
    .replace(/<(inline-formula|disp-formula|tex-math|mml:math)\b[\s\S]*?<\/\1>/g, " ")
    .replace(/<(inline-formula|disp-formula|tex-math|mml:math)\b[^>]*\/>/g, " ");
  return decodeEntities(noMath.replace(/<[^>]+>/g, ""))
    .replace(/\s+/g, " ")
    .replace(/\s+([.,;:)])/g, "$1")
    .replace(/\(\s+/g, "(")
    .trim();
}

function first(xml: string, re: RegExp): string | undefined {
  return re.exec(xml)?.[1];
}

/**
 * Panel markers: a bold letter, optionally in parentheses inside or outside
 * the bold, e.g. "<bold>a</bold>,", "(<bold>A</bold>)", "<bold>(b)</bold>",
 * "<bold>c,d</bold>". Bold words ("<bold>Top</bold>") are not markers, and
 * neither is a letter cited mid-sentence ("same as <bold>d</bold>"): a marker
 * opens the caption, a paragraph, or a sentence.
 */
const PANEL_MARKER = /(?<=(?:^|[.;:]|<p\b[^>]*>|<\/p>)\s*)\(?\s*<bold>\s*\(?\s*([A-Za-z](?:\s*[,–-]\s*[A-Za-z])*)\s*\)?\s*<\/bold>\s*\)?\s*[,.:]?/g;

function splitPanels(body: string): Panel[] {
  const markers = [...body.matchAll(PANEL_MARKER)];
  return markers
    .map((m, i) => {
      const start = (m.index ?? 0) + m[0].length;
      const end = markers[i + 1]?.index ?? body.length;
      return { label: (m[1] ?? "").replace(/\s+/g, ""), text: toText(body.slice(start, end)) };
    })
    .filter((p) => p.label && p.text);
}

function parseFigure(attrs: string, inner: string): JatsFigure {
  const captionXml = first(inner, /<caption\b[^>]*>([\s\S]*?)<\/caption>/) ?? "";
  const titleXml = first(captionXml, /<title\b[^>]*>([\s\S]*?)<\/title>/) ?? "";
  const body = captionXml.replace(/<title\b[^>]*>[\s\S]*?<\/title>/, "");
  return {
    figId: first(attrs, /\bid="([^"]+)"/) ?? "",
    label: toText(first(inner, /<label\b[^>]*>([\s\S]*?)<\/label>/) ?? ""),
    title: toText(titleXml),
    caption: toText(body),
    panels: splitPanels(body),
    graphic: first(inner, /<graphic\b[^>]*\bxlink:href="([^"]+)"/),
    ...(/<permissions\b/.test(inner) ? { permissions: parseLicense(first(inner, /(<permissions\b[\s\S]*?<\/permissions>)/) ?? "") } : {}),
  };
}

function parseLicense(xml: string): { license: string; ccby: boolean } {
  const block = first(xml, /(<license[\s>][\s\S]*?<\/license>)/);
  if (!block) return { license: "unknown", ccby: false };
  const url =
    first(block, /<ali:license_ref\b[^>]*>([\s\S]*?)<\/ali:license_ref>/)?.trim() ??
    first(block, /\bxlink:href="([^"]+)"/) ??
    first(block, /(https?:\/\/creativecommons\.org\/licenses\/[^\s"<]+)/);
  // CC-BY only: by-nc, by-nd, by-sa and other variants do not qualify.
  const ccby = /content-type="ccbylicense"/.test(block) || /creativecommons\.org\/licenses\/by\/[\d.]+/.test(url ?? "");
  return { license: url ?? "unknown", ccby };
}

function parseAuthors(xml: string): string[] {
  const meta = first(xml, /<article-meta\b[^>]*>([\s\S]*?)<\/article-meta>/) ?? "";
  const out: string[] = [];
  for (const m of meta.matchAll(/<contrib(\s[^>]*)?>([\s\S]*?)<\/contrib>/g)) {
    if (!/contrib-type="author"/.test(m[1] ?? "")) continue;
    const name = m[2] ?? "";
    const given = toText(first(name, /<given-names\b[^>]*>([\s\S]*?)<\/given-names>/) ?? "");
    const surname = toText(first(name, /<surname\b[^>]*>([\s\S]*?)<\/surname>/) ?? "");
    const full = [given, surname].filter(Boolean).join(" ");
    if (full) out.push(full);
  }
  return out;
}

export function parseArticle(xml: string): JatsArticle {
  const pmcid =
    first(xml, /<article-id pub-id-type="pmcid">\s*(PMC\d+)\s*</) ??
    first(xml, /<article-id pub-id-type="pmc">\s*(\d+)\s*</)?.replace(/^/, "PMC");
  const year = first(xml, /<pub-date\b[^>]*>[\s\S]*?<year>(\d{4})<\/year>/);
  const figures: JatsFigure[] = [];
  for (const m of xml.matchAll(/<fig(\s[^>]*)?>([\s\S]*?)<\/fig>/g)) figures.push(parseFigure(m[1] ?? "", m[2] ?? ""));
  return {
    pmcid,
    doi: first(xml, /<article-id pub-id-type="doi">\s*([^<\s]+)\s*</),
    journal: toText(first(xml, /<journal-title>([\s\S]*?)<\/journal-title>/) ?? ""),
    title: toText(first(xml, /<article-title\b[^>]*>([\s\S]*?)<\/article-title>/) ?? ""),
    year: year ? Number(year) : undefined,
    // The article's license lives in <article-meta>; a figure's own <permissions> must not stand in for it.
    ...parseLicense(first(xml, /<article-meta\b[^>]*>([\s\S]*?)<\/article-meta>/) ?? ""),
    authors: parseAuthors(xml),
    body: toText(first(xml, /<body\b[^>]*>([\s\S]*?)<\/body>/) ?? ""),
    figures,
  };
}

/** Split an efetch response holding several articles into one string per article. */
export function splitArticles(xml: string): string[] {
  return [...xml.matchAll(/<article[\s>][\s\S]*?<\/article>/g)].map((m) => m[0]);
}
