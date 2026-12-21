import { tileStrings } from "@wortschatz/shared";
import { serverBoardIndex } from "./board-rotation.js";
import { displayWord } from "./display.js";
import {
  applyGestureSample,
  type GesturePhase,
  type GestureSample,
  type GestureStream,
  type PointerKind,
} from "./gesture.js";
import type { GameStore } from "./store.js";
import type { ViewState } from "./view-state.js";

/**
 * The board-input module (#19, #344, ADR-0030): created once per mount, it
 * owns both pointer/touch drag and keyboard selection wiring — the
 * app-lifetime listeners, point→tile hit-test and clear-hit margin, focus
 * restoration, trace painting, the two readings of a trace and the submit
 * decision. Game rendering stays separate: Game only measures the gap, wires
 * its rotation/leave/submit controls and asks this handle to paint after a
 * rebuild or a rotation.
 *
 * The drag/trace rules live in the pure `gesture` module (#120), which consumes
 * the shared 8-way adjacency and no-reuse rules in `board-trace`; this wiring
 * turns each event into normalized input, feeds it to the rules and paints or
 * submits what the rules decide. The Gesture stays drag-only; keyboard
 * selection lives in `ViewState` beside it.
 *
 * One gesture, both streams (this supersedes the #19 "pointer events carry
 * touch; touch handlers no-op once a pointer drag is live" decision): a
 * gesture begun by a pointer event accepts continuation from touch events
 * and vice versa, because Android Firefox commits to a pointer drag while
 * delivering movement only as `touchmove`. Movement seen through both
 * streams hits the same tile, and a second real release finds no live
 * gesture, so each gesture submits exactly once. A `pointercancel` for a
 * touch pointer does not end a gesture the touch stream still carries; a
 * mouse/pen cancel, or a `touchcancel`, does end it. Pinch zoom stays allowed
 * (`touch-action: pinch-zoom` on the board), with `preventDefault` while a
 * claimed one-finger touch sample is live.
 */

/** The one sentence the drag surface shows between words. */
export const TRACE_HINT = "Wische oder wähle Felder, um ein Wort zu bilden.";

/** The shell-facing handle Game uses; the listeners themselves stay
 *  app-lifetime. `setHitMargin` takes the gap Game measured after a render,
 *  `paint` rehydrates the trace onto fresh DOM and restores focus across a
 *  same-key rebuild, `submitKeyboard` submits the keyboard trace and `stop`
 *  unbinds everything. */
export interface GameDrag {
  setHitMargin(px: number): void;
  paint(): void;
  submitKeyboard(): void;
  stop(): void;
}

export interface GameDragOptions {
  /** The `#screen` container; the pointer-down listener lives on it so a
   *  Game rebuild cannot double-bind. */
  root: HTMLElement;
  store: GameStore;
  view: ViewState;
  /** Hands one trace across the boundary. The shell owns the connection. */
  submit(word: string, alternate?: string): void;
}

export function createGameDrag(opts: GameDragOptions): GameDrag {
  const { root, store, view } = opts;
  let clearHitMargin = 0;
  let paintedBoard: HTMLElement | null = null;
  let focusedItem: FocusedItem | null = null;

  /** The Game controls whose stable ids let a same-key rebuild return focus;
   *  everything else inside the screen is deliberately not remembered. */
  const FOCUS_CONTROLS = "#submit-word-btn, #board-rotation, #leave-btn";

  /** The identity of the current Game screen: same round key across a
   *  rebuild, different for another round or room. */
  const screenKey = () => `${store.code}:game:${store.roundNumber}`;

  /**
   * One browser event as a normalized sample: the wiring resolves the point
   * to a tile and decides whether the finger is clearly inside it, so the
   * rules stay geometry-free.
   */
  const sampleFor = (
    phase: GesturePhase,
    stream: GestureStream,
    id: number,
    x: number,
    y: number,
    target: EventTarget | null,
    pointerType?: PointerKind
  ): GestureSample => {
    const tile = hitTileIndex(x, y, target);
    return {
      phase,
      stream,
      id,
      point: { x, y },
      tile,
      clear: tile >= 0 && clearHit(tile, x, y),
      ...(pointerType ? { pointerType } : {}),
    };
  };

  /** Feeds one sample to the rules and paints/submits what they decide.
   *  Returns whether the sample was claimed, so a touch handler can stop
   *  the page from scrolling or zooming under the finger. A fresh drag
   *  clears any keyboard selection so two traces never coexist. */
  const feed = (sample: GestureSample): boolean => {
    const started = view.gesture === null && sample.phase === "down";
    const outcome = applyGestureSample(view.gesture, sample);
    if (started && outcome.state !== null && view.keyboardTrace.length > 0) {
      view.clearKeyboardTrace();
    }
    view.gesture = outcome.state;
    if (outcome.submit) submitTrace(outcome.submit);
    else if (outcome.traceChanged) paint();
    return outcome.claimed;
  };

  /** A press only opens a gesture on the player's own, live board; a press
   *  during a live gesture only joins its stream. */
  const mayBegin = () => store.phase === "playing" && store.self.role !== "spectator";

  const onPointerDown = (ev: PointerEvent) => {
    if (!view.gesture && !mayBegin()) return;
    feed(sampleFor("down", "pointer", ev.pointerId, ev.clientX, ev.clientY, ev.target, pointerKind(ev)));
  };
  const onPointerMove = (ev: PointerEvent) => {
    feed(sampleFor("move", "pointer", ev.pointerId, ev.clientX, ev.clientY, ev.target, pointerKind(ev)));
  };
  const onPointerUp = (ev: PointerEvent) => {
    feed(sampleFor("up", "pointer", ev.pointerId, ev.clientX, ev.clientY, ev.target, pointerKind(ev)));
  };
  const onPointerCancel = (ev: PointerEvent) => {
    feed(sampleFor("cancel", "pointer", ev.pointerId, ev.clientX, ev.clientY, ev.target, pointerKind(ev)));
  };

  const onTouchStart = (ev: TouchEvent) => {
    const t = ev.changedTouches[0];
    if (!t) return;
    if (!view.gesture && !mayBegin()) return;
    if (feed(sampleFor("down", "touch", t.identifier, t.clientX, t.clientY, t.target))) ev.preventDefault();
  };
  const onTouchMove = (ev: TouchEvent) => {
    const t = ev.changedTouches[0];
    if (!t) return;
    if (feed(sampleFor("move", "touch", t.identifier, t.clientX, t.clientY, t.target))) ev.preventDefault();
  };
  const onTouchEnd = (ev: TouchEvent) => {
    const t = ev.changedTouches[0];
    const id = t ? t.identifier : view.gesture?.touchId;
    if (id === null || id === undefined) return;
    feed(sampleFor("up", "touch", id, t?.clientX ?? 0, t?.clientY ?? 0, t?.target ?? null));
  };
  const onTouchCancel = (ev: TouchEvent) => {
    const t = ev.changedTouches[0];
    const id = t ? t.identifier : view.gesture?.touchId;
    if (id === null || id === undefined) return;
    feed(sampleFor("cancel", "touch", id, t?.clientX ?? 0, t?.clientY ?? 0, t?.target ?? null));
  };

  /** Resolves an event target to a rendered board tile and its cell index. */
  const tileFromEvent = (target: EventTarget | null): { el: HTMLElement; index: number } | null => {
    if (!(target instanceof Element)) return null;
    const el = target.closest<HTMLElement>("#board .tile");
    if (!el || !root.contains(el)) return null;
    const parent = el.parentElement;
    if (!parent) return null;
    const index = Array.prototype.indexOf.call(parent.children, el);
    if (index < 0) return null;
    return { el, index };
  };

  /** Keyboard operation on the focused tile: Enter/Space append, Backspace
   *  removes the last tile, Escape clears the whole trace, arrows move focus
   *  without replacing Tab. Keyboard activation is handled on keydown, so
   *  keyboard activation itself never needs pointer-click suppression. */
  const onKeyDown = (ev: KeyboardEvent) => {
    if (!mayBegin()) return;
    const target = ev.target;
    if (
      target instanceof HTMLElement &&
      (target.isContentEditable || target.closest("input, select, textarea"))
    ) {
      return;
    }
    const tile = tileFromEvent(target);
    if (tile) {
      const arrow =
        ev.key === "ArrowLeft" || ev.key === "ArrowRight" || ev.key === "ArrowUp" || ev.key === "ArrowDown"
          ? ev.key
          : null;
      if (arrow) {
        ev.preventDefault();
        if (view.gesture) return;
        const row = Math.floor(tile.index / 4);
        const col = tile.index % 4;
        const nextRow =
          arrow === "ArrowUp" ? Math.max(0, row - 1) : arrow === "ArrowDown" ? Math.min(3, row + 1) : row;
        const nextCol =
          arrow === "ArrowLeft" ? Math.max(0, col - 1) : arrow === "ArrowRight" ? Math.min(3, col + 1) : col;
        const nextIndex = nextRow * 4 + nextCol;
        if (nextIndex !== tile.index) {
          const next = tile.el.parentElement?.children[nextIndex];
          if (next instanceof HTMLElement) next.focus();
        }
        return;
      }
      if (ev.key === "Enter" || ev.key === " " || ev.key === "Spacebar") {
        ev.preventDefault();
        if (view.gesture) return;
        if (view.appendKeyboardTile(tile.index)) paint();
        return;
      }
    }
    if (ev.key === "Backspace" || ev.key === "Escape") {
      if (view.gesture || view.keyboardTrace.length === 0) return;
      ev.preventDefault();
      if (ev.key === "Backspace") view.removeLastKeyboardTile();
      else view.clearKeyboardTrace();
      paint();
    }
  };

  /** Pointer and touch clicks carry a click count (and may carry a
   *  pointerType); keyboard, `.click()` and AT-synthesized activation carry
   *  detail 0. Only pointer/touch-originated clicks are suppressed. */
  const isPointerClick = (ev: MouseEvent): boolean => {
    const pointerType = (ev as MouseEvent & { pointerType?: string }).pointerType;
    return ev.detail > 0 || (pointerType !== undefined && pointerType !== "");
  };

  /** Assistive-technology and programmatic click activation on a playable
   *  tile appends through the same trace rules as Enter/Space; pointer/touch
   *  clicks are suppressed so a drag or tap never also feeds this path. */
  const onClick = (ev: MouseEvent) => {
    if (!mayBegin() || view.gesture) return;
    if (isPointerClick(ev)) return;
    const tile = tileFromEvent(ev.target);
    if (!tile || !(tile.el instanceof HTMLButtonElement)) return;
    ev.preventDefault();
    if (view.appendKeyboardTile(tile.index)) paint();
  };

  /** Resolves an event target to one of the Game's stable-id controls. */
  const controlFromEvent = (target: EventTarget | null): HTMLElement | null => {
    if (!(target instanceof Element)) return null;
    const el = target.closest<HTMLElement>(FOCUS_CONTROLS);
    if (!el || !root.contains(el)) return null;
    return el;
  };

  /** Records the focused tile and control so a same-key Game rebuild can
   *  return focus to the same board index or control id; moving focus
   *  elsewhere clears the memory. Only the playable Game screen is tracked. */
  const onFocusIn = (ev: FocusEvent) => {
    if (store.phase !== "playing") {
      focusedItem = null;
      return;
    }
    const tile = tileFromEvent(ev.target);
    if (tile && tile.el instanceof HTMLButtonElement) {
      focusedItem = { key: screenKey(), kind: "tile", cell: tile.index };
      return;
    }
    const control = controlFromEvent(ev.target);
    if (control) {
      focusedItem = { key: screenKey(), kind: "control", id: control.id };
      return;
    }
    focusedItem = null;
  };
  const onFocusOut = (ev: FocusEvent) => {
    if (focusedItem && ev.relatedTarget instanceof Element) focusedItem = null;
  };

  root.addEventListener("pointerdown", onPointerDown);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointercancel", onPointerCancel);
  document.addEventListener("touchstart", onTouchStart, { passive: false });
  document.addEventListener("touchmove", onTouchMove, { passive: false });
  document.addEventListener("touchend", onTouchEnd);
  document.addEventListener("touchcancel", onTouchCancel);
  root.addEventListener("keydown", onKeyDown);
  root.addEventListener("click", onClick);
  root.addEventListener("focusin", onFocusIn);
  root.addEventListener("focusout", onFocusOut);

  /**
   * How far (px) inside every edge of a tile a movement sample must land to
   * count as a clear hit. `measureBoardGap` reads it from the board's
   * computed gap (the `--board-gap` token) when the board renders: a sample
   * in that gap, or clipping a tile's edge or corner, rounds unpredictably to
   * whichever neighbour the browser's sub-pixel arithmetic picks, so it must
   * not move the trace. The gap stays well below half a cell, so a genuinely
   * crossed tile still offers clear ground.
   */
  function clearHit(tile: number, x: number, y: number): boolean {
    const el = root.querySelector("#board")?.children[tile];
    if (!el) return false;
    const box = el.getBoundingClientRect();
    return !(
      x - box.left < clearHitMargin ||
      box.right - x < clearHitMargin ||
      y - box.top < clearHitMargin ||
      box.bottom - y < clearHitMargin
    );
  }

  /** Ends the trace: painting restores the idle hint and, on a real release
   *  during play, the traced string crosses the boundary as `submit-word`. A
   *  choice tile on the path also carries its second reading, so the server
   *  can accept either valid word (ADR-0027). The trace state is already
   *  cleared, so the paint goes idle. */
  function submitTrace(trace: number[]): void {
    paint();
    const { word, alternate } = traceReadings(trace);
    if (word && store.phase === "playing") {
      // A new submit is the action that addresses the previous rejection, so
      // the old verdict leaves at once (the shell's submit callback clears it).
      opts.submit(word, alternate);
    }
  }

  /** Submits the current keyboard trace through the same readings and
   *  either/or handling as drag, then clears the selection. */
  function submitKeyboard(): void {
    if (!mayBegin()) return;
    const trace = [...view.keyboardTrace];
    if (trace.length === 0) return;
    view.clearKeyboardTrace();
    submitTrace(trace);
  }

  /** The string the trace shows and the optional second reading a choice
   *  tile offers. The trace holds grid cells, so the rotation maps a cell
   *  back to its server board index before reading the tile — the submitted
   *  word is always exactly what the tiles under the finger spell (issue
   *  #151). A board has at most one special, so there is at most one
   *  either/or tile to vary. */
  function traceReadings(trace: readonly number[]): { word: string; alternate?: string } {
    const board = store.round?.board ?? [];
    let word = "";
    let alternate = "";
    let varied = false;
    for (const cell of trace) {
      const variants = tileStrings(board[serverBoardIndex(cell, view.boardRotation)] ?? "");
      const first = variants[0] ?? "";
      word += first;
      const second = variants[1];
      if (!varied && second !== undefined) {
        alternate += second;
        varied = true;
      } else {
        alternate += first;
      }
    }
    return varied ? { word, alternate } : { word };
  }

  /** The primary reading the trace line shows. */
  function traceWord(trace: readonly number[]): string {
    return traceReadings(trace).word;
  }

  /** Point → tile resolution, the same for mouse and finger. Real browsers
   *  answer with `elementFromPoint` (events retarget under touch, so the
   *  event target is not the current tile); the target is only a fallback. */
  function hitTileIndex(x: number, y: number, target: EventTarget | null): number {
    if (!store.round) return -1;
    const board = root.querySelector("#board");
    if (!board) return -1;
    let el: Element | null = document.elementFromPoint(x, y);
    el = el ? el.closest(".tile") : null;
    if (!el && target instanceof Element) el = target.closest(".tile");
    if (!el || !board.contains(el)) return -1;
    const parent = el.parentElement;
    if (!parent) return -1;
    return Array.prototype.indexOf.call(parent.children, el);
  }

  /** Restores focus to the same tile or control after a same-key Game
   *  rebuild; a different screen/round, a focus moved elsewhere, or a target
   *  that is gone or unavailable in the new state gets normal browser focus
   *  behaviour. */
  function restoreFocus(board: HTMLElement): void {
    if (!focusedItem) return;
    const item = focusedItem;
    if (store.phase !== "playing" || item.key !== screenKey()) {
      focusedItem = null;
      return;
    }
    const active = document.activeElement;
    const detached =
      active === null || active === document.body || active === document.documentElement || active === root;
    if (!detached) return;
    let target: HTMLElement | null = null;
    if (item.kind === "tile") {
      const tile = board.children[item.cell];
      if (tile instanceof HTMLButtonElement) target = tile;
    } else {
      const control = root.querySelector<HTMLElement>(`#${item.id}`);
      if (control instanceof HTMLButtonElement && !control.disabled) target = control;
    }
    if (target) {
      target.focus();
      return;
    }
    focusedItem = null;
  }

  /** Paints the active trace onto the live DOM: `.sel` and `aria-pressed`
   *  on selected tiles, the would-be word (or the idle hint) in the trace
   *  line. A drag's live trace takes precedence over keyboard selection. */
  function paint(): void {
    const trace = view.gesture?.trace ?? view.keyboardTrace;
    const board = root.querySelector<HTMLElement>("#board");
    if (board) {
      for (let i = 0; i < board.children.length; i += 1) {
        const el = board.children[i]!;
        const selected = trace.includes(i);
        el.classList.toggle("sel", selected);
        if (el instanceof HTMLButtonElement) el.setAttribute("aria-pressed", String(selected));
      }
    }
    const el = root.querySelector<HTMLElement>("#trace");
    if (el) {
      if (trace.length > 0) {
        el.classList.remove("hint");
        el.textContent = displayWord(traceWord(trace));
      } else {
        el.classList.add("hint");
        el.textContent = TRACE_HINT;
      }
    }
    const submit = root.querySelector<HTMLButtonElement>("#submit-word-btn");
    if (submit) submit.disabled = trace.length === 0;
    if (board && board !== paintedBoard) {
      paintedBoard = board;
      restoreFocus(board);
    }
  }

  return {
    setHitMargin(px) {
      clearHitMargin = px;
    },
    paint,
    submitKeyboard,
    stop() {
      root.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointercancel", onPointerCancel);
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", onTouchCancel);
      root.removeEventListener("keydown", onKeyDown);
      root.removeEventListener("click", onClick);
      root.removeEventListener("focusin", onFocusIn);
      root.removeEventListener("focusout", onFocusOut);
    },
  };
}

/** A pointer event's `pointerType` (`lib.dom` types it as a plain string). */
function pointerKind(ev: PointerEvent): PointerKind {
  return ev.pointerType === "touch" || ev.pointerType === "pen" ? ev.pointerType : "mouse";
}

/** What a same-key Game rebuild remembers: a board tile by stable index or
 *  a Game control by stable id, scoped to the screen key it was focused on. */
type FocusedItem = { key: string; kind: "tile"; cell: number } | { key: string; kind: "control"; id: string };
