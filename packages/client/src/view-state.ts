import type { ServerMessage } from "@wortschatz/shared";
import { BOARD_ROTATIONS, boardIdentityKey, type BoardRotation } from "./board-rotation.js";
import { appendTraceTile, removeLastTraceTile } from "./board-trace.js";
import type { GestureState } from "./gesture.js";

/**
 * The client-only view state (ADR-0024, amended #351): the Intermission
 * reveal order, the player-local Board rotation, the live drag Gesture and
 * the keyboard selection trace. It reads the same server messages as the
 * store but owns no store handle, DOM or timer; it only decides when each
 * value resets.
 *
 * The Gesture stays drag-only; keyboard selection is its own trace beside
 * it and shares the same board-identity reset rules:
 * - `reset()` returns every value to its default, once per Room visit.
 * - `snapshot` always returns the reveal order to the grouped default. A
 *   board key that differs from the last one (including a Snapshot that
 *   names no board) resets the rotation, ends the Gesture and clears the
 *   keyboard trace; a Snapshot for the same board keeps all three.
 * - `round-start` resets the rotation, ends the Gesture, clears the
 *   keyboard trace and records the new board.
 * - `round-end` ends the Gesture, clears the keyboard trace and keeps the
 *   rotation, reveal order and board key, so that round's Intermission
 *   shows the arrangement played.
 * - `rotate()` clears the keyboard trace as it ends the Gesture.
 * - Every other message changes nothing.
 */
export type RevealOrder = "length" | "points" | "alphabet";

export class ViewState {
  /** The chosen reveal order; `length` is the server's grouped default. */
  revealOrder: RevealOrder = "length";
  /** The player-local arrangement of the current board. */
  boardRotation: BoardRotation = 0;
  /** The live drag, or `null` between gestures. */
  gesture: GestureState | null = null;
  /** The keyboard-selected cells, oldest first; empty between words. */
  keyboardTrace: number[] = [];

  /** The identity of the last board this module saw, from the one key
   *  function in the Board rotation module. Never wire state. */
  private boardKey = "";

  /** Appends a focused tile to the keyboard trace under the shared 8-way
   *  adjacency and no-reuse rules. Returns whether the trace changed. */
  appendKeyboardTile(tile: number): boolean {
    const next = appendTraceTile(this.keyboardTrace, tile);
    if (!next) return false;
    this.keyboardTrace = next;
    return true;
  }

  /** Removes the last keyboard-selected tile. Returns whether anything
   *  changed. */
  removeLastKeyboardTile(): boolean {
    if (this.keyboardTrace.length === 0) return false;
    this.keyboardTrace = removeLastTraceTile(this.keyboardTrace);
    return true;
  }

  /** Clears the keyboard selection before a drag, submit or rotation. */
  clearKeyboardTrace(): void {
    this.keyboardTrace = [];
  }

  /** Applies one server message to the client-only state. Called before the
   *  store applies the same message, because the store's notification
   *  renders synchronously. */
  apply(msg: ServerMessage): void {
    switch (msg.type) {
      case "snapshot": {
        this.revealOrder = "length";
        const round = msg.round ?? msg.finishedRound;
        const key = round ? boardIdentityKey(round.roundNumber, round.board) : "";
        if (key !== this.boardKey) {
          this.boardRotation = 0;
          this.gesture = null;
          this.keyboardTrace = [];
        }
        this.boardKey = key;
        break;
      }
      case "round-start":
        this.boardRotation = 0;
        this.gesture = null;
        this.keyboardTrace = [];
        this.boardKey = boardIdentityKey(msg.round.roundNumber, msg.round.board);
        break;
      case "round-end":
        this.gesture = null;
        this.keyboardTrace = [];
        break;
      default:
        break;
    }
  }

  /** Returns every value to its default: a fresh Room visit. */
  reset(): void {
    this.revealOrder = "length";
    this.boardRotation = 0;
    this.gesture = null;
    this.keyboardTrace = [];
    this.boardKey = "";
  }

  /** Advances the rotation one clockwise quarter turn and ends any live
   *  Gesture and keyboard trace, so a trace can never span two
   *  arrangements. */
  rotate(): void {
    const next = (BOARD_ROTATIONS.indexOf(this.boardRotation) + 1) % BOARD_ROTATIONS.length;
    this.boardRotation = BOARD_ROTATIONS[next]!;
    this.gesture = null;
    this.keyboardTrace = [];
  }
}
