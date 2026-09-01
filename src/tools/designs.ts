/** Design discovery: what kind of paper is this, and what must it contain. */

import { appliesTo, findDesign, loadKnowledge } from "../knowledge.js";
import { bullets, render, table, type ResponseFormat, type ToolText } from "../format.js";

export function listDesigns(format: ResponseFormat): ToolText {
  const kb = loadKnowledge();
  const structured = {
    count: kb.designs.length,
    designs: kb.designs.map((d) => ({
      id: d.id,
      name: d.name,
      one_line: d.oneLine,
      aliases: d.aliases,
      mandatory_analyses: d.mandatoryAnalyses.map((a) => a.label),
    })),
  };

  const markdown = [
    "# Study designs covered by lnm-writer",
    "",
    table(
      ["id", "Design", "What it establishes"],
      kb.designs.map((d) => [d.id, d.name, d.oneLine]),
    ),
    "",
    "Call `lnm_classify_design` with a description of your data to pick one, or",
    "`lnm_outline_paper` with an `id` from the first column to get a section plan.",
  ].join("\n");

  return render(format, markdown, structured);
}

export function classifyDesign(description: string, format: ResponseFormat): ToolText {
  const kb = loadKnowledge();
  const haystack = description.toLowerCase();

  const scored = kb.designs
    .map((design) => {
      const hits = design.signals.filter((signal) => haystack.includes(signal.toLowerCase()));
      const misses = design.counterSignals.filter((signal) => haystack.includes(signal.toLowerCase()));
      return { design, score: hits.length - misses.length, hits, misses };
    })
    .sort((a, b) => b.score - a.score);

  const best = scored[0]!;
  const confident = best.score > 0 && best.score > (scored[1]?.score ?? 0);

  const structured = {
    best_match: best.score > 0 ? best.design.id : null,
    confident,
    ranked: scored.map((entry) => ({
      id: entry.design.id,
      name: entry.design.name,
      score: entry.score,
      matched_signals: entry.hits,
      counter_signals: entry.misses,
      mandatory_analyses: entry.design.mandatoryAnalyses.map((a) => a.label),
    })),
  };

  const lines: string[] = ["# Design classification", ""];

  if (best.score <= 0) {
    lines.push(
      "No design matched the description strongly. Describe the data sources explicitly:",
      "which cohorts you have (lesion cases, DBS patients, focused ultrasound, TMS, atrophy,",
      "task fMRI), whether outcomes are symptom presence or a graded improvement score, and",
      "whether a second cohort exists for validation. Then call this tool again.",
      "",
    );
  } else {
    lines.push(
      `**Best match: ${best.design.name}** (\`${best.design.id}\`)${confident ? "" : " — but the margin over the runner-up is thin, so read both rows below before committing."}`,
      "",
      best.design.oneLine,
      "",
      "Matched on: " + (best.hits.length ? best.hits.map((h) => `\`${h}\``).join(", ") : "no explicit signals"),
      "",
      "## Analyses a reviewer will expect before believing the central claim",
      "",
      bullets(best.design.mandatoryAnalyses.map((a) => `**${a.label}** — ${a.why}`)),
      "",
    );
  }

  const others = scored.filter((entry) => entry.score > 0 && entry.design.id !== best.design.id);
  if (others.length) {
    lines.push(
      "## Other designs your description also touches",
      "",
      table(
        ["id", "Design", "Signals matched"],
        others.map((entry) => [entry.design.id, entry.design.name, entry.hits.join(", ") || "—"]),
      ),
      "",
      "A study that genuinely spans several rows is usually a convergent-mapping paper.",
      "Check `lnm_outline_paper` with `design: \"convergent\"` before splitting it up.",
    );
  }

  return render(format, lines.join("\n"), structured);
}

/** Checklist items and limitations for one design, used by several tools. */
export function scopedFor(designId?: string) {
  const kb = loadKnowledge();
  const design = designId ? findDesign(designId) : undefined;
  return {
    design,
    checklist: kb.checklist.filter((item) => appliesTo(item.designs, design?.id)),
    limitations: kb.limitations.filter((item) => appliesTo(item.designs, design?.id)),
  };
}
