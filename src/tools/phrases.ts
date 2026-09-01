/** Genre sentence frames, by section. */

import { loadKnowledge } from "../knowledge.js";
import { render, type ResponseFormat, type ToolText } from "../format.js";

export function phrasebook(section: string | undefined, format: ResponseFormat): ToolText {
  const kb = loadKnowledge();
  const groups = section
    ? kb.phrasebook.filter(
        (group) =>
          group.section.toLowerCase().includes(section.toLowerCase()) ||
          group.purpose.toLowerCase().includes(section.toLowerCase()),
      )
    : kb.phrasebook;

  if (!groups.length) {
    const sections = [...new Set(kb.phrasebook.map((g) => g.section))].join(", ");
    return render(
      format,
      `No phrase group matches "${section}". Sections available: ${sections}.`,
      { count: 0, groups: [] },
    );
  }

  const lines = [
    "# Sentence frames",
    "",
    "Fill these in, then rewrite them so two consecutive sentences never share a shape.",
    "A paper assembled from unmodified frames reads like a form, which is exactly the",
    "texture reviewers notice.",
    "",
  ];

  for (const group of groups) {
    lines.push(`## ${group.section} — ${group.purpose}`, "");
    lines.push(...group.frames.map((frame) => `- ${frame}`), "");
  }

  return render(format, lines.join("\n"), {
    count: groups.length,
    groups: groups.map((g) => ({ section: g.section, purpose: g.purpose, frames: g.frames })),
  });
}
