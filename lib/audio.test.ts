import { test } from "node:test";
import assert from "node:assert/strict";
import { formatTime, peaks } from "./audio.ts";

test("peaks are normalized to the loudest bar", () => {
  const samples = new Float32Array([0.125, -0.25, 0.5, -0.25, 0, 0, 0.0625, 0]);
  assert.deepEqual(peaks(samples, 4), [0.5, 1, 0, 0.125]);
});

test("silence gives flat zero peaks instead of NaN", () => {
  assert.deepEqual(peaks(new Float32Array(8), 2), [0, 0]);
});

test("time is shown as m:ss", () => {
  assert.equal(formatTime(3.7), "0:03");
  assert.equal(formatTime(65), "1:05");
});
