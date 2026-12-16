#!/usr/bin/env node
/**
 * Copies the canonical knowledge base into each skill's references/ directory.
 *
 * `knowledge/` is the single source of truth. The skills need their own copies
 * because `npx skills add owner/repo --skill lnm-paper` copies one skill
 * directory and nothing else, so a skill that pointed at ../../knowledge would
 * arrive broken. Committing the copies keeps that install self-contained.
 *
 *   node scripts/sync-knowledge.mjs          write the copies
 *   node scripts/sync-knowledge.mjs --check  fail if any copy is stale (CI)
 */

import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const knowledgeDir = join(root, "knowledge");
const skillsDir = join(root, "skills");
const check = process.argv.includes("--check");

/** Which knowledge files each skill carries. Keep skills lean: only what they read. */
const SKILL_FILES = {
  "lnm-paper": [
    "study-designs.md",
    "methods.md",
    "statistics.md",
    "results-and-discussion.md",
    "figures.md",
    "checklists.json",
    "limitations.json",
    "phrasebook.json",
    "designs.json",
  ],
  "lnm-review": ["study-designs.md", "statistics.md", "checklists.json", "limitations.json", "audit-rules.json"],
  "lnm-figures": ["figures.md", "statistics.md", "figure-plans.json", "journals.json"],
  "lnm-ephys-figures": ["figlib-ephys-principles.md", "figlib-ephys.json", "figlib-journals.json", "figures.md"],
  "lnm-imaging-figures": ["figlib-neuroimaging.json", "figlib-journals.json", "figures.md"],
};

const problems = [];
let written = 0;

for (const [skill, files] of Object.entries(SKILL_FILES)) {
  const skillPath = join(skillsDir, skill);
  if (!existsSync(skillPath)) {
    problems.push(`skill directory missing: skills/${skill}`);
    continue;
  }
  const refDir = join(skillPath, "references");
  if (!check) mkdirSync(refDir, { recursive: true });

  for (const file of files) {
    const source = join(knowledgeDir, file);
    if (!existsSync(source)) {
      problems.push(`knowledge/${file} does not exist (required by ${skill})`);
      continue;
    }
    const target = join(refDir, file);
    const content = readFileSync(source, "utf8");
    if (check) {
      if (!existsSync(target) || readFileSync(target, "utf8") !== content) {
        problems.push(`stale: skills/${skill}/references/${file} — run \`npm run sync\``);
      }
    } else {
      writeFileSync(target, content);
      written += 1;
    }
  }

  // Remove copies that are no longer listed, so deletions propagate.
  if (!check && existsSync(refDir)) {
    for (const existing of readdirSync(refDir)) {
      if (!files.includes(existing)) {
        rmSync(join(refDir, existing), { recursive: true, force: true });
        console.log(`removed stale skills/${skill}/references/${existing}`);
      }
    }
  }
}

if (problems.length) {
  console.error(problems.map((p) => `  ${p}`).join("\n"));
  process.exit(1);
}

console.log(check ? "knowledge copies are in sync" : `synced ${written} files into skills/*/references/`);
