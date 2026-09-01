/**
 * Deterministic audit of a draft against the reporting checklist.
 *
 * This is a regex pass, not a review. It catches the one class of problem that is
 * cheap to catch and expensive to be caught on: a reporting element the genre
 * requires that is simply absent from the text. It cannot judge whether an
 * analysis was done well, so the output says what is missing and never claims
 * the manuscript is sound.
 */

import { appliesTo, findDesign, loadKnowledge } from "../knowledge.js";
import { render, table, type ResponseFormat, type ToolText } from "../format.js";
import type { AuditRule } from "../types.js";

interface Finding {
  rule: AuditRule;
  kind: "missing" | "present-but-risky";
  evidence?: string;
}

function anyMatch(patterns: string[] | undefined, text: string): { hit: boolean; evidence?: string } {
  if (!patterns?.length) return { hit: false };
  for (const pattern of patterns) {
    let regex: RegExp;
    try {
      regex = new RegExp(pattern, "i");
    } catch {
      continue; // A malformed rule must never take down the audit.
    }
    const match = regex.exec(text);
    if (match) return { hit: true, evidence: match[0].slice(0, 160) };
  }
  return { hit: false };
}

export function auditManuscript(
  manuscript: string,
  designId: string | undefined,
  format: ResponseFormat,
): ToolText {
  const kb = loadKnowledge();
  const design = designId ? findDesign(designId) : undefined;

  if (designId && !design) {
    return render(
      format,
      `Error: unknown design '${designId}'. Available: ${kb.designs.map((d) => d.id).join(", ")}.`,
      { error: "unknown_design" },
    );
  }

  const text = manuscript.replace(/\s+/g, " ");
  const words = manuscript.trim().split(/\s+/).filter(Boolean).length;

  if (words < 120) {
    return render(
      format,
      "The text is under 120 words, which is too short to audit meaningfully. Pass the full manuscript, or at least a complete section.",
      { error: "too_short", words },
    );
  }

  const rules = kb.auditRules.filter((rule) => appliesTo(rule.designs, design?.id));
  const findings: Finding[] = [];
  const passed: AuditRule[] = [];

  for (const rule of rules) {
    if (rule.onlyIfAny?.length && !anyMatch(rule.onlyIfAny, text).hit) continue;

    const forbidden = anyMatch(rule.forbidAny, text);
    if (forbidden.hit) {
      findings.push({ rule, kind: "present-but-risky", evidence: forbidden.evidence });
      continue;
    }

    if (rule.expectAny.length) {
      const expected = anyMatch(rule.expectAny, text);
      if (!expected.hit) findings.push({ rule, kind: "missing" });
      else passed.push(rule);
    } else {
      passed.push(rule);
    }
  }

  const order = { error: 0, warning: 1, info: 2 } as const;
  findings.sort((a, b) => order[a.rule.severity] - order[b.rule.severity]);

  const counts = {
    error: findings.filter((f) => f.rule.severity === "error").length,
    warning: findings.filter((f) => f.rule.severity === "warning").length,
    info: findings.filter((f) => f.rule.severity === "info").length,
  };

  const structured = {
    design: design?.id ?? null,
    words,
    rules_evaluated: rules.length,
    passed: passed.length,
    counts,
    findings: findings.map((finding) => ({
      id: finding.rule.id,
      severity: finding.rule.severity,
      section: finding.rule.section,
      kind: finding.kind,
      looks_for: finding.rule.looksFor,
      message: finding.rule.message,
      fix: finding.rule.fix,
      evidence: finding.evidence ?? null,
    })),
  };

  const lines = [
    `# Reporting audit${design ? ` — ${design.name}` : ""}`,
    "",
    `${words} words. ${passed.length} of ${rules.length} checks satisfied. ` +
      `${counts.error} blocking, ${counts.warning} to address, ${counts.info} to consider.`,
    "",
    "This is a text search for required reporting elements. It cannot tell you whether an",
    "analysis was done correctly, only whether the manuscript says it was done at all.",
    "",
  ];

  if (!findings.length) {
    lines.push("Every reporting element this design requires is present somewhere in the text.");
  } else {
    for (const severity of ["error", "warning", "info"] as const) {
      const group = findings.filter((finding) => finding.rule.severity === severity);
      if (!group.length) continue;
      const label = { error: "Blocking", warning: "Address before submission", info: "Consider" }[severity];
      lines.push(
        `## ${label}`,
        "",
        table(
          ["Section", "Problem", "Fix"],
          group.map((finding) => [
            finding.rule.section,
            finding.kind === "missing"
              ? finding.rule.message
              : `${finding.rule.message} (found: "${finding.evidence}")`,
            finding.rule.fix,
          ]),
        ),
        "",
      );
    }
  }

  return render(format, lines.join("\n"), structured);
}
