# lnm-writer

Agent Skills and an MCP server for writing, refereeing, and illustrating papers in the **lesion network mapping** literature — the family of studies that localize a symptom or a therapeutic effect to a brain network using causal evidence and a normative connectome.

Covers six designs: lesion network mapping, voxel-based lesion-symptom mapping, DBS sweet-spot and probabilistic stimulation mapping, DBS network mapping, convergent causal mapping, and coordinate or atrophy network mapping.

The knowledge base was distilled from a close structural reading of fourteen published papers in this literature. It encodes the section skeletons, the reporting obligations each design carries, the statistics and their failure modes, the figure conventions, the limitations bank, and the sentence frames the genre uses. It contains no text from those papers.

## What it does

| Capability | Skill | MCP tool |
|---|---|---|
| Decide which design a study is | `lnm-paper` | `lnm_classify_design` |
| Plan the sections, and find the analyses that are missing | `lnm-paper` | `lnm_outline_paper` |
| Get the reporting checklist for a design | `lnm-paper` | `lnm_methods_checklist` |
| Read the guidance on methods, statistics, argument, figures | all | `lnm_list_guidance`, `lnm_get_guidance` |
| Get sentence frames for a section | `lnm-paper` | `lnm_phrasebook` |
| Get the limitations that actually apply to this study | `lnm-paper` | `lnm_limitations` |
| Audit a draft for missing reporting elements and overstatement | `lnm-review` | `lnm_audit_manuscript` |
| Plan figures, panels, captions, tables | `lnm-figures` | `lnm_get_guidance` (`figures`) |

The server holds no model and writes no prose. It serves the structure of the genre; the calling agent does the writing.

## Install

### As a Claude Code plugin (skills and MCP server together)

```bash
git clone https://github.com/nielspac177/lnm-writer.git ~/.claude/skills/lnm-writer && cd ~/.claude/skills/lnm-writer && npm install
```

The repository carries a `.claude-plugin/plugin.json`, so any folder under a skills directory containing that manifest loads as a plugin on the next session — with no marketplace and no install step. Restart Claude Code, approve the MCP server when prompted, and all three skills plus the nine tools are available.

### Skills only, on any agent CLI

```bash
npx skills add nielspac177/lnm-writer
```

Installs to Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot, opencode, Zed, and the rest of the agents that CLI supports. Add `-g` for a global install, or `--skill lnm-paper` to take just one. The skills are self-contained: each carries its own copy of the references it reads, so they work with no MCP server present.

### MCP server only, on any MCP client

```bash
git clone https://github.com/nielspac177/lnm-writer.git && cd lnm-writer && npm install
```

`npm install` builds `dist/`. Then register the server with your client.

Claude Code:

```bash
claude mcp add lnm-writer -- node /absolute/path/to/lnm-writer/dist/index.js
```

Codex, in `~/.codex/config.toml`:

```toml
[mcp_servers.lnm-writer]
command = "node"
args = ["/absolute/path/to/lnm-writer/dist/index.js"]
```

Any client that reads an `mcpServers` block, including Cursor, Gemini CLI, and Claude Desktop:

```json
{
  "mcpServers": {
    "lnm-writer": {
      "command": "node",
      "args": ["/absolute/path/to/lnm-writer/dist/index.js"]
    }
  }
}
```

Transport is stdio. The knowledge base is bundled and local, so there is no remote state, no credential, and no network call at runtime.

## Tools

All nine are read-only and annotated as such.

- **`lnm_list_designs`** — the six designs, with the claim each one can establish.
- **`lnm_classify_design`** — scores a free-text study description against every design and returns a ranked list with the signals it matched, plus the analyses reviewers of the winner expect. Declines to guess when nothing matches, and says which facts to add.
- **`lnm_outline_paper`** — a section-by-section plan: subsections in the literature's order, word budgets, per-section reporting obligations, and sentence frames. Leads with the gaps: analyses the design normally has to defend that nothing in the described study covers.
- **`lnm_list_guidance`** / **`lnm_get_guidance`** — the five long-form documents, whole or sliced to one heading.
- **`lnm_methods_checklist`** — 66 reporting items graded required, expected, or optional, each with the reason it matters, filterable by design and section.
- **`lnm_phrasebook`** — 59 sentence frames across 12 groups, by section and purpose.
- **`lnm_limitations`** — the limitations bank filtered by what the study actually did. Each entry pairs the concession with the counter published papers use. Entries the study already answers come back separately as retired, so they are reported as strengths rather than conceded.
- **`lnm_audit_manuscript`** — 36 deterministic checks over a draft, graded blocking, address-before-submission, and consider. Half look for missing reporting elements; the rest look for phrasings that overstate what the design supports, and quote the text that triggered them.

Resources are exposed at `lnm://guidance/{id}`. Two prompts, `write_lnm_paper` and `review_lnm_manuscript`, drive the full workflow.

### What the audit is and is not

It is a text search for required reporting elements. It tells you whether a manuscript says an analysis was done; it cannot tell you whether the analysis was done well. A clean audit is a floor, not a verdict.

## Repository layout

```
knowledge/          single source of truth: 5 markdown documents + 6 JSON data files
skills/             three Agent Skills, each with a committed copy of the references it reads
src/                MCP server (TypeScript, stdio, @modelcontextprotocol/sdk)
scripts/            sync-knowledge.mjs keeps the skill copies identical to knowledge/
test/               smoke.mjs drives the server over a real MCP client session
```

Edit files in `knowledge/`, then `npm run sync`. `npm run build` fails if the copies drift.

## Development

```bash
npm install          # installs and builds
npm run build        # compile, then verify the skill copies are in sync
npm run sync         # propagate knowledge/ into skills/*/references/
node test/smoke.mjs  # 39 end-to-end checks over a real MCP client session
npm run inspect      # open the MCP Inspector against the server
```

## Scope and limits

This encodes the conventions of a specific literature. It will make a manuscript conform to that literature's expectations; it will not make a study sound, and it cannot see your data.

The tools never generate numbers. Where a value is missing, the skills write an explicit placeholder and collect them for you to fill in. A fabricated coordinate or p-value in a neuroimaging manuscript is a research-integrity problem, so this is a hard rule rather than a preference.

## License

MIT. See [LICENSE](LICENSE).
