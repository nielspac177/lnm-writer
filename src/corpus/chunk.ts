/**
 * Turns the plain text of one paper into retrievable passages.
 *
 * Input is pdftotext output, which keeps two things worth preserving: form
 * feeds (\f) at page breaks, and section headings on lines of their own. Each
 * passage carries the page and section it came from, so an agent can cite
 * "Methods, p. 4" rather than "somewhere in the paper".
 */

export interface Passage {
  section: string;
  page: number;
  text: string;
}

const HEADING_WORDS = [
      "star\\W{0,3}methods",
      "method details",
      "experimental procedures",
      "abstract",
      "summary",
      "introduction",
      "background",
      "methods?",
      "materials and methods",
      "patients and methods",
      "subjects and methods",
      "results",
      "discussion",
      "conclusions?",
      "limitations",
      "references",
      "bibliography",
      "acknowledg(?:e)?ments?",
      "supplementary (?:material|information)",
      "data availability",
      "funding",
      "competing interests",
      "author contributions",
]
  .join("|")
  // pdftotext sometimes drops inter-word spaces ("2.Materialsandmethods").
  .replace(/ /g, "\\s*");

/** A heading alone on its line, any case, optionally numbered ("4.", "2 "). */
const HEADING_ALONE = new RegExp(`^\\s*(?:\\d{1,2}\\.?\\s*)?(${HEADING_WORDS})\\s*:?\\s*$`, "i");
/**
 * A heading followed by text on the same line, which is how pdftotext renders a
 * two-column page ("DISCUSSION emerged in the VLSM ...", "1.Introduction (ZI) ...").
 * Only trusted when numbered or in capitals, so a sentence opening "Results were"
 * is not mistaken for a heading.
 */
const HEADING_NUMBERED = new RegExp(`^\\s*\\d{1,2}\\.\\s*(${HEADING_WORDS})\\b(.*)$`, "i");
const HEADING_LEADING = new RegExp(`^\\s*(${HEADING_WORDS})\\b(.*)$`, "i");
const HEADING_TITLED = /^\s*((?:Materials|Patients|Subjects) and Methods)\b(.*)$/;

/** Match a heading; returns its name and any other-column text after it. */
function matchHeading(line: string): { name: string; rest: string } | undefined {
  const alone = line.match(HEADING_ALONE);
  if (alone?.[1]) return { name: alone[1], rest: "" };
  const numbered = line.match(HEADING_NUMBERED) ?? line.match(HEADING_TITLED);
  if (numbered?.[1]) return { name: numbered[1], rest: (numbered[2] ?? "").trim() };
  const leading = line.match(HEADING_LEADING);
  if (leading?.[1] && leading[1] === leading[1].toUpperCase()) return { name: leading[1], rest: (leading[2] ?? "").trim() };
  return undefined;
}

/**
 * Sections dropped. References are skipped, not terminal: Cell Press journals
 * print STAR Methods after the reference list.
 */
const SKIP_SECTIONS = new Set([
  "references",
  "bibliography",
  "acknowledgment",
  "acknowledgments",
  "acknowledgement",
  "acknowledgements",
  "funding",
  "competing interests",
  "author contributions",
]);

/** Running headers and licence lines repeated on every page of a preprint. */
const BOILERPLATE = [
  /preprint doi:/i,
  /copyright holder for this preprint/i,
  /not certified by peer review/i,
  /all rights reserved\. no reuse allowed/i,
  /license to display the preprint/i,
  /^\s*\d{1,3}\s*$/, // bare page numbers
];

const TARGET_CHARS = 1100;
const OVERLAP_CHARS = 200;
const MIN_CHARS = 120;

function canonicalSection(raw: string): string {
  const s = raw
    .toLowerCase()
    .replace(/^\d+\.?\s*/, "")
    .replace(/:$/, "")
    .replace(/(materials|patients|subjects)\s*and\s*methods/, "$1 and methods")
    .replace(/\s+/g, " ")
    .trim();
  if (s.startsWith("method") || s.endsWith("methods") || s === "experimental procedures") return "methods";
  if (s === "bibliography") return "references";
  if (s.startsWith("conclusion")) return "conclusions";
  if (s === "summary") return "abstract";
  if (s.startsWith("supplementary")) return "supplementary";
  return s;
}

/**
 * Split one paper into passages of ~TARGET_CHARS, never crossing a section
 * boundary, with OVERLAP_CHARS carried forward so a sentence cut at the edge
 * still appears whole in one of the two neighbours.
 */
export function chunkPaper(text: string): Passage[] {
  const pages = text.split("\f");
  const passages: Passage[] = [];
  let section = "front matter";
  let buffer = "";
  let bufferPage = 1;

  const flush = () => {
    const clean = buffer.replace(/\s+/g, " ").trim();
    if (clean.length >= MIN_CHARS && !SKIP_SECTIONS.has(section)) {
      passages.push({ section, page: bufferPage, text: clean });
    }
    buffer = "";
  };

  for (let p = 0; p < pages.length; p += 1) {
    const lines = (pages[p] ?? "").split("\n");
    for (let line of lines) {
      if (BOILERPLATE.some((re) => re.test(line))) continue;
      const heading = matchHeading(line);
      if (heading) {
        flush();
        section = canonicalSection(heading.name);
        bufferPage = p + 1;
        if (!heading.rest) continue;
        line = heading.rest; // other-column text that shared the heading's line
      }
      if (SKIP_SECTIONS.has(section)) continue;
      if (!buffer.trim()) bufferPage = p + 1;
      // pdftotext hyphenates at line ends: "connec-\ntivity" -> "connectivity".
      buffer = buffer.endsWith("-") ? buffer.slice(0, -1) + line.trim() : `${buffer} ${line.trim()}`;
      if (buffer.length >= TARGET_CHARS) {
        const cut = sentenceCut(buffer, TARGET_CHARS);
        const tail = buffer.slice(Math.max(0, cut - OVERLAP_CHARS));
        buffer = buffer.slice(0, cut);
        flush();
        buffer = tail;
        bufferPage = p + 1;
      }
    }
  }
  flush();
  return passages;
}

/** Last sentence end at or before `limit`, so passages end on a full stop. */
function sentenceCut(text: string, limit: number): number {
  const window = text.slice(0, limit + 150);
  const matches = [...window.matchAll(/[.!?]\s+(?=[A-Z(])/g)];
  const last = matches.filter((m) => (m.index ?? 0) > limit * 0.6).pop();
  return last?.index !== undefined ? last.index + 1 : limit;
}

/** First DOI in the first pages of the text, or undefined. */
export function findDoi(text: string): string | undefined {
  const head = text.slice(0, 8000);
  const match = head.match(/\b(10\.\d{4,9}\/[^\s;,"'<>]+[^\s;,."'<>)\]])/);
  return match?.[1];
}
