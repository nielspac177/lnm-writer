/** Types describing the knowledge base bundled with this server. */

export type DesignId =
  | "lnm"
  | "vlsm"
  | "disconnection"
  | "dbs-sweetspot"
  | "dbs-network"
  | "convergent"
  | "coordinate-network";

export interface GuidanceDocument {
  id: string;
  title: string;
  summary: string;
  file: string;
  designs: DesignId[] | ["all"];
  topics: string[];
}

export interface MandatoryAnalysis {
  id: string;
  label: string;
  why: string;
  /** Lower-cased phrases that indicate the author has already done this. */
  keywords: string[];
}

export interface SkeletonEntry {
  section: string;
  subsections: string[];
  words: string;
  purpose: string;
}

export interface DesignDefinition {
  id: DesignId;
  name: string;
  aliases: string[];
  oneLine: string;
  /** Lower-cased phrases in a study description that point to this design. */
  signals: string[];
  /** Phrases that argue against this design, used to break ties. */
  counterSignals: string[];
  /** Analyses a reviewer expects before believing the central claim. */
  mandatoryAnalyses: MandatoryAnalysis[];
  skeleton: SkeletonEntry[];
  checklist: string[];
  limitations: string[];
}

export interface ChecklistItem {
  id: string;
  section: string;
  item: string;
  why: string;
  designs: DesignId[] | ["all"];
  severity: "required" | "expected" | "optional";
}

export interface LimitationItem {
  id: string;
  limitation: string;
  concedeAndCounter: string;
  designs: DesignId[] | ["all"];
  /** Study features that make this limitation applicable. */
  triggers: string[];
  /** Study features that retire this limitation. */
  retiredBy: string[];
}

export interface PhraseGroup {
  section: string;
  purpose: string;
  frames: string[];
}

export interface AuditRule {
  id: string;
  severity: "error" | "warning" | "info";
  section: string;
  designs: DesignId[] | ["all"];
  /** Human-readable description of what the rule looks for. */
  looksFor: string;
  /** The rule is only evaluated when one of these matches. Empty means always. */
  onlyIfAny?: string[];
  /** Case-insensitive regular expressions; the rule fires when NONE match. */
  expectAny: string[];
  /** Case-insensitive regular expressions; the rule fires when ANY match. */
  forbidAny?: string[];
  message: string;
  fix: string;
}

export interface KnowledgeBase {
  version: string;
  documents: GuidanceDocument[];
  designs: DesignDefinition[];
  checklist: ChecklistItem[];
  limitations: LimitationItem[];
  phrasebook: PhraseGroup[];
  auditRules: AuditRule[];
}
