/** Response shaping helpers shared by every tool. */

import { CHARACTER_LIMIT } from "./constants.js";

export type ResponseFormat = "markdown" | "json";

export interface ToolText {
  /** The SDK's CallToolResult carries an index signature; mirror it so handlers type-check. */
  [key: string]: unknown;
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/**
 * Trim a response to CHARACTER_LIMIT. Truncation is announced in the text so an
 * agent never silently reasons over half a document, and the note says exactly
 * which parameter narrows the request.
 */
export function capText(text: string, howToNarrow: string): { text: string; truncated: boolean } {
  if (text.length <= CHARACTER_LIMIT) return { text, truncated: false };
  const head = text.slice(0, CHARACTER_LIMIT - 400);
  return {
    text: `${head}\n\n---\n\n**Response truncated** at ${CHARACTER_LIMIT} characters (full length ${text.length}). ${howToNarrow}`,
    truncated: true,
  };
}

export function ok(
  text: string,
  structuredContent?: Record<string, unknown>,
  howToNarrow = "Request a narrower slice to see the rest.",
): ToolText {
  const capped = capText(text, howToNarrow);
  const result: ToolText = { content: [{ type: "text", text: capped.text }] };
  if (structuredContent) result.structuredContent = { ...structuredContent, truncated: capped.truncated };
  return result;
}

/** Errors are returned inside the result so the agent can read and act on them. */
export function fail(message: string): ToolText {
  return { content: [{ type: "text", text: `Error: ${message}` }], isError: true };
}

export function bullets(items: string[]): string {
  return items.map((item) => `- ${item}`).join("\n");
}

export function numbered(items: string[]): string {
  return items.map((item, index) => `${index + 1}. ${item}`).join("\n");
}

export function table(headers: string[], rows: string[][]): string {
  const escape = (cell: string) => cell.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const head = `| ${headers.join(" | ")} |`;
  const rule = `| ${headers.map(() => "---").join(" | ")} |`;
  const body = rows.map((row) => `| ${row.map(escape).join(" | ")} |`).join("\n");
  return [head, rule, body].join("\n");
}

export function render(
  format: ResponseFormat,
  markdown: string,
  structured: Record<string, unknown>,
  howToNarrow?: string,
): ToolText {
  const text = format === "json" ? JSON.stringify(structured, null, 2) : markdown;
  return ok(text, structured, howToNarrow);
}
