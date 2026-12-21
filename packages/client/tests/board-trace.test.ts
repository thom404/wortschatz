import { describe, expect, it } from "vitest";
import {
  appendTraceTile,
  bridgeSteps,
  isAdjacentTile,
  removeLastTraceTile,
  traceUsesTile,
} from "../src/board-trace.js";
import { applyGestureSample, type GestureSample, type GestureState } from "../src/gesture.js";

/**
 * The shared 8-way adjacency and no-reuse rules that keyboard selection and
 * drag word formation both obey.
 */

function sample(phase: GestureSample["phase"], tile: number): GestureSample {
  return {
    phase,
    stream: "pointer",
    id: 1,
    point: { x: 0, y: 0 },
    tile,
    clear: true,
  };
}

function dragTrace(tiles: readonly number[]): number[] {
  let state: GestureState | null = null;
  for (const [i, tile] of tiles.entries()) {
    state = applyGestureSample(state, sample(i === 0 ? "down" : "move", tile)).state;
  }
  return state?.trace ?? [];
}

describe("board trace rules", () => {
  it("accepts all eight neighbours and rejects self, gaps and out-of-range cells", () => {
    // Cell 5 is row 1, col 1: its eight neighbours surround it.
    for (const neighbour of [0, 1, 2, 4, 6, 8, 9, 10]) {
      expect(isAdjacentTile(5, neighbour), `${neighbour} is 8-way adjacent`).toBe(true);
    }
    expect(isAdjacentTile(5, 5)).toBe(false);
    expect(isAdjacentTile(0, 3)).toBe(false);
    expect(isAdjacentTile(0, 6)).toBe(false);
    expect(isAdjacentTile(0, 4)).toBe(true);
    expect(isAdjacentTile(0, 5)).toBe(true);
    expect(isAdjacentTile(-1, 0)).toBe(false);
    expect(isAdjacentTile(0, 16)).toBe(false);
  });

  it("starts a trace on any tile and appends only adjacent unused tiles", () => {
    expect(appendTraceTile([], 0)).toEqual([0]);
    expect(appendTraceTile([], 15)).toEqual([15]);
    expect(appendTraceTile([0], 5)).toEqual([0, 5]); // diagonal
    expect(appendTraceTile([0], 4)).toEqual([0, 4]); // vertical
    expect(appendTraceTile([0], 3)).toBeNull(); // not adjacent
    expect(appendTraceTile([0, 5], 0)).toBeNull(); // reuse
    expect(appendTraceTile([0], 0)).toBeNull(); // same tile
    expect(appendTraceTile([0], 16)).toBeNull(); // outside the board
    expect(appendTraceTile([0], -1)).toBeNull();
  });

  it("removes only the last tile and leaves the rest in order", () => {
    expect(removeLastTraceTile([0, 1, 4])).toEqual([0, 1]);
    expect(removeLastTraceTile([0])).toEqual([]);
    expect(removeLastTraceTile([])).toEqual([]);
  });

  it("bridges every pair of cells with an 8-way adjacent path and no repeats", () => {
    expect(bridgeSteps(0, 2)).toEqual([1, 2]);
    expect(bridgeSteps(0, 10)).toEqual([5, 10]);
    expect(bridgeSteps(0, 13)).toEqual([5, 9, 13]);
    expect(bridgeSteps(5, 5)).toEqual([]);
    expect(bridgeSteps(-1, 0)).toEqual([]);
    expect(bridgeSteps(0, 16)).toEqual([]);

    for (let from = 0; from < 16; from += 1) {
      for (let to = 0; to < 16; to += 1) {
        if (from === to) continue;
        const steps = bridgeSteps(from, to);
        expect(steps.at(-1)).toBe(to);
        const path = [from, ...steps];
        expect(new Set(path).size).toBe(path.length);
        for (let i = 1; i < path.length; i += 1) {
          expect(isAdjacentTile(path[i - 1]!, path[i]!)).toBe(true);
        }
      }
    }
  });

  it("gives drag and keyboard the same 8-way adjacency decision for every pair of cells", () => {
    for (let from = 0; from < 16; from += 1) {
      for (let to = 0; to < 16; to += 1) {
        if (from === to) continue;
        const adjacent = isAdjacentTile(from, to);
        expect(appendTraceTile([from], to) !== null).toBe(adjacent);

        const trace = dragTrace([from, to]);
        expect(trace[0]).toBe(from);
        expect(trace.at(-1)).toBe(to);
        expect(new Set(trace).size).toBe(trace.length);
        for (let i = 1; i < trace.length; i += 1) {
          expect(isAdjacentTile(trace[i - 1]!, trace[i]!)).toBe(true);
        }
        // A direct neighbour appends exactly the target; a distant target is
        // bridged through the intervening cells.
        expect(trace.length === 2).toBe(adjacent);
      }
    }
  });

  it("makes drag and keyboard reject reusing an already selected tile", () => {
    expect(traceUsesTile([0, 1, 2, 5], 1)).toBe(true);
    expect(traceUsesTile([0, 1, 2, 5], 6)).toBe(false);

    // 1 is an earlier selected tile (not the previous tile 5), so both paths
    // reject it as a no-op.
    expect(appendTraceTile([0, 1, 2, 5], 1)).toBeNull();
    expect(dragTrace([0, 1, 2, 5, 1])).toEqual([0, 1, 2, 5]);
  });
});
