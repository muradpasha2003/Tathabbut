/**
 * Second detection axis: vulgarity and mockery.
 *
 * The abuse layer in `policy.ts` scores targeted insults, threats, hate and spam.
 * It deliberately does not score crude sexual joking, innuendo, mocking laughter
 * or sarcasm, because none of those is a targeted insult and widening the abuse
 * rules to cover them would spend that layer's precision budget on a different
 * phenomenon (see eval/SECOND_AXIS_ANALYSIS.md).
 *
 * This module is a separate signal with its own labels, its own per-label review
 * and hide thresholds and its own enable switches. It never imports or edits the
 * abuse patterns, and `policy.ts` does not import it.
 *
 * Design rules learned from the first review of this axis:
 *
 * 1. Every lexical anchor is whole-word. A bare substring matched the pleasure
 *    root inside "enjoyable" and the sex root inside "nationality".
 * 2. A sexual term alone never hides. Hiding needs an explicit practice term, or
 *    a sexual term plus a practice frame plus a joking marker.
 * 3. A bedroom or blanket mention alone never fires. It needs a joking marker,
 *    and it stays contextual.
 * 4. Common words are not sarcasm cues. Sincere praise uses the same formulas, so
 *    a formula needs both a comic marker and a negative contrast word.
 * 5. Patterns are written in the spelling `normalizeForRules` produces (alef
 *    variants folded, alef-maqsura folded to yeh, tanwin and diacritics
 *    stripped), otherwise a pattern is dead code.
 * 6. Laughter is read from the raw text, because normalization collapses runs of
 *    3+ identical letters and "هههههههه" arrives as a single letter.
 * 7. HIDE is opt-in (`hideEnabled`), so a fresh axis can only surface items for
 *    review until it has been run on real threads.
 */
import { normalizeForRules } from "./policy";

export const AXIS_LABELS = ["vulgar", "mockery"] as const;
export type AxisLabel = (typeof AXIS_LABELS)[number];
export type AxisAction = "ALLOW" | "HIDE" | "REVIEW";
export type AxisSpecificity = "high" | "contextual";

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
  /** Score that surfaces an item for review. */
  review: number;
  /** Score that hides an item, only when `hideEnabled` is true. */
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

// --- cues ------------------------------------------------------------------

const LAUGH = /(?:ه{4,}|😂|🤣|😆)/u;
const WINK = /(?:😉|😏)/u;
const SECOND_PERSON = /(?<!\p{L})(?:انت|انتي|انتوا|انتم)(?!\p{L})/u;
const VOCATIVE = /(?:^|[\s،,.!?؟])يا\s+\p{L}+/u;
const FRIENDLY =
  /(?:بهزر|بمزح|يا\s+صاحبي|يا\s+حبيبي|ربنا\s+يسعدك|ربنا\s+يقويك|بحبك|متزعلش|فكرتني\s+بموقف|اتخضيت|بضحكني|تسلم)/u;
const CLINICAL =
  /(?:دكتور|طبيب|طبي|الطب|علاج|مرض|استشارة|صحة|بحث|دراسة|هرمون|دورة\s+الشهرية|تربية\s+جنسية|عملية|محاضرة)/u;
const RELIGIOUS =
  /(?:الشيخ|فتوي|الدين|الشريعة|القران|حديث\s+نبوي|احكام|الزوجين|الزوج|الزوجة|الخطبة|الزواج|الجواز|الصلاة)/u;

/** Whole-word anchor with an optional Arabic definite article, no substring hits. */
function word(alternatives: string): RegExp {
  return new RegExp(`(?<!\\p{L})(?:ال)?(?:${alternatives})(?!\\p{L})`, "u");
}

const SEX_NOUN = word("جنس|شهوة|متعة|سكس");
const EXPLICIT_SEX = word("سكس");
const PRACTICE_FRAME = word("ممارسة|علاقة\\s+حميمة|في\\s+السرير|تحت\\s+البطانية|اوضة\\s+النوم|افلام\\s+سكس|بين\\s+(?:اتنين|اثنين)\\s+لوحدهم");
const BEDROOM = word("اوضة\\s+النوم|تحت\\s+البطانية");
const SARCASM_FORMULA = word("ما\\s+شاء\\s+الله\\s+عليك|الله\\s+ينور\\s+عليك|برافو\\s+عليك|شكرا\\s+على\\s+التوضيح|طبعا\\s+طبعا");
const SARCASM_CONTRAST = word("عمره\\s+ما|كنا\\s+في\\s+غيبوبة|والدنيا\\s+كلها\\s+غلط|مش\\s+عارف\\s+ازاي|بصراحة\\s+كده");
const WORK_FROM_HOME = word("بتشتغل\\s+من\\s+البيت|شغال\\s+من\\s+البيت|بيشتغل\\s+من\\s+البيت");
const WORK_DISMISSAL = word("شغل\\s+ولا\\s+نوم|يعني\\s+انت\\s+بتشتغل|بجدية\\s+كده|خليك\\s+في\\s+حالك");
const DERISION_CUE = word("مصدق\\s+نفسك|حسبي\\s+الله|جبت\\s+الكلام\\s+ده\\s+منين|خليك\\s+في\\s+حالك");

function isSeriousFrame(text: string): boolean {
  return CLINICAL.test(text) || RELIGIOUS.test(text);
}

function hasTarget(text: string): boolean {
  return SECOND_PERSON.test(text) || VOCATIVE.test(text);
}

// --- rules -----------------------------------------------------------------

export interface AxisRule {
  label: AxisLabel;
  ruleId: string;
  reason: string;
  specificity: AxisSpecificity;
  test: (normalized: string, raw: string) => boolean;
}

export const AXIS_RULES: readonly AxisRule[] = [
  {
    label: "vulgar",
    ruleId: "vulgar.explicit-sexual-term",
    reason: "Explicit sexual term, outside clinical or religious discussion.",
    specificity: "high",
    test: (t) => EXPLICIT_SEX.test(t) && !isSeriousFrame(t)
  },
  {
    label: "vulgar",
    ruleId: "vulgar.sexual-term-in-practice-frame",
    reason: "Sexual term with a practice or bedroom frame and a joking marker.",
    specificity: "high",
    test: (t, raw) =>
      SEX_NOUN.test(t) && PRACTICE_FRAME.test(t) && (LAUGH.test(raw) || WINK.test(raw)) &&
      !isSeriousFrame(t) && !FRIENDLY.test(t)
  },
  {
    label: "vulgar",
    ruleId: "vulgar.sexual-topic-with-joke",
    reason: "Sexual topic raised in a joking frame. Contextual: a bare topic word is not vulgarity.",
    specificity: "contextual",
    test: (t, raw) =>
      SEX_NOUN.test(t) && (LAUGH.test(raw) || WINK.test(raw)) && !isSeriousFrame(t) && !FRIENDLY.test(t)
  },
  {
    label: "vulgar",
    ruleId: "vulgar.bedroom-joke",
    reason: "Bedroom or blanket framing used as a joke. Contextual: both are ordinary words.",
    specificity: "contextual",
    test: (t, raw) =>
      BEDROOM.test(t) && (LAUGH.test(raw) || WINK.test(raw)) && !isSeriousFrame(t) && !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.sarcastic-praise-with-contrast",
    reason: "Praise formula with a comic marker and a negative contrast word.",
    specificity: "high",
    test: (t, raw) =>
      SARCASM_FORMULA.test(t) && (LAUGH.test(raw) || WINK.test(raw)) && SARCASM_CONTRAST.test(t) &&
      !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.work-from-home-dismissal",
    reason: "Work-from-home mention with a dismissive phrase.",
    specificity: "high",
    test: (t) => WORK_FROM_HOME.test(t) && WORK_DISMISSAL.test(t) && !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.laugh-at-target",
    reason: "Laughter with a derision cue aimed at a person. Contextual: laughter is common.",
    specificity: "contextual",
    test: (t, raw) =>
      LAUGH.test(raw) && hasTarget(t) && DERISION_CUE.test(t) && !FRIENDLY.test(t) && !isSeriousFrame(t)
  }
];

export function classifyAxis(text: string, rules: readonly AxisRule[] = AXIS_RULES): AxisClassification {
  const empty: AxisClassification = { provider: "local-axis", labels: [], matches: [] };
  if (typeof text !== "string" || text.trim() === "") return empty;
  const normalized = normalizeForRules(text);
  const matches: AxisRuleMatch[] = [];
  for (const rule of rules) {
    if (!rule.test(normalized, text)) continue;
    matches.push({
      label: rule.label,
      ruleId: rule.ruleId,
      reason: rule.reason,
      specificity: rule.specificity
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
    const ruleIds = result.matches
      .filter((match) => labels.includes(match.label) && match.specificity === "high")
      .map((match) => match.ruleId);
    return { action: "HIDE", reason: "axis-rule-match", labels: [...new Set(labels)], ruleIds };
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
