/** lnm_search_corpus and lnm_list_corpus: retrieval over the user's own papers. */

import { render, table, type ResponseFormat, type ToolText } from "../format.js";
import { corpusDir, loadCorpus } from "../corpus/store.js";
import { listPapers, searchCorpus, type SearchMode } from "../corpus/search.js";

export async function searchCorpusTool(args: {
  query: string;
  k: number;
  papers?: string[];
  sections?: string[];
  mode: SearchMode;
  response_format: ResponseFormat;
}): Promise<ToolText> {
  const hits = await searchCorpus(args.query, { k: args.k, papers: args.papers, sections: args.sections, mode: args.mode });
  const structured = { query: args.query, mode: args.mode, count: hits.length, hits };

  if (hits.length === 0) {
    return render(
      args.response_format,
      `No passages matched **${args.query}** with these filters. Drop the paper or section filter, or try mode "semantic".`,
      structured,
    );
  }
  const blocks = hits.map((h) => {
    const who = h.firstAuthor ? `${h.firstAuthor}${h.year ? ` ${h.year}` : ""}: ` : "";
    const cite = [who + h.title, h.doi ? `doi:${h.doi}` : undefined, `${h.section}, p. ${h.page > 0 ? h.page : "?"}`]
      .filter(Boolean)
      .join(" · ");
    return `### ${h.rank}. ${cite}\n\`${h.paper}\` · score ${h.score.toFixed(3)}\n\n> ${h.text}`;
  });
  const md = [
    `## Corpus passages for: ${args.query}`,
    `${hits.length} passage(s), mode **${args.mode}**. Quote verbatim and cite the DOI with section and page; a passage is evidence of what that paper did, not of a field-wide norm. Section labels are inferred from the PDF layout and can be wrong; page numbers are PDF pages (\`?\` when the source had no page breaks).`,
    ...blocks,
  ].join("\n\n");
  return render(args.response_format, md, structured, "Lower k, or filter by papers or sections.");
}

export function listCorpusTool(format: ResponseFormat): ToolText {
  const corpus = loadCorpus();
  if (!corpus) {
    return render(
      format,
      `No corpus index found in \`${corpusDir()}\`. Build one with \`npm run corpus:build -- /path/to/papers\` in the lnm-writer repository.`,
      { built: false, dir: corpusDir() },
    );
  }
  const papers = listPapers();
  const md = [
    `## Corpus: ${papers.length} papers, ${corpus.passages.length} passages`,
    `Built ${corpus.built} with ${corpus.model}. Index: \`${corpusDir()}\``,
    table(
      ["id", "title", "doi", "passages"],
      papers.map((p) => [p.id, p.title, p.doi ?? "—", String(p.passages)]),
    ),
  ].join("\n\n");
  return render(format, md, { built: true, dir: corpusDir(), model: corpus.model, builtAt: corpus.built, papers });
}
