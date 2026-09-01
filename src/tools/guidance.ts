/** Access to the long-form guidance documents. */

import { extractSections, loadKnowledge, readDocument } from "../knowledge.js";
import { ok, render, table, type ResponseFormat, type ToolText } from "../format.js";

export function listGuidance(design: string | undefined, topic: string | undefined, format: ResponseFormat): ToolText {
  const kb = loadKnowledge();
  const docs = kb.documents.filter((doc) => {
    const designOk = !design || doc.designs.includes("all" as never) || doc.designs.includes(design as never);
    const topicOk = !topic || doc.topics.some((t) => t.toLowerCase().includes(topic.toLowerCase()));
    return designOk && topicOk;
  });

  const structured = {
    count: docs.length,
    documents: docs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      summary: doc.summary,
      designs: doc.designs,
      topics: doc.topics,
      resource_uri: `lnm://guidance/${doc.id}`,
    })),
  };

  const markdown = docs.length
    ? [
        "# lnm-writer guidance documents",
        "",
        table(
          ["id", "Title", "Covers"],
          docs.map((doc) => [doc.id, doc.title, doc.summary]),
        ),
        "",
        "Fetch one with `lnm_get_guidance`. Add a `section` argument to pull a single heading",
        "rather than the whole document.",
      ].join("\n")
    : `No guidance document matches those filters. Call \`lnm_list_guidance\` with no arguments to see all ${kb.documents.length}.`;

  return render(format, markdown, structured);
}

export function getGuidance(id: string, section: string | undefined): ToolText {
  const { doc, body } = readDocument(id);

  if (section) {
    const slice = extractSections(body, section);
    if (!slice) {
      const headings = body
        .split("\n")
        .filter((line) => /^#{1,3}\s/.test(line))
        .map((line) => line.replace(/^#+\s*/, ""));
      return ok(
        `No heading in '${doc.title}' matches "${section}". Headings in this document:\n\n${headings
          .map((h) => `- ${h}`)
          .join("\n")}`,
      );
    }
    return ok(`# ${doc.title} — sections matching "${section}"\n\n${slice}`, {
      id: doc.id,
      title: doc.title,
      section,
    });
  }

  return ok(
    body,
    { id: doc.id, title: doc.title, designs: doc.designs, topics: doc.topics },
    `Call \`lnm_get_guidance\` again with a \`section\` argument to fetch one heading of '${doc.title}'.`,
  );
}
