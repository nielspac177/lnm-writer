/**
 * Figure planning and caption checking.
 *
 * Pixels are not this server's job: rendering needs a Python environment with nilearn
 * and SUITPy, and the `lnmfig` command in this repository does it. What the server can
 * do without leaving the conversation is the knowledge half - which figures a design
 * owes, at what printed size, and whether a caption carries what the genre requires.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { KNOWLEDGE_DIR, findDesign, loadKnowledge } from "../knowledge.js";
import { bullets, render, table, type ResponseFormat, type ToolText } from "../format.js";

interface FigureEntry {
  figure: number;
  title: string;
  required: boolean;
  panels: string[];
  why: string;
  tools: string[];
}

interface FigurePlans {
  sequences: Record<string, FigureEntry[]>;
  caption_elements: Record<string, string>;
}

interface JournalEntry {
  name: string;
  single?: number;
  one_half?: number;
  double?: number;
  triple?: number;
  min_font_pt: number;
  min_dpi: number;
  formats: string[];
}

let plansCache: FigurePlans | undefined;
let journalsCache: Record<string, JournalEntry> | undefined;

function plans(): FigurePlans {
  if (!plansCache) {
    plansCache = JSON.parse(readFileSync(join(KNOWLEDGE_DIR, "figure-plans.json"), "utf8"));
  }
  return plansCache!;
}

function journals(): Record<string, JournalEntry> {
  if (!journalsCache) {
    journalsCache = JSON.parse(readFileSync(join(KNOWLEDGE_DIR, "journals.json"), "utf8")).journals;
  }
  return journalsCache!;
}

const MM_PER_INCH = 25.4;

export function figurePlan(
  designId: string,
  journalKey: string,
  column: string,
  format: ResponseFormat,
): ToolText {
  const design = findDesign(designId);
  const sequences = plans().sequences;
  const key = design?.id ?? designId;

  if (!sequences[key]) {
    const available = Object.keys(sequences).join(", ");
    return render(
      format,
      `Error: no figure sequence for design '${designId}'. Available: ${available}. ` +
        `Run \`lnm_classify_design\` if you are not sure which design your study is.`,
      { error: "unknown_design", available: Object.keys(sequences) },
    );
  }

  const table_ = journals();
  const spec = table_[journalKey.toLowerCase()];
  if (!spec) {
    return render(
      format,
      `Error: unknown journal '${journalKey}'. Known: ${Object.keys(table_).sort().join(", ")}.`,
      { error: "unknown_journal", available: Object.keys(table_).sort() },
    );
  }
  const widthMm = spec[column as "single" | "one_half" | "double" | "triple"];
  if (!widthMm) {
    const columns = (["single", "one_half", "double", "triple"] as const).filter(
      (c) => spec[c] !== undefined,
    );
    return render(
      format,
      `Error: ${spec.name} has no '${column}' column. Available: ${columns.join(", ")}.`,
      { error: "unknown_column", available: columns },
    );
  }

  const figures = sequences[key]!;
  const widthIn = widthMm / MM_PER_INCH;

  const structured = {
    design: key,
    journal: spec.name,
    column,
    width_mm: widthMm,
    width_in: Number(widthIn.toFixed(3)),
    min_font_pt: spec.min_font_pt,
    min_dpi: spec.min_dpi,
    accepted_formats: spec.formats,
    min_pixels_wide: Math.ceil(widthIn * spec.min_dpi),
    figures: figures.map((f) => ({
      figure: f.figure, title: f.title, required: f.required,
      panels: f.panels, why: f.why, tools: f.tools,
    })),
    caption_elements: plans().caption_elements,
  };

  const lines: string[] = [
    `# Figure plan: ${design?.name ?? key}`,
    "",
    `Target ${spec.name}, ${column} column: **${widthMm} mm (${widthIn.toFixed(2)} in)** wide, `,
    `minimum type ${spec.min_font_pt} pt, minimum ${spec.min_dpi} dpi, which is at least `,
    `**${Math.ceil(widthIn * spec.min_dpi)} pixels** across. Accepted formats: ${spec.formats.join(", ")}.`,
    "",
    "Author every figure at that width in inches and export without cropping to content. ",
    "A figure scaled afterwards has no defined font size, which is how 4 pt axis labels reach print.",
    "",
    table(
      ["Fig", "Shows", "Required"],
      figures.map((f) => [String(f.figure), f.title, f.required ? "yes" : "optional"]),
    ),
    "",
  ];

  for (const entry of figures) {
    lines.push(`## Figure ${entry.figure} — ${entry.title}${entry.required ? "" : " (optional)"}`, "");
    lines.push(bullets(entry.panels), "");
    if (entry.why) lines.push(entry.why, "");
    if (entry.tools.length) lines.push(`Build with: ${entry.tools.map((t) => `\`${t}\``).join(", ")}`, "");
  }

  lines.push(
    "## Every caption carries",
    "",
    bullets(Object.values(plans().caption_elements)),
    "",
    "Check a draft caption with `lnm_caption_check`, and a finished file with " +
      "`lnmfig audit <file> --journal " + journalKey + " --column " + column + "`.",
  );

  return render(format, lines.join("\n"), structured);
}

const CAPTION_PATTERNS: Record<string, string[]> = {
  threshold: ["threshold", "\\|?[tT]\\s*[>=]\\s*[\\d.]", "thresholded"],
  correction: ["\\bFWE\\b", "family[- ]wise", "\\bFDR\\b", "\\bTFCE\\b", "cluster[- ]",
               "Bonferroni", "corrected", "no adjustment", "uncorrected"],
  template: ["MNI", "ICBM", "fsaverage", "SUIT", "Talairach", "template"],
  test: ["t-?test", "Spearman", "Pearson", "Wilcoxon", "permutation", "Liebermeister",
         "two-?sided", "one-?sided", "two-?tailed"],
  n: ["\\bn\\s*=\\s*\\d", "\\d+\\s*(patients|cases|lesions|hemispheres|subjects|participants)"],
  band: ["confidence interval", "95%\\s*CI", "standard (error|deviation)",
         "shaded (area|band)", "error bars?"],
  statistic: ["\\b[tTzZrR]\\b", "connectivity", "probability", "correlation", "improvement"],
  abbreviations: ["[Aa]bbreviations?:", "\\bstands for\\b"],
};

const SEVERITY: Record<string, string> = {
  threshold: "blocking", correction: "blocking", test: "fix", template: "fix",
  statistic: "fix", n: "fix", panels: "fix", band: "consider", abbreviations: "consider",
};

export function captionCheck(caption: string, format: ResponseFormat): ToolText {
  const text = caption.replace(/\s+/g, " ").trim();
  if (text.split(" ").length < 5) {
    return render(format, "The caption is too short to check. Pass the full caption text.",
      { error: "too_short" });
  }

  const elements = plans().caption_elements;
  const missing: { element: string; needs: string; severity: string }[] = [];

  for (const [key, patterns] of Object.entries(CAPTION_PATTERNS)) {
    const found = patterns.some((p) => new RegExp(p, "i").test(text));
    if (!found) {
      missing.push({ element: key, needs: elements[key] ?? key, severity: SEVERITY[key] ?? "consider" });
    }
  }
  if (!/\([A-F]\)|panel [A-F]/i.test(text)) {
    missing.push({ element: "panels", needs: elements.panels!, severity: "fix" });
  }

  const order = { blocking: 0, fix: 1, consider: 2 } as Record<string, number>;
  missing.sort((a, b) => order[a.severity]! - order[b.severity]!);
  const counts = {
    blocking: missing.filter((m) => m.severity === "blocking").length,
    fix: missing.filter((m) => m.severity === "fix").length,
    consider: missing.filter((m) => m.severity === "consider").length,
  };

  const lines = [
    "# Caption check",
    "",
    `${Object.keys(CAPTION_PATTERNS).length + 1 - missing.length} of ` +
      `${Object.keys(CAPTION_PATTERNS).length + 1} required elements present. ` +
      `${counts.blocking} blocking, ${counts.fix} to fix, ${counts.consider} to consider.`,
    "",
    "A caption has to stand alone, because figures are read out of order and lifted into talks.",
    "",
  ];

  if (!missing.length) {
    lines.push("Every element the genre requires is mentioned somewhere in the caption.");
  } else {
    lines.push(
      table(
        ["Severity", "Missing", "The caption should say"],
        missing.map((m) => [m.severity, m.element, m.needs]),
      ),
      "",
      "Where an element genuinely does not apply, say so rather than omitting it: " +
        "\"no correction for multiple comparisons was applied\" is a statement; silence is not.",
    );
  }

  return render(format, lines.join("\n"), {
    words: text.split(" ").length,
    counts,
    missing: missing.map((m) => ({ element: m.element, severity: m.severity, needs: m.needs })),
  });
}
