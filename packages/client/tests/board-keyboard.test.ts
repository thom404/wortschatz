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
  it("renders playable tiles as native buttons inside a named Spielfeld group", () => {
    driveToRoundOne(app!);
    const board = app!.root.querySelector<HTMLElement>("#board")!;
    expect(board.getAttribute("role")).toBe("group");
    expect(board.getAttribute("aria-label")).toBe("Spielfeld");

    const tiles = tileEls(app!.root);
    expect(tiles).toHaveLength(16);
    for (const tile of tiles) {
      expect(tile.tagName).toBe("BUTTON");
      expect(tile.getAttribute("type")).toBe("button");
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

    // Backspace removes the last tile; Escape removes the next one.
    press(tiles[4]!, "Backspace");
    expect(traceText()).toBe("HA");
    expect(tiles[4]!.getAttribute("aria-pressed")).toBe("false");
    press(tiles[1]!, "Escape");
    expect(traceText()).toBe("H");
    expect(tiles[1]!.getAttribute("aria-pressed")).toBe("false");
    press(tiles[0]!, "Backspace");
    expect(traceText()).toBe(COPY.game.traceHint);
    expect(tiles[0]!.getAttribute("aria-pressed")).toBe("false");
    expect(tiles[0]!.classList.contains("sel")).toBe(false);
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

  it("submits the keyboard trace from the visible Wort einreichen button with either/or readings, then clears it", () => {
    driveToRoundOne(app!);
    const submit = app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!;
    expect(submit.textContent).toBe(COPY.game.submit);
    expect(submit.tagName).toBe("BUTTON");

    const CHOICE = ["H", "A/E", "T", "S", "E", "N", "D", "R", "I", "M", "L", "B", "K", "G", "O", "C"];
    app!.conn().feed(roundStarted(CHOICE, 2));
    const tiles = tileEls(app!.root);
    press(tiles[0]!, "Enter");
    press(tiles[1]!, "Enter");
    press(tiles[2]!, "Enter");
    expect(traceText()).toBe("HAT");

    app!.root.querySelector<HTMLButtonElement>("#submit-word-btn")!.click();
    expect(app!.conn().sent().at(-1)).toEqual({
      type: "submit-word",
      word: "HAT",
      alternate: "HET",
      reqId: 3,
    });
    expect(traceText()).toBe(COPY.game.traceHint);
    expect(tileEls(app!.root).every((tile) => tile.getAttribute("aria-pressed") === "false")).toBe(true);
  });

  it("pointer clicks on tiles neither append nor submit, while drag still submits once", () => {
    driveToRoundOne(app!);
    const tiles = tileEls(app!.root);
    tiles[0]!.click();
    tiles[1]!.click();
    expect(traceText()).toBe(COPY.game.traceHint);
    expect(app!.conn().sentTypes()).toEqual(["create-room", "start-round"]);

    synthesizePointerDrag([tiles[0]!, tiles[1]!, tiles[4]!], "mouse");
    expect(app!.conn().sent().at(-1)).toEqual({ type: "submit-word", word: "HAT", reqId: 3 });
    expect(
      app!
        .conn()
        .sent()
        .filter((m) => m.type === "submit-word")
    ).toHaveLength(1);
  });

  it("restores focus to the same tile across a same-key rebuild but not on a new round", () => {
    driveToRoundOne(app!);
    const before = tileEls(app!.root);
    before[2]!.focus();
    expect(document.activeElement).toBe(before[2]);

    app!.conn().feed(playerJoined(2, "Ben"));
    const after = tileEls(app!.root);
    expect(document.activeElement).toBe(after[2]);

    app!.conn().feed(roundStarted(BOARD, 2));
    const nextRound = tileEls(app!.root);
    expect(document.activeElement).not.toBe(nextRound[2]);
  });

  it("keeps intermission and spectator boards static with no playable controls", () => {
    driveToRoundOne(app!);
    app!.conn().feed(roundEnded(1, NO_WORDS));
    expect(tileEls(app!.root)).toHaveLength(16);
    expect(app!.root.querySelectorAll("#board button")).toHaveLength(0);
    expect(app!.root.querySelector("#submit-word-btn")).toBeNull();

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
  it("labels the countdown as a timer and the round score without a live role", () => {
    driveToRoundOne(app!);
    const countdown = app!.root.querySelector<HTMLElement>("#countdown")!;
    expect(countdown.getAttribute("role")).toBe("timer");
    expect(countdown.getAttribute("aria-label")).toBe(COPY.game.countdownLabel("2:00"));

    const score = app!.root.querySelector<HTMLElement>("#round-score")!;
    expect(score.textContent).toBe("0 P");
    expect(score.getAttribute("aria-label")).toBe(COPY.game.roundScoreLabel(0));
    expect(score.getAttribute("role")).toBeNull();
    expect(score.getAttribute("aria-live")).toBeNull();

    app!.conn().feed(tick(99_000));
    expect(app!.root.querySelector("#countdown")!.getAttribute("aria-label")).toBe(
      COPY.game.countdownLabel("1:39")
    );
    app!.conn().feed({ type: "word-accepted", word: "HAU", points: 5 });
    expect(app!.root.querySelector("#round-score")!.textContent).toBe("5 P");
    expect(app!.root.querySelector("#round-score")!.getAttribute("aria-label")).toBe(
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
