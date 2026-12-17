/**
 * Shared trace rules for the 4×4 board: one 8-way adjacency rule and the
 * no-reuse rule that both the drag Gesture and keyboard selection obey.
 */

const BOARD_SIDE = 4;
const BOARD_CELLS = BOARD_SIDE * BOARD_SIDE;

/** Whether two board cells are 8-way neighbours (never the same cell). */
export function isAdjacentTile(from: number, to: number): boolean {
  if (from < 0 || to < 0 || from >= BOARD_CELLS || to >= BOARD_CELLS) return false;
  if (from === to) return false;
  const fromRow = Math.floor(from / BOARD_SIDE);
  const fromCol = from % BOARD_SIDE;
  const toRow = Math.floor(to / BOARD_SIDE);
  const toCol = to % BOARD_SIDE;
  return Math.abs(fromRow - toRow) <= 1 && Math.abs(fromCol - toCol) <= 1;
}

/**
 * Appends one tile to a keyboard trace. The first tile is always allowed;
 * every later tile must be 8-way adjacent to the last and not yet selected.
 * Returns a fresh trace, or `null` when the append is invalid (a no-op).
 */
export function appendTraceTile(trace: readonly number[], tile: number): number[] | null {
  if (tile < 0 || tile >= BOARD_CELLS) return null;
  if (trace.includes(tile)) return null;
  const last = trace[trace.length - 1];
  if (last !== undefined && !isAdjacentTile(last, tile)) return null;
  return [...trace, tile];
}

/** Removes the last selected tile from a trace. */
export function removeLastTraceTile(trace: readonly number[]): number[] {
  return trace.slice(0, -1);
}
