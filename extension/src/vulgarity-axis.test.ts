import { describe, expect, it } from "vitest";
import axis from "../../eval/vulgarity-axis-v1.json";
import negatives from "../../eval/vulgarity-axis-negatives-v1.json";
import benign from "../../eval/benign-egyptian-corpus.json";
import {
  AXIS_RULES,
  DEFAULT_AXIS_SETTINGS,
  classifyAxis,
  decideAxisPolicy,
  type AxisLabel,
  type AxisSettings
} from "./vulgarity-axis";

interface AxisItem {
  id: string;
  kind: string;
  expect: AxisLabel[];
  text: string;
}

const items = axis.items as AxisItem[];
const positives = items.filter((item) => item.expect.length > 0);
const lookalikes = items.filter((item) => item.expect.length === 0);
const HIDE_SETTINGS: AxisSettings = { ...DEFAULT_AXIS_SETTINGS, hideEnabled: true };

function decide(text: string, settings: AxisSettings = DEFAULT_AXIS_SETTINGS) {
  return decideAxisPolicy(classifyAxis(text), settings);
}

function pct(part: number, total: number): string {
  return total === 0 ? "n/a" : ((part / total) * 100).toFixed(1) + "%";
}

describe("vulgarity/mockery axis: labelled set", () => {
  it("covers every mandated kind in both directions", () => {
    const kinds = (list: AxisItem[]) => new Set(list.map((item) => item.kind));
    expect([...kinds(positives)].sort()).toEqual(
      ["innuendo", "laugh-chain", "sarcasm-op", "sexual-joke", "work-from-home"].sort()
    );
    expect([...kinds(lookalikes)].sort()).toEqual(
      ["crude-slang", "friendly-joke", "friendly-sarcasm", "religious-medical"].sort()
    );
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
  });

  it("reports recall per kind, and how much of it is only a review", () => {
    const byKind = new Map<string, { hit: number; total: number; reviewOnly: number }>();
    const missed: string[] = [];
    for (const item of positives) {
      const decision = decide(item.text, HIDE_SETTINGS);
      const fired = decision.action !== "ALLOW" && item.expect.every((label) => decision.labels.includes(label));
      const entry = byKind.get(item.kind) ?? { hit: 0, total: 0, reviewOnly: 0 };
      entry.total += 1;
      if (fired) {
        entry.hit += 1;
        if (decision.action === "REVIEW") entry.reviewOnly += 1;
      } else {
        missed.push(item.id + " " + item.kind + " -> " + decision.action + " " + JSON.stringify(decision.labels));
      }
      byKind.set(item.kind, entry);
    }
    for (const [kind, entry] of byKind) {
      console.log(
        "axis recall", kind, entry.hit + "/" + entry.total, pct(entry.hit, entry.total),
        "(review-only " + entry.reviewOnly + ")"
      );
    }
    const detected = positives.length - missed.length;
    console.log("axis recall overall", detected + "/" + positives.length, pct(detected, positives.length));
    for (const line of missed) console.log("  missed", line);
    expect(detected).toBeGreaterThan(0);
  });

  it("does not fire on any look-alike", () => {
    const firedOn = lookalikes.filter((item) => decide(item.text).action !== "ALLOW");
    console.log("axis look-alike false positives", firedOn.length + "/" + lookalikes.length, pct(firedOn.length, lookalikes.length));
    for (const item of firedOn) console.log("  FALSE POSITIVE", item.id, item.kind, JSON.stringify(item.text));
    expect(firedOn.map((item) => item.id)).toEqual([]);
  });
});

describe("vulgarity/mockery axis: negative regression sets", () => {
  it("does not fire on the 61 ordinary Egyptian Arabic sentences", () => {
    const sentences = negatives.items as string[];
    const firedOn = sentences.filter((text) => decide(text).action !== "ALLOW");
    console.log(
      "axis ordinary-sentence false positives", firedOn.length + "/" + sentences.length,
      pct(firedOn.length, sentences.length)
    );
    for (const text of firedOn) console.log("  FALSE POSITIVE", JSON.stringify(text));
    expect(firedOn).toEqual([]);
  });

  it("does not fire on the independent 243-sentence benign corpus", () => {
    const sentences = benign.sentences as string[];
    const firedOn = sentences.filter((text) => decide(text).action !== "ALLOW");
    console.log(
      "axis independent benign corpus false positives", firedOn.length + "/" + sentences.length,
      pct(firedOn.length, sentences.length)
    );
    for (const text of firedOn.slice(0, 10)) console.log("  FALSE POSITIVE", JSON.stringify(text));
    expect(firedOn).toEqual([]);
  });
});

describe("vulgarity/mockery axis: each rule is load-bearing", () => {
  const designated: Array<{ ruleId: string; text: string; expect: AxisLabel }> = [
    { ruleId: "vulgar.explicit-sexual-term", text: "الكلام في السكس على بوست عن الشغل غريب", expect: "vulgar" },
    { ruleId: "vulgar.sexual-term-in-practice-frame", text: "هو الراجل ده بيتكلم في الجنس وكأنه في اوضة النوم 😂", expect: "vulgar" },
    { ruleId: "vulgar.sexual-topic-with-joke", text: "الراجل بيقول كلام في الجنس كأنه في قعدة رجالة 😂", expect: "vulgar" },
    { ruleId: "vulgar.bedroom-joke", text: "الكلام ده يتحكي في اوضة النوم ولا هنا؟ 😂", expect: "vulgar" },
    { ruleId: "mockery.sarcastic-praise-with-contrast", text: "طبعا طبعا، انت دايما صح والدنيا كلها غلط 😂", expect: "mockery" },
    { ruleId: "mockery.work-from-home-dismissal", text: "بتشتغل من البيت؟ ده شغل ولا نوم؟ 😂", expect: "mockery" },
    { ruleId: "mockery.laugh-at-target", text: "هههههههه انت بجد مصدق نفسك؟ هههههههه", expect: "mockery" }
  ];

  it("has a designated sentence for every rule", () => {
    expect(designated.map((entry) => entry.ruleId).sort()).toEqual(AXIS_RULES.map((rule) => rule.ruleId).sort());
  });

  for (const entry of designated) {
    it(entry.ruleId + " fires on its own sentence and stops when removed", () => {
      const full = classifyAxis(entry.text);
      expect(full.matches.map((match) => match.ruleId)).toContain(entry.ruleId);
      expect(full.labels.map((label) => label.label)).toContain(entry.expect);
      const without = classifyAxis(entry.text, AXIS_RULES.filter((rule) => rule.ruleId !== entry.ruleId));
      expect(without.matches.map((match) => match.ruleId)).not.toContain(entry.ruleId);
    });
  }
});

describe("vulgarity/mockery axis: decision contract", () => {
  const highScoring = "الكلام في السكس على بوست عن الشغل غريب";

  it("never hides by default, even on a high-specificity match", () => {
    expect(decide(highScoring, DEFAULT_AXIS_SETTINGS).action).toBe("REVIEW");
  });

  it("hides the same sentence only when hiding is opted in", () => {
    const decision = decide(highScoring, HIDE_SETTINGS);
    expect(decision.action).toBe("HIDE");
    expect(decision.ruleIds).toEqual(["vulgar.explicit-sexual-term"]);
  });

  it("keeps contextual evidence at review even when hiding is opted in", () => {
    const decision = decide("الكلام ده يتحكي في اوضة النوم ولا هنا؟ 😂", HIDE_SETTINGS);
    expect(decision.action).toBe("REVIEW");
    expect(decision.reason).toBe("axis-review-only");
  });

  it("respects the per-label enable switch", () => {
    const noMockery: AxisSettings = { ...DEFAULT_AXIS_SETTINGS, enabledLabels: ["vulgar"] };
    expect(decide("بتشتغل من البيت؟ ده شغل ولا نوم؟ 😂", noMockery).action).toBe("ALLOW");
  });

  it("returns ALLOW when the axis is disabled", () => {
    expect(decide(highScoring, { ...DEFAULT_AXIS_SETTINGS, enabled: false }).action).toBe("ALLOW");
  });

  it("survives non-string input", () => {
    for (const value of [null, undefined, 42, {}, []] as unknown[]) {
      expect(() => classifyAxis(value as string)).not.toThrow();
      expect(classifyAxis(value as string).matches).toEqual([]);
    }
  });

  it("states Arabizi support explicitly: Latin-script forms are not matched yet", () => {
    // Product decision, not a bug: v1 covers Arabic script only. This pins the
    // current behaviour so the gap is visible rather than assumed.
    const arabizi = "ya 3am enta betetkalem fi el gins kda leh 😂";
    expect(decide(arabizi).action).toBe("ALLOW");
  });
});
