import { describe, expect, it } from "vitest";
import { appendTraceTile, isAdjacentTile, removeLastTraceTile } from "../src/board-trace.js";

/**
 * The shared 8-way adjacency and no-reuse rules that keyboard selection and
 * drag word formation both obey.
 */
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
});
