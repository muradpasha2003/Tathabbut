import { describe, expect, it } from "vitest";
import labelled from "../../eval/vulgarity-axis-v1.json";
import negatives from "../../eval/vulgarity-axis-negatives-v1.json";
import lexiconCases from "../../eval/vulgarity-lexicon-cases-v1.json";
import benign from "../../eval/benign-egyptian-corpus.json";
import {
  DEFAULT_AXIS_SETTINGS,
  LEXICON,
  classifyAxis,
  decideAxisPolicy,
  type AxisLabel,
  type AxisSettings,
  type LexiconEntry
} from "./vulgarity-axis";

interface Case {
  entryId: string;
  expect: "fire" | "clean" | "known-limitation";
  text: string;
}

const cases = lexiconCases.cases as Case[];
const HIDE_SETTINGS: AxisSettings = { ...DEFAULT_AXIS_SETTINGS, hideEnabled: true };
const entries = LEXICON.entries;

function decide(text: string, settings: AxisSettings = DEFAULT_AXIS_SETTINGS) {
  return decideAxisPolicy(classifyAxis(text), settings);
}

function firedIds(text: string, only?: LexiconEntry[]): string[] {
  return classifyAxis(text, only).matches.map((match) => match.ruleId);
}

function pct(part: number, total: number): string {
  return total === 0 ? "n/a" : ((part / total) * 100).toFixed(1) + "%";
}

const ordinarySentences = negatives.items as string[];
const benignSentences = benign.sentences as string[];
const lookalikes = (labelled.items as Array<{ expect: AxisLabel[]; text: string }>)
  .filter((item) => item.expect.length === 0)
  .map((item) => item.text);
const positiveSentences = (labelled.items as Array<{ expect: AxisLabel[]; text: string }>)
  .filter((item) => item.expect.length > 0)
  .map((item) => item.text);

describe("maintainer lexicon", () => {
  it("has unique entry ids and a fire case plus a clean case for every entry", () => {
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
    for (const entry of entries) {
      const own = cases.filter((item) => item.entryId === entry.id);
      expect(own.filter((item) => item.expect === "fire").length).toBeGreaterThan(0);
      // A clean case exists to exercise a guard. Entries with no guard (standalone,
      // no exempt frames) have nothing to protect, so only guarded entries need one.
      const guarded = entry.context === "needs-target" || (entry.exemptIn ?? []).length > 0;
      if (guarded) expect(own.filter((item) => item.expect === "clean").length).toBeGreaterThan(0);
    }
  });

  it("only names context frames that exist in the cue table", () => {
    for (const entry of entries) {
      for (const frame of entry.exemptIn ?? []) {
        expect(LEXICON.contextCues[frame]).toBeDefined();
      }
    }
  });

  it("covers every lexicon entry in the cases file", () => {
    const known = new Set(entries.map((entry) => entry.id));
    for (const item of cases) expect(known.has(item.entryId)).toBe(true);
  });
});

describe("per-entry cases", () => {
  it("fires on every `fire` case and stays clean on every `clean` case", () => {
    const failures: string[] = [];
    for (const item of cases) {
      const ids = firedIds(item.text);
      if (item.expect === "fire" && !ids.includes(item.entryId)) {
        failures.push("expected " + item.entryId + " to fire on " + JSON.stringify(item.text) + " got " + JSON.stringify(ids));
      }
      if (item.expect === "clean" && ids.length > 0) {
        failures.push("expected clean, got " + JSON.stringify(ids) + " on " + JSON.stringify(item.text));
      }
    }
    for (const line of failures) console.log("  FAILURE", line);
    expect(failures).toEqual([]);
  });

  it("reports the cases that are documented as known limitations", () => {
    const limitations = cases.filter((item) => item.expect === "known-limitation");
    for (const item of limitations) {
      console.log(
        "known limitation", item.entryId, JSON.stringify(item.text), "->", JSON.stringify(firedIds(item.text))
      );
    }
    expect(limitations.length).toBeGreaterThan(0);
  });
});

describe("per-entry false-positive report", () => {
  it("counts, for each entry alone, how many ordinary sentences it fires on", () => {
    const rows: string[] = [];
    for (const entry of entries) {
      const only = [entry];
      const fpOrdinary = ordinarySentences.filter((text) => firedIds(text, only).length > 0).length;
      const fpBenign = benignSentences.filter((text) => firedIds(text, only).length > 0).length;
      const fpLookalike = lookalikes.filter((text) => firedIds(text, only).length > 0).length;
      const tp = positiveSentences.filter((text) => firedIds(text, only).length > 0).length;
      rows.push(
        entry.id + " | own-set tp " + tp + "/" + positiveSentences.length +
        " | fp ordinary " + fpOrdinary + "/" + ordinarySentences.length +
        " | fp benign " + fpBenign + "/" + benignSentences.length +
        " | fp look-alike " + fpLookalike + "/" + lookalikes.length
      );
    }
    for (const row of rows) console.log("entry", row);
    expect(rows.length).toBe(entries.length);
  });
});

describe("negative regression sets are hard assertions", () => {
  it("does not fire on the 61 ordinary Egyptian Arabic sentences", () => {
    const firedOn = ordinarySentences.filter((text) => decide(text).action !== "ALLOW");
    console.log(
      "axis ordinary-sentence false positives", firedOn.length + "/" + ordinarySentences.length,
      pct(firedOn.length, ordinarySentences.length)
    );
    for (const text of firedOn) console.log("  FALSE POSITIVE", JSON.stringify(text), JSON.stringify(firedIds(text)));
    expect(firedOn).toEqual([]);
  });

  it("does not fire on the independent 243-sentence benign corpus", () => {
    const firedOn = benignSentences.filter((text) => decide(text).action !== "ALLOW");
    console.log(
      "axis independent benign corpus false positives", firedOn.length + "/" + benignSentences.length,
      pct(firedOn.length, benignSentences.length)
    );
    for (const text of firedOn.slice(0, 10)) console.log("  FALSE POSITIVE", JSON.stringify(text));
    expect(firedOn).toEqual([]);
  });

  it("does not fire on the 30 look-alikes", () => {
    const firedOn = lookalikes.filter((text) => decide(text).action !== "ALLOW");
    console.log("axis look-alike false positives", firedOn.length + "/" + lookalikes.length, pct(firedOn.length, lookalikes.length));
    for (const text of firedOn) console.log("  FALSE POSITIVE", JSON.stringify(text));
    expect(firedOn).toEqual([]);
  });
});

describe("decision contract", () => {
  const lexiconHit = cases.find((item) => item.expect === "fire")!.text;

  it("never hides by default, even on a lexicon match", () => {
    expect(decide(lexiconHit, DEFAULT_AXIS_SETTINGS).action).toBe("REVIEW");
  });

  it("hides only when hiding is opted in", () => {
    expect(decide(lexiconHit, HIDE_SETTINGS).action).toBe("HIDE");
  });

  it("keeps contextual evidence at review even with hiding opted in", () => {
    const contextual = cases.find((item) => item.entryId === "vulgar.loanword-khawal" && item.expect === "fire")!.text;
    const decision = decide(contextual, HIDE_SETTINGS);
    expect(decision.action).toBe("REVIEW");
    expect(decision.reason).toBe("axis-review-only");
  });

  it("respects the per-label enable switch and the axis switch", () => {
    const mockery = cases.find((item) => item.entryId === "mockery.laughter-kha" && item.expect === "fire")!.text;
    expect(decide(mockery, { ...DEFAULT_AXIS_SETTINGS, enabledLabels: ["vulgar"] }).action).toBe("ALLOW");
    expect(decide(mockery, { ...DEFAULT_AXIS_SETTINGS, enabled: false }).action).toBe("ALLOW");
  });

  it("survives non-string input", () => {
    for (const value of [null, undefined, 42, {}, []] as unknown[]) {
      expect(() => classifyAxis(value as string)).not.toThrow();
      expect(classifyAxis(value as string).matches).toEqual([]);
    }
  });

  it("states Arabizi support explicitly: Latin-script forms are not matched yet", () => {
    expect(decide("ya 3am enta betetkalem fi el gins kda leh 😂").action).toBe("ALLOW");
  });
});

describe("coverage of the earlier tone-based set", () => {
  it("reports how much of it the lexicon reaches, without asserting it", () => {
    const fired = positiveSentences.filter((text) => decide(text, HIDE_SETTINGS).action !== "ALLOW");
    console.log(
      "lexicon coverage of the tone-based positive set", fired.length + "/" + positiveSentences.length,
      pct(fired.length, positiveSentences.length)
    );
    expect(fired.length).toBeGreaterThanOrEqual(0);
  });
});
