/**
 * Loads the bundled knowledge base from disk.
 *
 * The knowledge base is plain JSON and Markdown rather than TypeScript so that
 * the same files can be shipped three ways without a build step in between:
 * as this server's data, as `references/` inside the Agent Skills, and as
 * something a human can read and edit in a pull request.
 */

import { readFileSync, existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type {
  AuditRule,
  ChecklistItem,
  DesignDefinition,
  GuidanceDocument,
  KnowledgeBase,
  LimitationItem,
  PhraseGroup,
} from "./types.js";

const here = dirname(fileURLToPath(import.meta.url));

/**
 * Resolve the knowledge directory. `dist/` sits next to `knowledge/` in a
 * published install, but during `tsx watch` the module runs from `src/`, so
 * both layouts are probed before giving up. An explicit override helps when
 * the server is vendored somewhere unusual.
 */
function resolveKnowledgeDir(): string {
  const candidates = [
    process.env.LNM_KNOWLEDGE_DIR,
    join(here, "..", "knowledge"),
    join(here, "..", "..", "knowledge"),
  ].filter((candidate): candidate is string => Boolean(candidate));

  for (const candidate of candidates) {
    const absolute = resolve(candidate);
    if (existsSync(join(absolute, "manifest.json"))) return absolute;
  }

  throw new Error(
    `Could not locate the lnm-writer knowledge directory. Looked in: ${candidates
      .map((c) => resolve(c))
      .join(", ")}. Set LNM_KNOWLEDGE_DIR to the directory containing manifest.json.`,
  );
}

export const KNOWLEDGE_DIR = resolveKnowledgeDir();

function readJson<T>(name: string): T {
  const path = join(KNOWLEDGE_DIR, name);
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (error) {
    throw new Error(
      `Failed to read knowledge file ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

let cached: KnowledgeBase | undefined;

/** Load and memoize the knowledge base. */
export function loadKnowledge(): KnowledgeBase {
  if (cached) return cached;

  const manifest = readJson<{ version: string; documents: GuidanceDocument[] }>("manifest.json");

  cached = {
    version: manifest.version,
    documents: manifest.documents,
    designs: readJson<DesignDefinition[]>("designs.json"),
    checklist: readJson<ChecklistItem[]>("checklists.json"),
    limitations: readJson<LimitationItem[]>("limitations.json"),
    phrasebook: readJson<PhraseGroup[]>("phrasebook.json"),
    auditRules: readJson<AuditRule[]>("audit-rules.json"),
  };

  return cached;
}

/** Read the Markdown body of a guidance document. */
export function readDocument(id: string): { doc: GuidanceDocument; body: string } {
  const kb = loadKnowledge();
  const doc = kb.documents.find((d) => d.id === id);
  if (!doc) {
    const available = kb.documents.map((d) => d.id).join(", ");
    throw new Error(`Unknown guidance document '${id}'. Available documents: ${available}`);
  }
  return { doc, body: readFileSync(join(KNOWLEDGE_DIR, doc.file), "utf8") };
}

/** Look up a design by id or by any of its aliases, case-insensitively. */
export function findDesign(idOrAlias: string): DesignDefinition | undefined {
  const kb = loadKnowledge();
  const needle = idOrAlias.trim().toLowerCase();
  return kb.designs.find(
    (design) =>
      design.id === needle ||
      design.name.toLowerCase() === needle ||
      design.aliases.some((alias) => alias.toLowerCase() === needle),
  );
}

/** True when an item scoped to a list of designs applies to `design`. */
export function appliesTo(scope: readonly string[], design: string | undefined): boolean {
  if (scope.includes("all")) return true;
  if (!design) return true;
  return scope.includes(design);
}

export function designIds(): string[] {
  return loadKnowledge().designs.map((d) => d.id);
}

/** Slice a Markdown document down to the sections whose headings match a query. */
export function extractSections(body: string, query: string): string | undefined {
  const needle = query.trim().toLowerCase();
  if (!needle) return body;

  const lines = body.split("\n");
  const kept: string[] = [];
  let capturing = false;
  let captureDepth = 0;

  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      const depth = heading[1]!.length;
      const title = heading[2]!.toLowerCase();
      if (capturing && depth <= captureDepth) capturing = false;
      if (!capturing && title.includes(needle)) {
        capturing = true;
        captureDepth = depth;
      }
    }
    if (capturing) kept.push(line);
  }

  return kept.length ? kept.join("\n").trim() : undefined;
}
