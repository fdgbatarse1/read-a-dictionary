import { test } from "node:test";
import assert from "node:assert/strict";
import { entropy, highlight, type Detection } from "./domain.ts";

const base: Detection = {
  substance: "solid",
  slots: { action: null, material: null, setting: null, atmosphere: null, performance: null },
  vagueTerms: [],
  events: ["choque"],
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
  const slots = { action: "a", material: "b", setting: "c", atmosphere: "d", performance: "e" };
  const result = entropy({ ...base, slots });
  assert.equal(result.score, 0);
  assert.equal(result.rank.name, "Prompt lord");
});

test("liquids are not asked for a material", () => {
  const slots = { action: "a", material: null, setting: "c", atmosphere: "d", performance: "e" };
  assert.equal(entropy({ ...base, substance: "liquid", slots }).score, 0);
  assert.equal(entropy({ ...base, substance: "solid", slots }).issues.length, 1);
});

test("several events and exact counts each add an issue", () => {
  const slots = { action: "a", material: "b", setting: "c", atmosphere: "d", performance: "e" };
  const kinds = entropy({ ...base, slots, events: ["golpe", "caída"], counts: ["3 veces"] }).issues.map((i) => i.kind);
  assert.deepEqual(kinds, ["multiple_events", "exact_count"]);
});

test("highlight marks vague words case-insensitively and keeps the rest", () => {
  const segments = highlight("Un Choque fuerte", [{ text: "choque", whyEs: "", betterTerms: [] }]);
  assert.deepEqual(
    segments.map((s) => [s.text, s.vague !== null]),
    [["Un ", false], ["Choque", true], [" fuerte", false]],
  );
});
