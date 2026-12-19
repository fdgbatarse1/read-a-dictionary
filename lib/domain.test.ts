import { test } from "node:test";
import assert from "node:assert/strict";
import { entropy, highlight, type Detection, type Slot, type SlotFinding } from "./domain.ts";

function filled(texts: Record<Slot, string | null>): Record<Slot, SlotFinding> {
  return Object.fromEntries(Object.entries(texts).map(([k, text]) => [k, { text, reasonEs: text ? "" : "porque" }])) as Record<Slot, SlotFinding>;
}

const base: Detection = {
  substance: "solid",
  slots: {
    action: { text: null, reasonEs: "" },
    material: { text: null, reasonEs: "" },
    setting: { text: null, reasonEs: "" },
    atmosphere: { text: null, reasonEs: "" },
    performance: { text: null, reasonEs: "" },
  },
  vagueTerms: [],
  events: { items: ["choque"], reasonEs: "" },
  counts: [],
  rewrite: { prompts: ["Heavy metal impact"], learned: [] },
  durationSeconds: 1,
  loop: false,
};

test("a bare vague word is maximum entropy", () => {
  const result = entropy({ ...base, vagueTerms: [{ text: "choque", whyEs: "", betterTerms: ["impact"] }] });
  assert.equal(result.score, 10);
  assert.equal(result.rank.name, "Goblin");
});

test("a prompt covering every slot is zero entropy", () => {
  const slots = filled({ action: "a", material: "b", setting: "c", atmosphere: "d", performance: "e" });
  const result = entropy({ ...base, slots });
  assert.equal(result.score, 0);
  assert.equal(result.rank.name, "Prompt lord");
});

test("a missing slot carries the model's reasoning", () => {
  const slots = filled({ action: "a", material: null, setting: "c", atmosphere: "d", performance: "e" });
  assert.deepEqual(entropy({ ...base, slots }).issues, [{ kind: "missing_slot", slot: "material", reasonEs: "porque" }]);
});

test("liquids are not asked for a material", () => {
  const slots = filled({ action: "a", material: null, setting: "c", atmosphere: "d", performance: "e" });
  assert.equal(entropy({ ...base, substance: "liquid", slots }).score, 0);
  assert.equal(entropy({ ...base, substance: "solid", slots }).issues.length, 1);
});

test("several events and exact counts each add an issue", () => {
  const slots = filled({ action: "a", material: "b", setting: "c", atmosphere: "d", performance: "e" });
  const kinds = entropy({ ...base, slots, events: { items: ["golpe", "caída"], reasonEs: "r" }, counts: [{ text: "3 veces", reasonEs: "r" }] }).issues.map((i) => i.kind);
  assert.deepEqual(kinds, ["multiple_events", "exact_count"]);
});

test("highlight marks vague words case-insensitively and keeps the rest", () => {
  const segments = highlight("Un Choque fuerte", [{ text: "choque", whyEs: "", betterTerms: [] }]);
  assert.deepEqual(
    segments.map((s) => [s.text, s.vague !== null]),
    [["Un ", false], ["Choque", true], [" fuerte", false]],
  );
});
