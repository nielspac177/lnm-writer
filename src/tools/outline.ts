/**
 * Turns a described study into a section plan.
 *
 * The plan is deliberately not prose. An agent writes better prose than a
 * template does, but it forgets reporting elements, so the useful thing to hand
 * it is the skeleton plus the specific obligations attached to each section and
 * an explicit list of what the described study is still missing.
 */

import { findDesign, loadKnowledge } from "../knowledge.js";
import { bullets, render, table, type ResponseFormat, type ToolText } from "../format.js";
import { scopedFor } from "./designs.js";

export interface OutlineInput {
  design: string;
  topic: string;
  cohorts?: string[];
  connectome?: string;
  analyses_done?: string[];
  target_journal?: string;
  format: ResponseFormat;
}

export function outlinePaper(input: OutlineInput): ToolText {
  const design = findDesign(input.design);
  if (!design) {
    const available = loadKnowledge()
      .designs.map((d) => `${d.id} (${d.name})`)
      .join("; ");
    return render(
      input.format,
      `Error: unknown design '${input.design}'. Available designs: ${available}. Call \`lnm_classify_design\` if you are not sure which one fits.`,
      { error: "unknown_design", available: loadKnowledge().designs.map((d) => d.id) },
    );
  }

  const { checklist } = scopedFor(design.id);
  const kb = loadKnowledge();

  /** Whole-word match, so 'thresholded at T = 7' does not satisfy a 'threshold robustness' keyword. */
  const mentions = (haystack: string, keyword: string): boolean => {
    const escaped = keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`\\b${escaped}\\b`, "i").test(haystack);
  };

  const declared = [
    ...(input.cohorts ?? []),
    ...(input.analyses_done ?? []),
    input.connectome ?? "",
  ]
    .join(" \n ")
    .toLowerCase();

  const covered = design.mandatoryAnalyses.filter((analysis) =>
    analysis.keywords.some((keyword) => mentions(declared, keyword)),
  );
  const gaps = design.mandatoryAnalyses.filter((analysis) => !covered.includes(analysis));

  const sections = design.skeleton.map((entry) => {
    const items = checklist.filter((item) => item.section.toLowerCase() === entry.section.toLowerCase());
    const frames = kb.phrasebook.filter((group) => group.section.toLowerCase() === entry.section.toLowerCase());
    return {
      section: entry.section,
      subsections: entry.subsections,
      words: entry.words,
      purpose: entry.purpose,
      must_report: items.filter((i) => i.severity === "required").map((i) => i.item),
      should_report: items.filter((i) => i.severity === "expected").map((i) => i.item),
      sentence_frames: frames.flatMap((group) => group.frames).slice(0, 6),
    };
  });

  const structured = {
    design: { id: design.id, name: design.name },
    topic: input.topic,
    target_journal: input.target_journal ?? null,
    sections,
    coverage: {
      satisfied: covered.map((a) => a.label),
      gaps: gaps.map((a) => ({ id: a.id, label: a.label, why: a.why })),
    },
  };

  const lines: string[] = [
    `# Section plan: ${design.name} paper on ${input.topic}`,
    "",
  ];

  if (input.target_journal) {
    lines.push(`Target: ${input.target_journal}. Check its word and figure limits before drafting.`, "");
  }

  if (gaps.length) {
    lines.push(
      "## Gaps to resolve before drafting",
      "",
      "Nothing in the study you described covers these, and each one is an analysis reviewers",
      "of this design routinely demand. Either run it, or plan the sentence that concedes it.",
      "",
      bullets(gaps.map((a) => `**${a.label}** — ${a.why}`)),
      "",
    );
  } else {
    lines.push(
      "## Coverage",
      "",
      "The described study covers every analysis this design normally has to defend. Good.",
      "",
    );
  }

  lines.push("## Skeleton", "", table(["Section", "Words", "What it has to accomplish"], design.skeleton.map((e) => [e.section, e.words, e.purpose])), "");

  for (const section of sections) {
    lines.push(`### ${section.section}`, "");
    if (section.subsections.length) {
      lines.push(`Subsections, in this order: ${section.subsections.map((s) => `*${s}*`).join(" · ")}`, "");
    }
    if (section.must_report.length) {
      lines.push("Must report:", "", bullets(section.must_report), "");
    }
    if (section.should_report.length) {
      lines.push("Expected by reviewers:", "", bullets(section.should_report), "");
    }
  }

  lines.push(
    "## Next calls",
    "",
    bullets([
      "`lnm_methods_checklist` — the full reporting checklist for this design, as a table you can tick off.",
      "`lnm_phrasebook` — sentence frames for whichever section you are drafting.",
      "`lnm_limitations` — the limitation paragraph, filtered to what actually applies to your study.",
      "`lnm_audit_manuscript` — run the draft back through the checklist before you submit.",
    ]),
  );

  return render(input.format, lines.join("\n").replace(/\n{3,}/g, "\n\n"), structured);
}
