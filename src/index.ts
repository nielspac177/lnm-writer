#!/usr/bin/env node
/**
 * lnm-writer — an MCP server for writing lesion network mapping and
 * connectome-based localization neuroimaging papers.
 *
 * The server holds no model and generates no prose. It serves the structure of
 * the genre: which design a study is, what that design obliges the Methods to
 * report, the section skeleton, the sentence frames, the limitations reviewers
 * raise, and a deterministic audit of a draft against all of it. The calling
 * agent does the writing.
 *
 * Transport is stdio, because the knowledge base is bundled and local: there is
 * no remote state to share and no credential to hold.
 */

import { McpServer, ResourceTemplate } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

import { SERVER_NAME, SERVER_VERSION } from "./constants.js";
import { loadKnowledge, readDocument } from "./knowledge.js";
import { fail } from "./format.js";
import { classifyDesign, listDesigns } from "./tools/designs.js";
import { getGuidance, listGuidance } from "./tools/guidance.js";
import { outlinePaper } from "./tools/outline.js";
import { methodsChecklist } from "./tools/checklist.js";
import { limitationsFor } from "./tools/limitations.js";
import { phrasebook } from "./tools/phrases.js";
import { auditManuscript } from "./tools/audit.js";
import { captionCheck, figurePlan } from "./tools/figures.js";
import { listCorpusTool, searchCorpusTool } from "./tools/corpus.js";
import { figlibStatusTool, findFiguresTool } from "./tools/figlib.js";

const formatArg = z
  .enum(["markdown", "json"])
  .default("markdown")
  .describe("Output format: 'markdown' to read, 'json' for machine processing.");

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });

/** Wrap a handler so a thrown error becomes a readable tool result. */
function guarded<T>(handler: (args: T) => ReturnType<typeof fail>) {
  return async (args: T) => {
    try {
      return handler(args);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  };
}

// ---------------------------------------------------------------- designs ---

server.registerTool(
  "lnm_list_designs",
  {
    title: "List lesion network mapping study designs",
    description: `List every study design this server can plan, check, and audit.

Use this first when you do not yet know which design a study is, or to show a user
the options. Each row names the design, an id you pass to the other tools, and the
claim that design is able to establish.

Designs covered: lesion network mapping, voxel-based lesion-symptom mapping, DBS
sweet-spot/probabilistic stimulation mapping, DBS network mapping (connectivity to
the stimulation volume), convergent multi-modal mapping, and coordinate network
mapping of published findings.

Returns: a table of id, name, and what the design establishes.
Don't use when: you already know the design id — call lnm_outline_paper directly.`,
    inputSchema: { response_format: formatArg },
    annotations: READ_ONLY,
  },
  guarded(({ response_format }: { response_format: "markdown" | "json" }) => listDesigns(response_format)),
);

server.registerTool(
  "lnm_classify_design",
  {
    title: "Classify a study into a design",
    description: `Decide which lesion/stimulation mapping design a described study belongs to.

Pass a free-text description of the data: the cohorts you have, where they came
from, what the outcome variable is, and whether a second cohort exists for
validation. The tool scores every design against that description and returns a
ranked list with the signals it matched, plus the analyses reviewers of the winning
design expect before they will believe the central claim.

Example input: "We traced 21 published lesion cases causing acute-onset vertigo,
compared them against 30 control lesions causing other brainstem syndromes, and
seeded connectivity in the GSP1000 connectome."

Returns: best match, a confidence flag, a ranked table, and the mandatory analyses.
Error handling: when nothing matches, the response says which facts to add to the
description rather than guessing a design.`,
    inputSchema: {
      description: z
        .string()
        .min(20, "Describe the study in at least 20 characters — cohorts, outcome, and data sources.")
        .max(8000)
        .describe("Free-text description of the study: cohorts, data sources, outcome measure, validation."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded(({ description, response_format }: { description: string; response_format: "markdown" | "json" }) =>
    classifyDesign(description, response_format),
  ),
);

// ---------------------------------------------------------------- planning ---

server.registerTool(
  "lnm_outline_paper",
  {
    title: "Plan the sections of a paper",
    description: `Produce a section-by-section plan for a paper of a given design.

The plan gives, per section: the subsections in the order the literature uses them,
a word budget, what the section has to accomplish, the reporting elements that must
appear in it, and sentence frames to start from. Before the skeleton it lists the
gaps: analyses this design normally has to defend that nothing in the study you
described covers.

Call lnm_classify_design first if you do not know the design id.

Args:
  - design: a design id or name, e.g. 'lnm', 'dbs-network', 'convergent'
  - topic: the symptom, syndrome, or effect being localized, e.g. 'freezing of gait'
  - cohorts: one string per cohort, e.g. ['14 published lesion cases', '36 ET patients, VIM-DBS']
  - connectome: the normative connectome, e.g. 'GSP1000 rs-fMRI, n=1000'
  - analyses_done: analyses already run, e.g. ['leave-one-out cross-validation']
  - target_journal: used only to remind you to check word and figure limits

Returns: gaps, a skeleton table, and per-section obligations.`,
    inputSchema: {
      design: z.string().min(2).describe("Design id or name. Run lnm_list_designs to see valid ids."),
      topic: z.string().min(2).max(300).describe("The symptom, syndrome, or therapeutic effect being localized."),
      cohorts: z.array(z.string()).max(20).default([]).describe("One entry per cohort, with n and provenance."),
      connectome: z.string().max(300).optional().describe("Normative connectome name, n, and modality."),
      analyses_done: z.array(z.string()).max(40).default([]).describe("Analyses already run, for gap detection."),
      target_journal: z.string().max(200).optional().describe("Target journal, for word and figure limits."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: {
    design: string;
    topic: string;
    cohorts: string[];
    connectome?: string;
    analyses_done: string[];
    target_journal?: string;
    response_format: "markdown" | "json";
  }) =>
    outlinePaper({
      design: args.design,
      topic: args.topic,
      cohorts: args.cohorts,
      connectome: args.connectome,
      analyses_done: args.analyses_done,
      target_journal: args.target_journal,
      format: args.response_format,
    }),
  ),
);

// --------------------------------------------------------------- guidance ---

server.registerTool(
  "lnm_list_guidance",
  {
    title: "List guidance documents",
    description: `List the long-form guidance documents bundled with this server.

These are the prose references behind the other tools: how each design works, how
the Methods are written, which statistics the genre uses and what they are for,
figure conventions, and how the Discussion is argued. Filter by design or topic.

Returns: id, title, what it covers, and the resource URI for each document.
Fetch one with lnm_get_guidance.`,
    inputSchema: {
      design: z.string().optional().describe("Restrict to documents relevant to this design id."),
      topic: z.string().optional().describe("Substring match against document topics, e.g. 'statistics'."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: { design?: string; topic?: string; response_format: "markdown" | "json" }) =>
    listGuidance(args.design, args.topic, args.response_format),
  ),
);

server.registerTool(
  "lnm_get_guidance",
  {
    title: "Read a guidance document",
    description: `Fetch one guidance document, or one heading within it.

Documents run to several thousand words. Pass 'section' with part of a heading to
pull just that heading and its subheadings; without it you get the whole document,
truncated at 25,000 characters with a note saying so.

Args:
  - id: a document id from lnm_list_guidance
  - section: optional, substring of a heading, e.g. 'specificity' or 'permutation'

Error handling: an unknown id lists the valid ids; a heading that matches nothing
lists the headings that document actually has.`,
    inputSchema: {
      id: z.string().min(1).describe("Document id from lnm_list_guidance."),
      section: z.string().optional().describe("Substring of a heading, to fetch one section."),
    },
    annotations: READ_ONLY,
  },
  guarded((args: { id: string; section?: string }) => getGuidance(args.id, args.section)),
);

// ------------------------------------------------------- checks and craft ---

server.registerTool(
  "lnm_methods_checklist",
  {
    title: "Reporting checklist for a design",
    description: `Return the reporting checklist for a design as a tickable table.

Items are graded: 'required' means a reviewer of this design will ask for it by
name, 'expected' means its absence reads as carelessness, 'optional' means it
strengthens the paper. Each item carries the reason it matters, so you can decide
rather than comply.

Use while drafting the Methods, and again before submission. For a check against
finished text instead of a list to work from, use lnm_audit_manuscript.

Args:
  - design: optional design id; omitted returns items common to every design
  - section: optional, e.g. 'Methods', 'Results', 'Discussion'
  - include_optional: default false`,
    inputSchema: {
      design: z.string().optional().describe("Design id; omit for the design-independent core."),
      section: z.string().optional().describe("Restrict to one section, e.g. 'Methods'."),
      include_optional: z.boolean().default(false).describe("Include items graded 'optional'."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: {
    design?: string;
    section?: string;
    include_optional: boolean;
    response_format: "markdown" | "json";
  }) => methodsChecklist(args.design, args.section, args.include_optional, args.response_format)),
);

server.registerTool(
  "lnm_phrasebook",
  {
    title: "Sentence frames for a section",
    description: `Return the sentence frames this literature uses, grouped by section and purpose.

These are the recurring moves: how a lesion cohort is introduced, how a
sensitivity result is stated, how a specificity contrast is phrased, how a
cross-validated prediction is reported, how a limitation is conceded. They exist to
get the register right, not to be pasted in — a paper built from unedited frames
reads like a form.

Args:
  - section: optional, e.g. 'Abstract', 'Methods', 'Results', 'Discussion'`,
    inputSchema: {
      section: z.string().optional().describe("Section or purpose to filter by."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: { section?: string; response_format: "markdown" | "json" }) =>
    phrasebook(args.section, args.response_format),
  ),
);

server.registerTool(
  "lnm_limitations",
  {
    title: "Limitations that apply to this study",
    description: `Return the limitations a reviewer of this design will raise, filtered to the ones that are actually yours.

Every entry pairs the concession with the counter that published papers use, because
a bare concession invites the reviewer to finish the sentence. Entries your study
already answers are listed separately as 'retired', so you report them as strengths
in the Methods instead of conceding them in the Discussion.

Args:
  - design: design id
  - study_features: what your study did, one string per feature, e.g.
    ['prospective cohort', 'lesions traced from 3D MRI', 'out-of-sample validation cohort',
     'age-matched connectome']. These both trigger and retire entries.

Returns: an ordered list to write as one Discussion paragraph, plus the retired set.`,
    inputSchema: {
      design: z.string().optional().describe("Design id; omit for limitations common to every design."),
      study_features: z
        .array(z.string())
        .max(40)
        .default([])
        .describe("Features of your study, used to include and retire limitations."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: { design?: string; study_features: string[]; response_format: "markdown" | "json" }) =>
    limitationsFor(args.design, args.study_features, args.response_format),
  ),
);

server.registerTool(
  "lnm_audit_manuscript",
  {
    title: "Audit a draft against the reporting checklist",
    description: `Search a draft for the reporting elements this design requires, and for phrasings that overstate what the design supports.

Findings come in three grades: blocking (a reviewer will reject or major-revise on
it), address before submission, and consider. Each finding names the section, the
problem, and the fix. Overstatement findings quote the text that triggered them.

This is a text search, not a review. It tells you whether the manuscript says an
analysis was done; it cannot tell you whether the analysis was done well. A clean
audit is a floor, not a verdict.

Args:
  - manuscript: the full text, or at minimum one complete section (120+ words)
  - design: optional design id; supplying it adds that design's specific checks

Returns: counts, then findings grouped by severity.`,
    inputSchema: {
      manuscript: z
        .string()
        .min(1)
        .max(600000)
        .describe("Manuscript text to audit. Full text preferred; a complete section is the minimum."),
      design: z.string().optional().describe("Design id, to add design-specific checks."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: { manuscript: string; design?: string; response_format: "markdown" | "json" }) =>
    auditManuscript(args.manuscript, args.design, args.response_format),
  ),
);

// ----------------------------------------------------------------- figures ---

server.registerTool(
  "lnm_figure_plan",
  {
    title: "Plan the figure set for a paper",
    description: `Return the canonical figure sequence for a design, sized to a journal's column.

This literature's figure order is fixed and readers expect it: inputs and method, then
the core result with sensitivity beside specificity, then the robustness grid, then the
derived network, then the convergence or translational figure. Each entry lists its
panels, why the figure exists, and which lnmfig command builds it.

The sizing half matters as much as the sequence. The response gives the column width in
millimetres and inches, the minimum type size, the minimum resolution, and the pixel
width that follows, because a figure authored at an arbitrary size and scaled afterwards
has no defined font size.

Args:
  - design: a design id, e.g. 'lnm', 'dbs-network', 'convergent'
  - journal: a journal key, e.g. 'nature', 'brain', 'jama', 'neurology', 'generic'
  - column: 'single', 'one_half', 'double', or 'triple'

Rendering itself is not done here: it needs nilearn and SUITPy. Use the \`lnmfig\`
command from the lnm-writer repository, which this plan names per figure.`,
    inputSchema: {
      design: z.string().min(2).describe("Design id. Run lnm_list_designs for valid ids."),
      journal: z.string().default("generic").describe("Journal key, e.g. nature, brain, jama."),
      column: z.enum(["single", "one_half", "double", "triple"]).default("double"),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: {
    design: string; journal: string;
    column: "single" | "one_half" | "double" | "triple";
    response_format: "markdown" | "json";
  }) => figurePlan(args.design, args.journal, args.column, args.response_format)),
);

server.registerTool(
  "lnm_caption_check",
  {
    title: "Check a figure caption for the elements the genre requires",
    description: `Search a draft caption for the elements a figure caption in this literature has to carry.

A caption is read out of order and lifted into talks, so it has to stand alone. The
elements checked are: what each panel shows by letter, the statistic the colour encodes,
the display threshold, the multiple comparison correction, the template, the test and its
sidedness, the sample size, what any shaded band represents, and expanded abbreviations.

Findings are graded blocking, fix, and consider. A missing threshold or correction is
blocking, because without them the panel cannot be interpreted at all.

This checks the caption text only. To check the figure file itself - resolution, printed
size against the column width, colour mode, greyscale legibility - run
\`lnmfig audit <file> --journal <key> --column <column>\`.`,
    inputSchema: {
      caption: z.string().min(10).max(20000).describe("The caption text to check."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guarded((args: { caption: string; response_format: "markdown" | "json" }) =>
    captionCheck(args.caption, args.response_format),
  ),
);

// ------------------------------------------------------------------ corpus ---

/** Async counterpart of `guarded`: a rejected promise becomes a readable tool result. */
function guardedAsync<T>(handler: (args: T) => Promise<ReturnType<typeof fail>>) {
  return async (args: T) => {
    try {
      return await handler(args);
    } catch (error) {
      return fail(error instanceof Error ? error.message : String(error));
    }
  };
}

server.registerTool(
  "lnm_list_corpus",
  {
    title: "List the papers in the local corpus index",
    description: `List the papers in the user's local corpus index, with the ids lnm_search_corpus
filters on, their DOIs, and how many passages each contributed.

The corpus is built by the user from papers they hold (\`npm run corpus:build -- <folder>\`)
and lives outside this package. If none is built, the result says how to build one.

Returns: a table of id, title, DOI, passage count.`,
    inputSchema: { response_format: formatArg },
    annotations: READ_ONLY,
  },
  guarded(({ response_format }: { response_format: "markdown" | "json" }) => listCorpusTool(response_format)),
);

server.registerTool(
  "lnm_search_corpus",
  {
    title: "Search the full text of the user's lesion network mapping papers",
    description: `Retrieve verbatim passages from the papers in the user's local corpus, each with its
title, DOI, section, and page.

Use this to ground a claim in what a published paper actually did: how a cohort was
assembled, which connectome and threshold were used, how a limitation was worded, what a
reviewer could hold a manuscript to. The guidance tools give the distilled convention;
this gives the evidence behind it, citable.

Modes: "hybrid" (default) fuses keyword (BM25) and embedding rankings; "lexical" is best
for exact jargon (GSP1000, R-map, VTA, PALM); "semantic" for paraphrased questions.
At most two passages come from any one paper, unless you filter to that single paper.
Filter with papers (ids from lnm_list_corpus) and sections (abstract, introduction,
methods, results, discussion, limitations, conclusions). Section labels are inferred from
PDF layout and can be wrong; page is the PDF page, 0 when the source had no page breaks.

The first semantic or hybrid call in a session loads a local model (a few seconds).
Don't use when: you need the genre's rules rather than an example — use lnm_get_guidance.`,
    inputSchema: {
      query: z.string().min(3).max(500).describe("What to find, in English: a question or the terms you expect in the passage."),
      k: z.number().int().min(1).max(20).default(6).describe("Number of passages to return."),
      papers: z.array(z.string()).optional().describe("Restrict to these paper ids (from lnm_list_corpus)."),
      sections: z
        .array(z.string())
        .optional()
        .describe("Restrict to these sections, e.g. [\"methods\"] or [\"discussion\", \"limitations\"]."),
      mode: z.enum(["hybrid", "lexical", "semantic"]).default("hybrid").describe("Ranking method."),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guardedAsync(searchCorpusTool),
);

// ------------------------------------------------------------ figure library ---

server.registerTool(
  "lnm_figlib_status",
  {
    title: "Describe the local figure library",
    description: `Report whether the user's figure library is built, and how many exemplar figures it
holds per domain (ephys, neuroimaging), with images, annotations and the most common figure types.
If none is built, the result says how to build one.`,
    inputSchema: { response_format: formatArg },
    annotations: READ_ONLY,
  },
  guarded(({ response_format }: { response_format: "markdown" | "json" }) => figlibStatusTool(response_format)),
);

server.registerTool(
  "lnm_find_figures",
  {
    title: "Find exemplar figures from high-impact papers",
    description: `Find published figures that convey a message like the one the user wants to show, from
high-impact journals (Nature, Neuron, Nature Neuroscience, Brain, eLife, PNAS, J Neurosci, ...).
Use it when designing a figure: describe what the figure must show, not only the plot type.

Each result gives the figure's message, why its design works (a curator's annotation when
present), figure types, colormap, panel layout, a caption excerpt, journal, year, citation
count, the DOI, the licence, and a local image path (CC-BY images may be reused with
attribution; other open-access images are view only; paywalled exemplars are description
and DOI only).

Domains: "ephys" (EEG/MEG topographies, ERPs, time-frequency, source maps, connectivity;
sEEG/ECoG electrode renders, high-gamma maps, seizure onset/spread, CCEPs, HFOs; rasters,
PSTHs, waveforms, tuning curves, population trajectories, decoding, Neuropixels maps; LFP
spectra, phase-amplitude coupling; DBS beta bursts, evoked potentials, closed loop) and
"neuroimaging" (lesion overlap and lesion network maps, specificity, convergence, VLSM,
disconnectome, atrophy networks; DBS electrode localisation, VTAs, sweet spots, fiber
filtering, R-maps; seed connectivity, tractography, matrices, connectograms; glass brains,
surface renders, slice montages, flatmaps, 3D scenes; prediction scatters, cross-validation,
forest plots, permutation nulls; flow diagrams and schematics). Omit domain to search both.
mode "visual" searches the images themselves with CLIP, by how a figure looks.

The first hybrid or semantic call in a session loads a local model (a few seconds).`,
    inputSchema: {
      message: z
        .string()
        .min(3)
        .max(500)
        .describe("What the figure must show, in English, e.g. 'high-gamma activity spreads from the seizure onset zone to distant contacts'."),
      domain: z.enum(["ephys", "neuroimaging"]).optional().describe("Restrict to one library."),
      figure_types: z
        .array(z.string())
        .optional()
        .describe("Restrict to figure type ids, e.g. [\"raster\", \"psth\"], [\"topoplot\"], [\"electrode_render\"]. lnm_figlib_status lists the ids in use."),
      min_citations: z.number().int().min(0).optional().describe("Only papers with at least this many citations (OpenAlex)."),
      min_year: z
        .number()
        .int()
        .min(1950)
        .max(2100)
        .optional()
        .describe("Only papers published in this year or later, e.g. 2021 for current rendering (glass brains, E-fields, streamlines)."),
      with_image_only: z.boolean().optional().describe("Only figures with a stored image."),
      software: z
        .array(z.string())
        .optional()
        .describe("Only figures made with this software, e.g. [\"lead-dbs\"] (named in the caption, or in the paper for DBS-imaging figures)."),
      author: z
        .string()
        .max(100)
        .optional()
        .describe("Only papers with this author, e.g. \"Andreas Horn\" or \"Horn\"."),
      k: z.number().int().min(1).max(20).default(6).describe("Number of figures to return."),
      mode: z
        .enum(["hybrid", "lexical", "semantic", "visual", "multimodal"])
        .default("hybrid")
        .describe(
          "hybrid = caption words + meaning (default). visual = CLIP over the images, for a look ('surface render, hot colormap, lateral and medial views'). multimodal = both.",
        ),
      response_format: formatArg,
    },
    annotations: READ_ONLY,
  },
  guardedAsync(findFiguresTool),
);

// --------------------------------------------------------------- resources ---

server.registerResource(
  "guidance",
  new ResourceTemplate("lnm://guidance/{id}", {
    list: async () => ({
      resources: loadKnowledge().documents.map((doc) => ({
        uri: `lnm://guidance/${doc.id}`,
        name: doc.id,
        title: doc.title,
        description: doc.summary,
        mimeType: "text/markdown",
      })),
    }),
  }),
  {
    title: "LNM writing guidance",
    description: "Long-form guidance on designs, methods, statistics, figures, and argument for this literature.",
    mimeType: "text/markdown",
  },
  async (uri, variables) => {
    const id = Array.isArray(variables.id) ? variables.id[0] : variables.id;
    const { doc, body } = readDocument(String(id));
    return {
      contents: [{ uri: uri.href, mimeType: "text/markdown", text: `# ${doc.title}\n\n${body}` }],
    };
  },
);

// ----------------------------------------------------------------- prompts ---

server.registerPrompt(
  "write_lnm_paper",
  {
    title: "Write a lesion network mapping paper",
    description: "Plan and draft a paper in this genre, from design classification through a self-audit.",
    argsSchema: {
      topic: z.string().describe("The symptom, syndrome, or therapeutic effect being localized."),
      study: z.string().describe("Description of the data: cohorts, n, provenance, outcome measure, validation."),
    },
  },
  ({ topic, study }) => ({
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text: `Write a lesion network mapping style paper on ${topic}.

Study as described by the author:
${study}

Work in this order and do not skip ahead:
1. Call lnm_classify_design with the study description. State the design you settled on and why.
2. Call lnm_outline_paper with that design. Report the gaps it finds before drafting anything — if an analysis the design requires is missing, say so now rather than writing around it.
3. Call lnm_get_guidance for the documents relevant to the design, and lnm_methods_checklist for the Methods obligations.
4. Draft section by section in continuous prose. No bullet points in the manuscript body. Report every number with its test, its n, and its correction.
5. Call lnm_limitations with the study's actual features and write the limitation paragraph from what it returns.
6. Call lnm_audit_manuscript on the finished draft and fix every blocking finding.

Never invent a number, a coordinate, a p-value, or a citation. Where a value is not
in the study description, leave an explicit placeholder such as [MNI x, y, z] and
collect every placeholder in a list at the end.`,
        },
      },
    ],
  }),
);

server.registerPrompt(
  "review_lnm_manuscript",
  {
    title: "Review a lesion network mapping manuscript",
    description: "Referee a manuscript in this genre against the reporting standards and the design's known weak points.",
    argsSchema: {
      manuscript: z.string().describe("The manuscript text to review."),
    },
  },
  ({ manuscript }) => ({
    messages: [
      {
        role: "user" as const,
        content: {
          type: "text" as const,
          text: `Referee this manuscript as a reviewer who works in lesion network mapping.

1. Call lnm_classify_design on the manuscript to establish its design.
2. Call lnm_audit_manuscript with that design and treat the findings as your starting list, not your finished one.
3. Call lnm_methods_checklist and lnm_limitations for the design, and check the manuscript against both.
4. Then read for what a regex cannot see: whether the specificity analysis actually
   supports the specificity claim, whether prediction is cross-validated or circular,
   whether the connectome suits the population, and whether the Discussion claims
   more causality than the design licenses.

Write the review as: a summary of what the paper claims, then major points numbered
by severity, then minor points, then a recommendation. Quote the manuscript when you
raise a point so the authors can find it.

Manuscript:
${manuscript}`,
        },
      },
    ],
  }),
);

// -------------------------------------------------------------------- main ---

async function main(): Promise<void> {
  loadKnowledge(); // Fail loudly at startup rather than on the first tool call.
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stdout carries the protocol, so all logging goes to stderr.
  console.error(`${SERVER_NAME} ${SERVER_VERSION} ready on stdio`);
}

main().catch((error) => {
  console.error("lnm-writer failed to start:", error instanceof Error ? error.message : error);
  process.exit(1);
});
