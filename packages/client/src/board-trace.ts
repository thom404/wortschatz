/**
 * The shared trace rules for the 4×4 board: one 8-way adjacency rule, the
 * no-reuse rule, and the stair-step bridge that both the drag Gesture and
 * keyboard selection consume. The Gesture owns drag-only stream and
 * backtracking rules; ViewState owns the keyboard trace; neither reimplements
 * adjacency or no-reuse here.
 */

const BOARD_SIDE = 4;
const BOARD_CELLS = BOARD_SIDE * BOARD_SIDE;

function rowOf(cell: number): number {
  return Math.floor(cell / BOARD_SIDE);
}

function colOf(cell: number): number {
  return cell % BOARD_SIDE;
}

/** Whether a number names a cell on the 4×4 board. */
function isBoardCell(cell: number): boolean {
  return cell >= 0 && cell < BOARD_CELLS;
}

/** Whether two board cells are 8-way neighbours (never the same cell). */
export function isAdjacentTile(from: number, to: number): boolean {
  if (!isBoardCell(from) || !isBoardCell(to) || from === to) return false;
  return Math.abs(rowOf(from) - rowOf(to)) <= 1 && Math.abs(colOf(from) - colOf(to)) <= 1;
}

/** The no-reuse rule: whether `tile` is already selected in `trace`. */
export function traceUsesTile(trace: readonly number[], tile: number): boolean {
  return trace.includes(tile);
}

/**
 * The run of 8-way adjacent tiles from `from` to `to` that closes a gap
 * between sparse drag samples: it excludes `from`, ends at `to`, and takes one
 * row and/or column toward the target each step (diagonal-first stair-step).
 * Empty when `from === to` or either cell is off the board.
 */
export function bridgeSteps(from: number, to: number): number[] {
  if (!isBoardCell(from) || !isBoardCell(to) || from === to) return [];
  const steps: number[] = [];
  let row = rowOf(from);
  let col = colOf(from);
  const toRow = rowOf(to);
  const toCol = colOf(to);
  while (row !== toRow || col !== toCol) {
    row += Math.sign(toRow - row);
    col += Math.sign(toCol - col);
    steps.push(row * BOARD_SIDE + col);
  }
  return steps;
}

/**
 * The drag path rule: the cells a move to `tile` appends to `trace` — the
 * adjacent tile itself, or a stair-step bridge over skipped tiles. Returns
 * `null` when `tile` is off the board, the current last tile, or when the
 * path reuses any selected tile (the append is a no-op). Backtracking onto
 * the previous tile is the Gesture's own rule and is handled before this.
 */
export function bridgeTraceTile(trace: readonly number[], tile: number): number[] | null {
  const last = trace[trace.length - 1];
  if (last === undefined || !isBoardCell(tile) || tile === last) return null;
  const steps = bridgeSteps(last, tile);
  if (steps.length === 0 || steps.some((step) => traceUsesTile(trace, step))) return null;
  return steps;
}

/**
 * Appends one tile to a keyboard trace. The first tile is always allowed;
 * every later tile must be 8-way adjacent to the last and not yet selected.
 * Returns a fresh trace, or `null` when the append is invalid (a no-op).
 */
export function appendTraceTile(trace: readonly number[], tile: number): number[] | null {
  if (!isBoardCell(tile)) return null;
  if (traceUsesTile(trace, tile)) return null;
  const last = trace[trace.length - 1];
  if (last !== undefined && !isAdjacentTile(last, tile)) return null;
  return [...trace, tile];
}

/** Removes the last selected tile from a trace. */
export function removeLastTraceTile(trace: readonly number[]): number[] {
  return trace.slice(0, -1);
}
