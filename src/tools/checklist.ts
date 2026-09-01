/** The reporting checklist, filtered to a design and optionally to one section. */

import { render, table, type ResponseFormat, type ToolText } from "../format.js";
import { scopedFor } from "./designs.js";

export function methodsChecklist(
  designId: string | undefined,
  section: string | undefined,
  includeOptional: boolean,
  format: ResponseFormat,
): ToolText {
  const { design, checklist } = scopedFor(designId);

  const items = checklist
    .filter((item) => !section || item.section.toLowerCase().includes(section.toLowerCase()))
    .filter((item) => includeOptional || item.severity !== "optional");

  if (!items.length) {
    return render(
      format,
      `No checklist items match design='${designId ?? "any"}' section='${section ?? "any"}'. Call \`lnm_methods_checklist\` with no arguments for the full list.`,
      { count: 0, items: [] },
    );
  }

  const bySection = new Map<string, typeof items>();
  for (const item of items) {
    const list = bySection.get(item.section) ?? [];
    list.push(item);
    bySection.set(item.section, list);
  }

  const heading = design
    ? `# Reporting checklist — ${design.name}`
    : "# Reporting checklist — all designs";

  const lines = [
    heading,
    "",
    `${items.length} items. \`required\` means a reviewer will ask for it by name; \`expected\` means its absence reads as sloppiness.`,
    "",
  ];

  for (const [sectionName, sectionItems] of bySection) {
    lines.push(
      `## ${sectionName}`,
      "",
      table(
        ["", "Report", "Why it matters", "Level"],
        sectionItems.map((item) => ["[ ]", item.item, item.why, item.severity]),
      ),
      "",
    );
  }

  return render(format, lines.join("\n"), {
    design: design?.id ?? null,
    count: items.length,
    items: items.map((item) => ({
      id: item.id,
      section: item.section,
      item: item.item,
      why: item.why,
      severity: item.severity,
    })),
  });
}
