/**
 * Second detection axis: vulgarity and mockery, driven by the maintainer's lexicon.
 *
 * The abuse layer in `policy.ts` scores targeted insults, threats, hate and spam.
 * It deliberately does not score the words collected here: mockery laughter, an
 * expletive of exclamation, vulgar body terms, two coined words and one loanword
 * that is a slur only when it is aimed at somebody.
 *
 * The lexicon lives in `vulgarity-lexicon.json` so the maintainer can edit terms
 * without touching code. This module only interprets it:
 *
 * - `literal` entries match their variants as whole words, with an optional
 *   Arabic definite article and after removing separators people type inside a
 *   word, so `خـ،ول` matches `خول`.
 * - `repeat` entries match a character repeated at least `min` times, read from
 *   the raw text, because `normalizeForRules` collapses runs of 3+ letters.
 * - `standalone` entries fire on the word alone; `needs-target` entries fire only
 *   when a second-person or vocative cue is present, because the word has an
 *   innocent reading.
 * - `exemptIn` frames (clinical, religious) suppress a word that is ordinary
 *   vocabulary there.
 *
 * A comment is flagged because a lexicon entry is present in the right context,
 * not because several words add up.
 */
import { normalizeForRules } from "./policy";
import lexiconData from "./vulgarity-lexicon.json";

export const AXIS_LABELS = ["vulgar", "mockery"] as const;
export type AxisLabel = (typeof AXIS_LABELS)[number];
export type AxisAction = "ALLOW" | "HIDE" | "REVIEW";
export type AxisSpecificity = "high" | "contextual";

export interface LexiconEntry {
  id: string;
  axis: AxisLabel;
  kind: "literal" | "repeat";
  variants?: string[];
  char?: string;
  min?: number;
  context: "standalone" | "needs-target";
  exemptIn?: string[];
  reason: string;
}

export interface Lexicon {
  version: string;
  maintainerNote: string;
  contextCues: Record<string, string[]>;
  entries: LexiconEntry[];
}

export const LEXICON = lexiconData as Lexicon;

export interface AxisRuleMatch {
  label: AxisLabel;
  ruleId: string;
  reason: string;
  specificity: AxisSpecificity;
}

export interface AxisLabelScore {
  label: AxisLabel;
  score: number;
}

export interface AxisClassification {
  provider: "local-axis";
  labels: AxisLabelScore[];
  matches: AxisRuleMatch[];
}

export interface AxisLabelThresholds {
  review: number;
  hide: number;
}

export interface AxisSettings {
  enabled: boolean;
  /** HIDE is opt-in until the axis has been measured on real threads. */
  hideEnabled: boolean;
  enabledLabels: AxisLabel[];
  thresholds: Record<AxisLabel, AxisLabelThresholds>;
}

export interface AxisDecision {
  action: AxisAction;
  reason: string;
  labels: AxisLabel[];
  ruleIds: string[];
}

/** Routing values, not calibrated probabilities, matching the abuse layer's contract. */
export const AXIS_SCORES: Readonly<Record<AxisSpecificity, number>> = { high: 0.92, contextual: 0.7 };

export const DEFAULT_AXIS_SETTINGS: AxisSettings = {
  enabled: true,
  hideEnabled: false,
  enabledLabels: ["vulgar", "mockery"],
  thresholds: {
    vulgar: { review: 0.65, hide: 0.9 },
    mockery: { review: 0.65, hide: 0.9 }
  }
};

const WORD_START = "(?<!\\p{L})";
const WORD_END = "(?!\\p{L})";
const DEF_ARTICLE = "(?:ال)?";
const INTRA_WORD_SEPARATORS = /(?<=\p{Script=Arabic})[._\-،*•·|/\\~+](?=\p{Script=Arabic})/gu;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Normalization for this axis: the abuse layer's normalization plus removal of
 * separators people type inside a word. Kept local so `policy.ts` is untouched.
 */
export function normalizeForAxis(text: string): string {
  return normalizeForRules(text).replace(INTRA_WORD_SEPARATORS, "");
}

function entryPattern(entry: LexiconEntry): RegExp | null {
  if (entry.kind === "repeat") {
    if (!entry.char || !Number.isInteger(entry.min) || (entry.min as number) < 2) return null;
    return new RegExp(`${WORD_START}${escapeRegExp(entry.char)}{${entry.min},}${WORD_END}`, "u");
  }
  const variants = (entry.variants ?? []).filter((variant) => variant.trim() !== "");
  if (variants.length === 0) return null;
  const body = variants.map((variant) => `${DEF_ARTICLE}${escapeRegExp(variant)}`).join("|");
  return new RegExp(`${WORD_START}(?:${body})${WORD_END}`, "u");
}

function hasCue(text: string, cues: readonly string[] | undefined): boolean {
  if (!cues || cues.length === 0) return false;
  // Cue words take the usual Arabic proclitics (و، ف، ب، ل، ك) and the definite
  // article, including the contracted form in "للشركة".
  const proclitic = "(?:[وفبلك]{1,2})?";
  const body = cues
    .map((cue) => `${WORD_START}${proclitic}${DEF_ARTICLE}${escapeRegExp(cue)}${WORD_END}`)
    .join("|");
  return new RegExp(`(?:${body})`, "u").test(text);
}

export function classifyAxis(
  text: string,
  entries: readonly LexiconEntry[] = LEXICON.entries
): AxisClassification {
  const empty: AxisClassification = { provider: "local-axis", labels: [], matches: [] };
  if (typeof text !== "string" || text.trim() === "") return empty;

  const normalized = normalizeForAxis(text);
  const cues = LEXICON.contextCues ?? {};
  const matches: AxisRuleMatch[] = [];

  for (const entry of entries) {
    if (!AXIS_LABELS.includes(entry.axis)) continue;
    const pattern = entryPattern(entry);
    if (!pattern) continue;
    const haystack = entry.kind === "repeat" ? text : normalized;
    if (!pattern.test(haystack)) continue;
    if (entry.context === "needs-target" && !hasCue(normalized, cues.target)) continue;
    if (entry.exemptIn?.some((frame) => hasCue(normalized, cues[frame]))) continue;
    matches.push({
      label: entry.axis,
      ruleId: entry.id,
      reason: entry.reason,
      specificity: entry.context === "standalone" ? "high" : "contextual"
    });
  }

  const labels: AxisLabelScore[] = [];
  for (const label of AXIS_LABELS) {
    const labelMatches = matches.filter((match) => match.label === label);
    if (labelMatches.length === 0) continue;
    const hasHigh = labelMatches.some((match) => match.specificity === "high");
    labels.push({ label, score: hasHigh ? AXIS_SCORES.high : AXIS_SCORES.contextual });
  }
  return { provider: "local-axis", labels, matches };
}

export function decideAxisPolicy(result: AxisClassification, settings: AxisSettings): AxisDecision {
  if (!result || result.provider !== "local-axis" || !Array.isArray(result.matches)) {
    return { action: "ALLOW", reason: "non-local-axis-classification", labels: [], ruleIds: [] };
  }
  if (!settings.enabled) return { action: "ALLOW", reason: "axis-disabled", labels: [], ruleIds: [] };
  const valid = result.labels.filter((entry) =>
    AXIS_LABELS.includes(entry.label) &&
    settings.enabledLabels.includes(entry.label) &&
    Number.isFinite(entry.score) &&
    settings.thresholds?.[entry.label] !== undefined
  );
  if (valid.length === 0) return { action: "ALLOW", reason: "no-axis-match", labels: [], ruleIds: [] };

  const hides = settings.hideEnabled === true &&
    valid.some((entry) => entry.score >= settings.thresholds[entry.label].hide);
  if (hides) {
    const labels = valid
      .filter((entry) => entry.score >= settings.thresholds[entry.label].hide)
      .map((entry) => entry.label);
    return {
      action: "HIDE",
      reason: "axis-lexicon-match",
      labels: [...new Set(labels)],
      ruleIds: result.matches
        .filter((match) => labels.includes(match.label) && match.specificity === "high")
        .map((match) => match.ruleId)
    };
  }

  const reviews = valid.some((entry) => entry.score >= settings.thresholds[entry.label].review);
  if (!reviews) return { action: "ALLOW", reason: "axis-below-threshold", labels: [], ruleIds: [] };
  return {
    action: "REVIEW",
    reason: "axis-review-only",
    labels: [...new Set(valid.map((entry) => entry.label))],
    ruleIds: result.matches.map((match) => match.ruleId)
  };
}
