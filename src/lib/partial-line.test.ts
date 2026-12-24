import assert from "node:assert/strict";
import { it } from "node:test";
import { partialLine } from "@/lib/partial-line";

it("draws joined paths by length", () => {
  // Lengths 4 and 6, so 10 in all.
  const paths: [number, number][][] = [[[0, 0], [4, 0]], [[4, 0], [4, 2], [4, 6]]];
  assert.deepEqual(partialLine(paths, 0), [[[0, 0], [0, 0]], [[4, 0], [4, 0]]]);
  assert.deepEqual(partialLine(paths, 0.2), [[[0, 0], [2, 0]], [[4, 0], [4, 0]]]);
  // 7 of 10: all of the first, then 3 along the second.
  assert.deepEqual(partialLine(paths, 0.7), [paths[0], [[4, 0], [4, 2], [4, 3]]]);
  assert.deepEqual(partialLine(paths, 1), paths);
});
