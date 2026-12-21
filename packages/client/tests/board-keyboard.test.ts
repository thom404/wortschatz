// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  BOARD,
  COPY,
  NO_WORDS,
  ROOM_CODE,
  driveToRoundOne,
  mountHarness,
  playerJoined,
  playingSnapshot,
  roundEnded,
  roundStarted,
  seat,
  synthesizePointerDrag,
  tick,
  tileEls,
  type Mounted,
} from "./harness.js";

/** The game-screen remediation's keyboard, screen-reader, copy and static
 *  board contracts (#351), asserted through the mounted real app. */

let app: Mounted | null = null;

beforeEach(() => {
  window.history.pushState({}, "", "/");
  app = mountHarness();
});

afterEach(() => {
  app?.unmount();
  app = null;
});

function press(target: Element, key: string): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

function traceText(): string {
  return app!.root.querySelector("#trace")!.textContent ?? "";
}

describe("board keyboard and screen-reader interaction (#344)", () => {
  it("renders playable tiles as native buttons inside a described Spielfeld group", () => {
    driveToRoundOne(app!);
    const board = app!.root.querySelector<HTMLElement>("#board")!;
    expect(board.getAttribute("role")).toBe("group");
    expect(board.getAttribute("aria-label")).toBe("Spielfeld");
    expect(board.getAttribute("aria-describedby")).toBe("board-keyboard-help");
    const help = app!.root.querySelector<HTMLElement>("#board-keyboard-help")!;
    expect(help.classList.contains("visually-hidden")).toBe(true);
    expect(help.textContent).toBe(COPY.game.keyboardHelp);

    const tiles = tileEls(app!.root);
    expect(tiles).toHaveLength(16);
    for (const tile of tiles) {
      expect(tile.tagName).toBe("BUTTON");
      expect(tile.getAttribute("type")).toBe("button");
      expect(tile.hasAttribute("title")).toBe(false);
      expect(tile.getAttribute("aria-pressed")).toBe("false");
      expect(tile.getAttribute("aria-label")).toMatch(/, \d+ (Punkt|Punkte)$/);
      expect(tile.querySelector(".pts")!.getAttribute("aria-hidden")).toBe("true");
    }
    expect(tiles[0]!.getAttribute("aria-label")).toBe("H, 1 Punkt");
  });

  it("appends with Enter/Space under 8-way adjacency and no-reuse, edits with Backspace/Escape and announces state", () => {
    driveToRoundOne(app!);
    const tiles = tileEls(app!.root);
    const trace = app!.root.querySelector("#trace")!;
    expect(trace.getAttribute("aria-live")).toBe("polite");

    // H → A → T: adjacent, valid append.
    press(tiles[0]!, "Enter");
    expect(traceText()).toBe("H");
    expect(tiles[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(tiles[0]!.classList.contains("sel")).toBe(true);

    press(tiles[1]!, " ");
    expect(traceText()).toBe("HA");
    expect(tiles[1]!.getAttribute("aria-pressed")).toBe("true");

    // A non-adjacent tile is a no-op, and a reused tile is a no-op.
    press(tiles[3]!, "Enter");
    expect(traceText()).toBe("HA");
    expect(tiles[3]!.getAttribute("aria-pressed")).toBe("false");
    press(tiles[0]!, "Enter");
    expect(traceText()).toBe("HA");

    press(tiles[4]!, "Enter");
    expect(traceText()).toBe("HAT");
    expect(tiles[4]!.getAttribute("aria-pressed")).toBe("true");

    // Backspace removes only the last tile.
    press(tiles[4]!, "Backspace");
    expect(traceText()).toBe("HA");
    expect(tiles[4]!.getAttribute("aria-pressed")).toBe("false");
    expect(tiles[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(tiles[1]!.getAttribute("aria-pressed")).toBe("true");

    // Escape clears the entire trace.
    press(tiles[1]!, "Escape");
    expect(traceText()).toBe(COPY.game.traceHint);
    for (const tile of tiles) {
      expect(tile.getAttribute("aria-pressed")).toBe("false");
      expect(tile.classList.contains("sel")).toBe(false);
    }

    press(tiles[0]!, "Enter");
    expect(traceText()).toBe("H");
    press(tiles[0]!, "Backspace");
    expect(traceText()).toBe(COPY.game.traceHint);
    expect(tiles[0]!.getAttribute("aria-pressed")).toBe("false");
  });

  it("moves focus between tiles with arrow keys without replacing Tab order", () => {
    driveToRoundOne(app!);
    const tiles = tileEls(app!.root);
    tiles[0]!.focus();
    expect(document.activeElement).toBe(tiles[0]);

    press(tiles[0]!, "ArrowRight");
    expect(document.activeElement).toBe(tiles[1]);
    press(tiles[1]!, "ArrowDown");
    expect(document.activeElement).toBe(tiles[5]);
    press(tiles[5]!, "ArrowLeft");
    expect(document.activeElement).toBe(tiles[4]);
    press(tiles[4]!, "ArrowUp");
    expect(document.activeElement).toBe(tiles[0]);
    // All tiles stay in the natural tab order (no roving tabindex).
    expect(tiles.every((tile) => !tile.hasAttribute("tabindex"))).toBe(true);
  });

  it("enables Wort einreichen only for a non-empty trace and submits via either/or readings", () => {
    driveToRoundOne(app!);
    const submit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    expect(submit.textContent).toBe(COPY.game.submit);
    expect(submit.tagName).toBe("BUTTON");
    expect(submit.disabled).toBe(true);
    submit.click();
    expect(app!.conn().sentTypes()).toEqual(["create-room", "start-round"]);

    const CHOICE = ["H", "A/E", "T", "S", "E", "N", "D", "R", "I", "M", "L", "B", "K", "G", "O", "C"];
    app!.conn().feed(roundStarted(CHOICE, 2));
    const liveSubmit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    const tiles = tileEls(app!.root);
    press(tiles[0]!, "Enter");
    expect(liveSubmit.disabled).toBe(false);
    press(tiles[1]!, "Enter");
    press(tiles[2]!, "Enter");
    expect(traceText()).toBe("HAT");

    liveSubmit.click();
    expect(app!.conn().sent().at(-1)).toEqual({
      type: "submit-word",
      word: "HAT",
      alternate: "HET",
      reqId: 3,
    });
    expect(traceText()).toBe(COPY.game.traceHint);
    expect(liveSubmit.disabled).toBe(true);
    expect(tileEls(app!.root).every((tile) => tile.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it("appends AT-synthesized tile clicks while pointer-originated clicks are suppressed and drag still submits once", () => {
    driveToRoundOne(app!);
    const tiles = tileEls(app!.root);
    // Keyboard, programmatic `.click()` and AT activation arrive with detail 0.
    tiles[0]!.click();
    expect(traceText()).toBe("H");
    expect(tiles[0]!.getAttribute("aria-pressed")).toBe("true");
    expect(app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!.disabled).toBe(false);

    // A pointer-originated click (non-zero click count) changes nothing.
    tiles[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 }));
    expect(traceText()).toBe("H");
    expect(tiles[1]!.getAttribute("aria-pressed")).toBe("false");

    synthesizePointerDrag([tiles[0]!, tiles[1]!, tiles[4]!], "mouse");
    expect(app!.conn().sent().at(-1)).toEqual({ type: "submit-word", word: "HAT", reqId: 3 });
    expect(
      app!
        .conn()
        .sent()
        .filter((m) => m.type === "submit-word")
    ).toHaveLength(1);
    expect(traceText()).toBe(COPY.game.traceHint);
  });

  it("restores focus to the same tile across a same-key rebuild including an error, but not on a new round", () => {
    driveToRoundOne(app!);
    const before = tileEls(app!.root);
    before[2]!.focus();
    expect(document.activeElement).toBe(before[2]);

    app!.conn().feed(playerJoined(2, "Ben"));
    const after = tileEls(app!.root);
    expect(document.activeElement).toBe(after[2]);

    // An error is a structural same-key rebuild too: the tile keeps focus.
    app!.conn().feed({ type: "error", code: "invalid-word" });
    const afterError = tileEls(app!.root);
    expect(document.activeElement).toBe(afterError[2]);
    expect(app!.root.querySelector("#notice-error")!.textContent).toBe(COPY.errors.invalidWord);

    app!.conn().feed(roundStarted(BOARD, 2));
    const nextRound = tileEls(app!.root);
    expect(document.activeElement).not.toBe(nextRound[2]);
  });

  it("restores focus to Game controls across same-key rebuilds and drops it on a new round", () => {
    driveToRoundOne(app!);
    // A trace makes Wort einreichen focusable; an error afterwards rebuilds
    // the screen while preserving the trace.
    press(tileEls(app!.root)[0]!, "Enter");
    const submit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    expect(submit.disabled).toBe(false);
    submit.focus();
    app!.conn().feed({ type: "error", code: "invalid-word" });
    const nextSubmit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    expect(nextSubmit).not.toBe(submit);
    expect(nextSubmit.disabled).toBe(false);
    expect(document.activeElement).toBe(nextSubmit);
    expect(traceText()).toBe("H");

    const rotation = app!.root.querySelector<HTMLButtonElement>("#board-rotation")!;
    rotation.focus();
    app!.conn().feed(playerJoined(2, "Ben"));
    const nextRotation = app!.root.querySelector<HTMLButtonElement>("#board-rotation")!;
    expect(nextRotation).not.toBe(rotation);
    expect(document.activeElement).toBe(nextRotation);

    const leave = app!.root.querySelector<HTMLButtonElement>("#leave-btn")!;
    leave.focus();
    app!.conn().feed({ type: "error", code: "word-duplicate" });
    const nextLeave = app!.root.querySelector<HTMLButtonElement>("#leave-btn")!;
    expect(nextLeave).not.toBe(leave);
    expect(document.activeElement).toBe(nextLeave);

    nextRotation.focus();
    app!.conn().feed(roundStarted(BOARD, 2));
    const nextRoundRotation = app!.root.querySelector<HTMLButtonElement>("#board-rotation")!;
    expect(document.activeElement).not.toBe(nextRoundRotation);
  });

  it("does not restore focus outside Game controls or controls gone in the new state", () => {
    driveToRoundOne(app!);
    const screen = app!.root.querySelector<HTMLElement>("#screen")!;
    const rotation = app!.root.querySelector<HTMLButtonElement>("#board-rotation")!;
    rotation.focus();
    // Focus moved to an element outside the board/controls: forget the
    // previous target, so the rebuild leaves normal focus behaviour.
    const other = document.createElement("button");
    other.type = "button";
    screen.append(other);
    other.focus();
    app!.conn().feed(playerJoined(2, "Ben"));
    expect(document.activeElement).not.toBe(app!.root.querySelector("#board-rotation"));

    // A same-key rebuild into spectator mode removes the playable controls.
    press(tileEls(app!.root)[0]!, "Enter");
    const submit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    submit.focus();
    app!.conn().feed(
      playingSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname: "Lena",
        role: "spectator",
        board: BOARD,
      })
    );
    expect(app!.root.querySelector("#submit-word-btn")).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it("does not restore focus into a different screen even when a control id remains", () => {
    driveToRoundOne(app!);
    const leave = app!.root.querySelector<HTMLButtonElement>("#leave-btn")!;
    leave.focus();
    app!.conn().feed(roundEnded(1, NO_WORDS));
    const intermissionLeave = app!.root.querySelector<HTMLButtonElement>("#leave-btn")!;
    expect(intermissionLeave).not.toBe(leave);
    expect(document.activeElement).not.toBe(intermissionLeave);
  });

  it("keeps intermission and spectator boards static with no playable controls", () => {
    driveToRoundOne(app!);
    app!.conn().feed(roundEnded(1, NO_WORDS));
    expect(tileEls(app!.root)).toHaveLength(16);
    expect(app!.root.querySelectorAll("#board button")).toHaveLength(0);
    expect(app!.root.querySelector("#submit-word-btn")).toBeNull();
    expect(app!.root.querySelector("#board")!.hasAttribute("aria-describedby")).toBe(false);
    expect(app!.root.querySelector("#board-keyboard-help")).toBeNull();

    app!.unmount();
    app = mountHarness();
    app!.root.querySelector<HTMLInputElement>("#jn-code")!.value = ROOM_CODE;
    app!.root.querySelector<HTMLInputElement>("#jn-nick")!.value = "Ben";
    app!.root.querySelector<HTMLButtonElement>("#jn-btn")!.click();
    app!.conn().feed(
      playingSnapshot({
        code: ROOM_CODE,
        selfSeatId: 2,
        nickname: "Ben",
        role: "spectator",
        board: BOARD,
        players: [
          seat({ seatId: 1, nickname: "Lena" }),
          seat({ seatId: 2, nickname: "Ben", role: "spectator" }),
        ],
      })
    );
    expect(tileEls(app!.root)).toHaveLength(16);
    expect(app!.root.querySelectorAll("#board button")).toHaveLength(0);
    expect(app!.root.querySelector("#submit-word-btn")).toBeNull();
    expect(app!.root.querySelector("#trace")).toBeNull();
  });
});

describe("game-screen copy and accessible labels (#348)", () => {
  it("labels the countdown as a timer and exposes the round score as separate accessible text", () => {
    driveToRoundOne(app!);
    const countdown = app!.root.querySelector<HTMLElement>("#countdown")!;
    expect(countdown.getAttribute("role")).toBe("timer");
    expect(countdown.getAttribute("aria-label")).toBe(COPY.game.countdownLabel("2:00"));

    const score = app!.root.querySelector<HTMLElement>("#round-score")!;
    const visible = score.querySelector<HTMLElement>(".timer-score-value")!;
    const label = score.querySelector<HTMLElement>(".timer-score-label")!;
    expect(score.getAttribute("aria-label")).toBeNull();
    expect(score.getAttribute("role")).toBeNull();
    expect(score.getAttribute("aria-live")).toBeNull();
    expect(visible.getAttribute("aria-hidden")).toBe("true");
    expect(visible.textContent).toBe("0 P");
    expect(label.textContent).toBe(COPY.game.roundScoreLabel(0));

    app!.conn().feed(tick(99_000));
    expect(app!.root.querySelector("#countdown")!.getAttribute("aria-label")).toBe(
      COPY.game.countdownLabel("1:39")
    );
    app!.conn().feed({ type: "word-accepted", word: "HAU", points: 5 });
    expect(app!.root.querySelector("#round-score .timer-score-value")!.textContent).toBe("5 P");
    expect(app!.root.querySelector("#round-score .timer-score-label")!.textContent).toBe(
      COPY.game.roundScoreLabel(5)
    );
  });

  it("uses the recovery copy for invalid-word and word-duplicate everywhere", () => {
    driveToRoundOne(app!);
    app!.conn().feed({ type: "error", code: "invalid-word" });
    expect(app!.root.querySelector("#notice-error")!.textContent).toBe(
      "Kein gültiges Wort. Versuche es mit einem anderen."
    );
    app!.conn().feed({ type: "error", code: "word-duplicate" });
    expect(app!.root.querySelector("#notice-error")!.textContent).toBe(
      "Das Wort hast du schon. Versuche es mit einem anderen."
    );
  });

  it("shows Noch keine Wörter. in the empty found-word list", () => {
    driveToRoundOne(app!);
    expect(app!.root.querySelector("#found .chip.none")!.textContent).toBe("Noch keine Wörter.");
  });

  it("teaches rotation to touch users in the Spielanleitung", () => {
    expect(app!.root.querySelector("#menu-rules")!.textContent).toContain(
      "Mit dem Pfeil unter dem Spielfeld drehst du das Spielfeld in 90°-Schritten."
    );
  });
});
