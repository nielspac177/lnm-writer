/**
 * The limitations bank.
 *
 * Every limitation ships with the counter that published papers in this genre
 * pair it with, because a bare concession invites the reviewer to finish the
 * sentence for you and a concession plus a reason for why the study still
 * stands does not.
 */

import { render, type ResponseFormat, type ToolText } from "../format.js";
import { scopedFor } from "./designs.js";

export function limitationsFor(
  designId: string | undefined,
  studyFeatures: string[],
  format: ResponseFormat,
): ToolText {
  const { design, limitations } = scopedFor(designId);
  const declared = studyFeatures.join(" \n ").toLowerCase();

  const scored = limitations.map((item) => {
    const retired = item.retiredBy.some((phrase) => declared.includes(phrase.toLowerCase()));
    const triggered =
      item.triggers.length === 0 || item.triggers.some((phrase) => declared.includes(phrase.toLowerCase()));
    return { item, retired, triggered };
  });

  const applies = scored.filter((entry) => entry.triggered && !entry.retired);
  const retired = scored.filter((entry) => entry.retired);

  const lines = [
    design ? `# Limitations to address — ${design.name}` : "# Limitations bank — all designs",
    "",
    `${applies.length} apply to the study as described. Write them as one paragraph in the`,
    "Discussion, ordered most-serious first, each as a concession followed by the reason the",
    "finding survives it. Do not pad the list with limitations that are not yours.",
    "",
  ];

  applies.forEach((entry, index) => {
    lines.push(
      `${index + 1}. **${entry.item.limitation}**`,
      `   ${entry.item.concedeAndCounter}`,
      "",
    );
  });

  if (retired.length) {
    lines.push(
      "## Retired by what you already did",
      "",
      "These are standard for the design but your study addresses them. Say so in the Methods",
      "or Results rather than conceding them in the Discussion.",
      "",
      ...retired.map((entry) => `- ${entry.item.limitation}`),
    );
  }

  return render(format, lines.join("\n"), {
    design: design?.id ?? null,
    applies: applies.map((entry) => ({
      id: entry.item.id,
      limitation: entry.item.limitation,
      concede_and_counter: entry.item.concedeAndCounter,
    })),
    retired: retired.map((entry) => entry.item.id),
  });
}
