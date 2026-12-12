/**
 * Second detection axis: vulgarity and mockery.
 *
 * The abuse layer in `policy.ts` scores targeted insults, threats, hate and spam.
 * It deliberately does not score crude sexual joking, innuendo, mocking laughter
 * or sarcasm, because none of those is a targeted insult and widening the abuse
 * rules to cover them would spend that layer's precision budget on a different
 * phenomenon (see eval/SECOND_AXIS_ANALYSIS.md).
 *
 * This module is a separate signal with its own labels, its own per-label
 * thresholds and its own enable switch. It never imports or edits the abuse
 * patterns, and `policy.ts` does not import it: the two axes are composed by the
 * caller, so a comment can be vulgar, mocking, both or neither.
 *
 * Every rule is a co-occurrence with an explicit guard rather than a keyword
 * list. A sexual term alone proves nothing: clinical, religious and educational
 * discussion uses the same vocabulary, so those frames suppress the match. A
 * laugh alone proves nothing either: laughter needs a second-person or vocative
 * target, and friendly markers suppress it.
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

export interface AxisSettings {
  enabled: boolean;
  enabledLabels: AxisLabel[];
  /** Per-label hiding threshold. Independent of the abuse threshold. */
  thresholds: Record<AxisLabel, number>;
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
  enabledLabels: ["vulgar", "mockery"],
  thresholds: { vulgar: 0.9, mockery: 0.9 }
};

// --- shared cues -----------------------------------------------------------

const LAUGH = /(?:ه{4,}|😂|🤣|😆)/u;
const WINK = /(?:😉|😏)/u;
const SECOND_PERSON = /(?<!\p{L})(?:انت|انتي|انتوا|انتم)(?!\p{L})/u;
const VOCATIVE = /(?:^|[\s،,.!?؟])يا\s+\p{L}+/u;
const FRIENDLY =
  /(?:بهزر|بمزح|يا\s+صاحبي|يا\s+حبيبي|ربنا\s+يسعدك|ربنا\s+يقويك|بحبك|متزعلش|فكرتني\s+بموقف|اتخضيت|بضحكني|بحبك)/u;
const CLINICAL =
  /(?:دكتور|طبيب|الطب|علاج|مرض|استشارة|صحة|بحث|دراسة|هرمون|دورة\s+الشهرية|تربية\s+جنسية|عملية)/u;
const RELIGIOUS =
  /(?:الشيخ|فتوى|الدين|الشريعة|القرآن|حديث\s+نبوي|أحكام|الزوجين|الزوج|الزوجة|الخطبة|الزواج|الجواز)/u;
function isSeriousFrame(text: string): boolean {
  return CLINICAL.test(text) || RELIGIOUS.test(text);
}

function hasTarget(text: string): boolean {
  return SECOND_PERSON.test(text) || VOCATIVE.test(text);
}

// --- rules -----------------------------------------------------------------

const SEXUAL_TERM = /(?:جنس|سكس|شهوة|متعة)/u;
const BEDROOM_FRAME = /(?:أوضة\s+النوم|اوضة\s+النوم|تحت\s+البطانية|بين\s+(?:اتنين|اثنين)\s+لوحدهم)/u;
const SARCASM_FORMULA =
  /(?:ما\s+شاء\s+الله\s+عليك|الله\s+ينور\s+عليك|برافو\s+عليك|شكراً\s+على\s+التوضيح|طبعاً\s+طبعاً)/u;
const SARCASM_CUE = /(?:بجد)/u;
const WORK_FROM_HOME = /(?<!\p{L})(?:بتشتغل|شغال|بيشتغل)\s+من\s+البيت/u;
const WORK_MOCK_CUE = /(?:يعني\s+انت|بجد|يا\s+عم|شغل\s+ولا|بجدية)/u;

interface AxisRule {
  label: AxisLabel;
  ruleId: string;
  reason: string;
  specificity: AxisSpecificity;
  test: (normalized: string, raw: string) => boolean;
}

const RULES: readonly AxisRule[] = [
  {
    label: "vulgar",
    ruleId: "vulgar.sexual-term-in-joke",
    reason: "Sexual vocabulary inside a joking or winking frame, outside clinical or religious discussion.",
    specificity: "high",
    test: (t, raw) => SEXUAL_TERM.test(t) && (LAUGH.test(raw) || WINK.test(raw)) && !isSeriousFrame(t)
  },
  {
    label: "vulgar",
    ruleId: "vulgar.bedroom-frame",
    reason: "Bedroom or sexual-practice framing with no clinical or religious context.",
    specificity: "high",
    test: (t) => BEDROOM_FRAME.test(t) && !isSeriousFrame(t) && !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.sarcastic-praise",
    reason: "Praise formula used with a comic or emphatic marker, the standard Egyptian sarcasm shape.",
    specificity: "high",
    test: (t, raw) => SARCASM_FORMULA.test(t) && (LAUGH.test(raw) || SARCASM_CUE.test(t)) && !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.work-from-home-jab",
    reason: "Mockery of someone's working from home, with a laugh or dismissive cue.",
    specificity: "high",
    test: (t, raw) => WORK_FROM_HOME.test(t) && (LAUGH.test(raw) || WORK_MOCK_CUE.test(t)) && !FRIENDLY.test(t)
  },
  {
    label: "mockery",
    ruleId: "mockery.laugh-at-target",
    reason: "Laughter aimed at a person. Contextual: laughter is common in friendly replies.",
    specificity: "contextual",
    test: (t, raw) => LAUGH.test(raw) && hasTarget(t) && !FRIENDLY.test(t) && !isSeriousFrame(t)
  }
];

export function classifyAxis(text: string): AxisClassification {
  const normalized = normalizeForRules(text);
  const matches: AxisRuleMatch[] = [];
  for (const rule of RULES) {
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
  if (result.provider !== "local-axis" || !Array.isArray(result.matches)) {
    return { action: "ALLOW", reason: "non-local-axis-classification", labels: [], ruleIds: [] };
  }
  if (!settings.enabled) return { action: "ALLOW", reason: "axis-disabled", labels: [], ruleIds: [] };
  const valid = result.labels.filter((entry) =>
    AXIS_LABELS.includes(entry.label) &&
    settings.enabledLabels.includes(entry.label) &&
    Number.isFinite(entry.score) &&
    Number.isFinite(settings.thresholds[entry.label])
  );
  if (valid.length === 0) return { action: "ALLOW", reason: "no-axis-match", labels: [], ruleIds: [] };
  const aboveThreshold = valid.filter((entry) => entry.score >= settings.thresholds[entry.label]);
  if (aboveThreshold.length > 0) {
    const labels = [...new Set(aboveThreshold.map((entry) => entry.label))];
    const ruleIds = result.matches
      .filter((match) => labels.includes(match.label) && match.specificity === "high")
      .map((match) => match.ruleId);
    return { action: "HIDE", reason: "axis-rule-match", labels, ruleIds };
  }
  return {
    action: "REVIEW",
    reason: "axis-below-threshold",
    labels: [...new Set(valid.map((entry) => entry.label))],
    ruleIds: result.matches.map((match) => match.ruleId)
  };
}
