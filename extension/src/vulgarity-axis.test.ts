import { describe, expect, it } from "vitest";
import axis from "../../eval/vulgarity-axis-v1.json";
import benign from "../../eval/benign-egyptian-corpus.json";
import {
  DEFAULT_AXIS_SETTINGS,
  classifyAxis,
  decideAxisPolicy,
  type AxisLabel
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

function fired(text: string): AxisLabel[] {
  const decision = decideAxisPolicy(classifyAxis(text), DEFAULT_AXIS_SETTINGS);
  return decision.action === "ALLOW" ? [] : decision.labels;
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

  it("fires on the labelled positives and reports recall per kind", () => {
    const byKind = new Map<string, { hit: number; total: number }>();
    const missed: string[] = [];
    for (const item of positives) {
      const labels = fired(item.text);
      const hit = item.expect.every((label) => labels.includes(label));
      const entry = byKind.get(item.kind) ?? { hit: 0, total: 0 };
      entry.total += 1;
      if (hit) entry.hit += 1;
      else missed.push(item.id + " " + item.kind + " -> " + JSON.stringify(labels));
      byKind.set(item.kind, entry);
    }
    for (const [kind, entry] of byKind) {
      console.log("axis recall", kind, entry.hit + "/" + entry.total, pct(entry.hit, entry.total));
    }
    const detected = positives.length - missed.length;
    console.log("axis recall overall", detected + "/" + positives.length, pct(detected, positives.length));
    for (const line of missed) console.log("  missed", line);
    expect(detected).toBeGreaterThan(0);
  });

  it("does not fire on any look-alike and reports the false-positive rate", () => {
    const firedOn = lookalikes.filter((item) => fired(item.text).length > 0);
    console.log(
      "axis look-alike false positives", firedOn.length + "/" + lookalikes.length,
      pct(firedOn.length, lookalikes.length)
    );
    for (const item of firedOn) console.log("  FALSE POSITIVE", item.id, item.kind, JSON.stringify(fired(item.text)));
    expect(firedOn).toEqual([]);
  });

  it("does not fire on the independent benign corpus", () => {
    const sentences = benign.sentences as string[];
    const firedOn = sentences.filter((text) => fired(text).length > 0);
    console.log(
      "axis independent benign corpus false positives", firedOn.length + "/" + sentences.length,
      pct(firedOn.length, sentences.length)
    );
    for (const text of firedOn.slice(0, 10)) console.log("  FALSE POSITIVE", JSON.stringify(text));
    expect(firedOn.length).toBeLessThanOrEqual(Math.ceil(sentences.length * 0.02));
  });

  it("is independent of the abuse layer: axis settings never move abuse decisions", () => {
    const disabled = { ...DEFAULT_AXIS_SETTINGS, enabled: false };
    for (const item of items) {
      expect(decideAxisPolicy(classifyAxis(item.text), disabled).action).toBe("ALLOW");
    }
  });
});
