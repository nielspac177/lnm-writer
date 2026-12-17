/** lnm_find_figures and lnm_figlib_status: exemplar figures from high-impact papers. */

import { join } from "node:path";

import { render, table, type ResponseFormat, type ToolText } from "../format.js";
import { loadTaxonomy } from "../figlib/classify.js";
import type { Domain, FigureRecord } from "../figlib/schema.js";
import { searchFigures, type FigureSearchMode } from "../figlib/search.js";
import { figlibDir, loadFiglib } from "../figlib/store.js";

const TIER = { 1: "tier 1", 2: "tier 2", 3: "other" } as const;

function typeLabel(r: FigureRecord, id: string): string {
  try {
    return loadTaxonomy(r.domain).types.find((t) => t.id === id)?.label ?? id;
  } catch {
    return id;
  }
}

function excerpt(text: string, max = 300): string {
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, "")} …`;
}

export async function findFiguresTool(args: {
  message: string;
  domain?: Domain;
  figure_types?: string[];
  min_citations?: number;
  min_year?: number;
  with_image_only?: boolean;
  software?: string[];
  author?: string;
  k: number;
  mode: FigureSearchMode;
  response_format: ResponseFormat;
}): Promise<ToolText> {
  const hits = await searchFigures(args.message, {
    k: args.k,
    mode: args.mode,
    domain: args.domain,
    types: args.figure_types,
    minCitations: args.min_citations,
    minYear: args.min_year,
    withImageOnly: args.with_image_only,
    software: args.software,
    author: args.author,
  });
  const dir = figlibDir();
  const results = hits.map((h) => ({
    ...h,
    doi_url: `https://doi.org/${h.doi}`,
    image_path: h.image ? join(dir, h.image) : undefined,
  }));
  const structured = { message: args.message, count: hits.length, library: dir, results };

  if (hits.length === 0) {
    return render(
      args.response_format,
      `No figures matched **${args.message}** with these filters. Drop figure_types, min_citations, min_year, with_image_only, software or author, or rephrase as what the figure should show.`,
      structured,
    );
  }

  const blocks = results.map((h) => {
    const who = h.annotated_by ? ` *(${h.annotated_by === "claude" ? "Claude's annotation" : "curator's annotation"})*` : "";
    const lines = [
      `### ${h.rank}. ${h.message}`,
      `${h.journal || "journal unknown"}${h.year ? ` ${h.year}` : ""} · ${TIER[h.tier]} · ${h.citations} citations · ${h.label ?? "figure"} · [${h.doi}](${h.doi_url})`,
      h.title ? `Paper: *${h.title}*` : "",
      `Type: ${h.figure_types.map((t) => typeLabel(h, t)).join(", ") || "—"}${h.colormap ? ` · colormap: ${h.colormap}` : ""}${h.panels.length ? ` · ${h.panels.length} panels (${h.panels.map((p) => p.label).join("")})` : ""}`,
      h.why_it_works ? `**Why it works**${who}: ${h.why_it_works}` : "",
      h.caption ? `> ${excerpt(h.caption)}` : "",
      h.panel_layout ? `Layout: ${h.panel_layout}` : "",
      h.image_path
        ? h.reusable === false
          ? `Image: \`${h.image_path}\` (open access, not CC-BY: view only, do not reuse; ${h.license})`
          : `Image: \`${h.image_path}\` (reusable (CC-BY); reuse requires attribution; ${h.license})`
        : `No stored image${h.source === "curated" ? " (paywalled: open the DOI)" : " (not available)"}.`,
    ];
    return lines.filter(Boolean).join("\n");
  });

  const md = [
    `## Exemplar figures for: ${args.message}`,
    `${hits.length} figure(s), ranked by relevance with a small boost for journal tier, citations per year and recency; at most two per paper. ` +
      "Borrow the design, not the figure: redraw with your own data and cite the source when the design is distinctive. " +
      "Captions are the authors' words; 'why it works' is a curator's reading, not the authors'.",
    ...blocks,
  ].join("\n\n");
  return render(args.response_format, md, structured, "Lower k or add filters.");
}

export function figlibStatusTool(format: ResponseFormat): ToolText {
  const dir = figlibDir();
  const index = loadFiglib();
  if (!index) {
    return render(
      format,
      `No figure library found in \`${dir}\`. In the lnm-writer repository, either download the ready-built CC BY library:\n\n` +
        "- `npm run figlib:download` (about 6,300 indexed figures with images, ephys and neuroimaging)\n\n" +
        "or build one yourself:\n\n" +
        "1. `npm run figlib:harvest -- --domain ephys` (CC-BY figures from PMC, with images)\n" +
        "2. optional: annotate the best figures (see the lnm-ephys-figures skill)\n" +
        "3. `npm run figlib:build`",
      { built: false, dir },
    );
  }
  const counts = new Map<string, { figures: number; images: number; annotated: number; curated: number; types: Map<string, number> }>();
  for (const r of index.records) {
    const c = counts.get(r.domain) ?? { figures: 0, images: 0, annotated: 0, curated: 0, types: new Map() };
    c.figures += 1;
    if (r.image) c.images += 1;
    if (r.annotated_by) c.annotated += 1;
    if (r.source === "curated") c.curated += 1;
    for (const t of r.figure_types) c.types.set(t, (c.types.get(t) ?? 0) + 1);
    counts.set(r.domain, c);
  }
  const domains = [...counts].map(([domain, c]) => ({
    domain,
    figures: c.figures,
    images: c.images,
    annotated: c.annotated,
    curated: c.curated,
    types: Object.fromEntries([...c.types].sort((a, b) => b[1] - a[1])),
  }));
  const md = [
    `## Figure library: ${index.records.length} figures`,
    `Built ${index.built} with ${index.model}. Location: \`${dir}\``,
    table(
      ["domain", "figures", "with image", "annotated", "curated (DOI only)", "most common types"],
      domains.map((d) => [
        d.domain,
        String(d.figures),
        String(d.images),
        String(d.annotated),
        String(d.curated),
        Object.entries(d.types)
          .slice(0, 6)
          .map(([t, n]) => `${t} ${n}`)
          .join(", "),
      ]),
    ),
  ].join("\n\n");
  return render(format, md, { built: true, dir, model: index.model, builtAt: index.built, domains });
}
