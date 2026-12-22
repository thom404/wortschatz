import type { Page } from "@playwright/test";
import { ROOM_CODE, playingSnapshot, seat, type Scene } from "../packages/client/tests/fixtures.js";
import { BOARD_DIGRAM } from "./scenarios.js";
import {
  DESKTOP,
  FIXED_NOW,
  PHONE_SMALL,
  expect,
  openScene,
  test,
  type SkinId,
  type Viewport,
} from "./support.js";

/**
 * The board type scale belongs to the viewport and the board surface, never to
 * the tile mix (ADR-0002 amendments #242, #346). At one viewport and text
 * scale a singles-only board, an either/or board and a board with a 3-letter
 * digram render at the same size, and every tile's letters and corner value
 * stay legible inside their own cell. The assertions read computed layout in
 * the production client: happy-dom cannot prove this invariant.
 */

/** A plain singles-only board. */
const BOARD_SINGLES = [
  "h",
  "a",
  "u",
  "s",
  "e",
  "n",
  "d",
  "r",
  "t",
  "i",
  "m",
  "l",
  "g",
  "o",
  "c",
  "k",
] as const;

/** The same surface with one either/or tile, whose slash must not resize it. */
const BOARD_EITHER = [
  "a/s",
  "a",
  "u",
  "s",
  "e",
  "n",
  "d",
  "r",
  "t",
  "i",
  "m",
  "l",
  "g",
  "o",
  "c",
  "k",
] as const;

/** The #346 verification matrix: narrow 320 px, small phone and desktop. */
const MATRIX_VIEWPORTS: readonly Viewport[] = [{ width: 320, height: 640 }, PHONE_SMALL, DESKTOP];

const TEXT_SCALES = [100, 200] as const;

function playingScene(board: readonly string[]): Scene {
  return {
    entry: { mode: "create", nickname: "Lena" },
    greeting: [snapshotFor(board)],
  };
}

function snapshotFor(board: readonly string[]) {
  return playingSnapshot({
    code: ROOM_CODE,
    selfSeatId: 1,
    nickname: "Lena",
    role: "player",
    board,
    deadline: FIXED_NOW + 100_000,
    players: [seat({ seatId: 1, nickname: "Lena" })],
  });
}

interface BoardLayout {
  rootFontSize: number;
  boardFontSize: number;
  ptsFontSize: number;
  tileFontSizes: number[];
  ptsFontSizes: number[];
  containerWidth: number;
  gap: number;
  boardLeft: number;
  boardRight: number;
  viewportWidth: number;
  escapedLetters: string[];
  escapedPoints: string[];
  overlappingPoints: string[];
}

/**
 * Measures the computed board scale against its size container and every
 * tile's geometry in one pass. The container is the `.board-frame` content
 * box (`100cqi`); the cell is what remains after three gaps.
 */
async function boardLayout(page: Page): Promise<BoardLayout> {
  return page.locator("#board").evaluate((board) => {
    const frame = board.closest<HTMLElement>(".board-frame");
    if (!frame) throw new Error("the board has no size container");
    const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const boardStyle = getComputedStyle(board);
    const boardFontSize = Number.parseFloat(boardStyle.fontSize);
    const gap = Number.parseFloat(boardStyle.columnGap || boardStyle.gap);
    const frameStyle = getComputedStyle(frame);
    const containerWidth =
      frame.getBoundingClientRect().width -
      Number.parseFloat(frameStyle.borderLeftWidth) -
      Number.parseFloat(frameStyle.borderRightWidth) -
      Number.parseFloat(frameStyle.paddingLeft) -
      Number.parseFloat(frameStyle.paddingRight);
    const boardBox = board.getBoundingClientRect();
    const tolerance = 0.5;
    const tileFontSizes: number[] = [];
    const ptsFontSizes: number[] = [];
    const escapedLetters: string[] = [];
    const escapedPoints: string[] = [];
    const overlappingPoints: string[] = [];

    /** A line box includes leading; the visible glyph box is the font box. */
    const visibleBox = (box: DOMRect, fontSize: number) => {
      const inset = Math.max(0, (box.height - fontSize) / 2);
      return { left: box.left, right: box.right, top: box.top + inset, bottom: box.bottom - inset };
    };

    for (const tile of Array.from(board.querySelectorAll<HTMLElement>(".tile"))) {
      const label = (tile.textContent ?? "").trim() || "tile";
      const style = getComputedStyle(tile);
      const tileFontSize = Number.parseFloat(style.fontSize);
      tileFontSizes.push(tileFontSize);
      const tileBox = tile.getBoundingClientRect();
      const contentLeft =
        tileBox.left + Number.parseFloat(style.borderLeftWidth) + Number.parseFloat(style.paddingLeft);
      const contentRight =
        tileBox.right - Number.parseFloat(style.borderRightWidth) - Number.parseFloat(style.paddingRight);
      const contentTop =
        tileBox.top + Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.paddingTop);
      const contentBottom =
        tileBox.bottom - Number.parseFloat(style.borderBottomWidth) - Number.parseFloat(style.paddingBottom);

      const text = tile.firstChild;
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      const textBox = range.getBoundingClientRect();
      const lettersInside =
        textBox.left >= contentLeft - tolerance &&
        textBox.right <= contentRight + tolerance &&
        textBox.top >= contentTop - tolerance &&
        textBox.bottom <= contentBottom + tolerance;
      if (!lettersInside) escapedLetters.push(label);

      const pts = tile.querySelector<HTMLElement>(".pts");
      if (!pts) continue;
      const ptsStyle = getComputedStyle(pts);
      const ptsFontSize = Number.parseFloat(ptsStyle.fontSize);
      ptsFontSizes.push(ptsFontSize);
      const ptsBox = pts.getBoundingClientRect();
      const pointsInside =
        ptsBox.left >= contentLeft - tolerance &&
        ptsBox.right <= contentRight + tolerance &&
        ptsBox.top >= contentTop - tolerance &&
        ptsBox.bottom <= contentBottom + tolerance;
      if (!pointsInside) escapedPoints.push(label);

      const letters = visibleBox(textBox, tileFontSize);
      const points = visibleBox(ptsBox, ptsFontSize);
      const overlap =
        letters.left < points.right &&
        letters.right > points.left &&
        letters.top < points.bottom &&
        letters.bottom > points.top;
      if (overlap) overlappingPoints.push(label);
    }

    const firstPts = board.querySelector<HTMLElement>(".tile .pts");
    return {
      rootFontSize,
      boardFontSize,
      ptsFontSize: firstPts ? Number.parseFloat(getComputedStyle(firstPts).fontSize) : 0,
      tileFontSizes,
      ptsFontSizes,
      containerWidth,
      gap,
      boardLeft: boardBox.left,
      boardRight: boardBox.right,
      viewportWidth: window.innerWidth,
      escapedLetters,
      escapedPoints,
      overlappingPoints,
    };
  });
}

function expectedBoardFont(layout: BoardLayout): number {
  const cell = (layout.containerWidth - 3 * layout.gap) / 4;
  return Math.min(1.35 * layout.rootFontSize, 0.38 * cell);
}

function expectedPointsFont(layout: BoardLayout): number {
  const cell = (layout.containerWidth - 3 * layout.gap) / 4;
  return Math.min(0.6 * layout.rootFontSize, 0.18 * cell);
}

async function expectBoardGeometry(
  page: Page,
  context: string,
  opts: { textScale: number }
): Promise<number> {
  const layout = await boardLayout(page);
  const expectedSize = expectedBoardFont(layout);
  const expectedPtsSize = expectedPointsFont(layout);

  expect(layout.boardFontSize, `${context}: container-derived board scale`).toBeCloseTo(expectedSize, 1);
  expect(layout.boardFontSize, `${context}: never exceeds 1.35rem`).toBeLessThanOrEqual(
    1.35 * layout.rootFontSize + 0.05
  );
  if (opts.textScale === 100) {
    expect(layout.boardFontSize, `${context}: 100% text keeps 1.35rem`).toBeCloseTo(
      1.35 * layout.rootFontSize,
      1
    );
  }
  expect(
    layout.tileFontSizes.every((size) => Math.abs(size - layout.boardFontSize) < 0.01),
    `${context}: every tile inherits the single board scale`
  ).toBe(true);
  expect(layout.ptsFontSize, `${context}: container-derived points scale`).toBeCloseTo(expectedPtsSize, 1);
  expect(
    layout.ptsFontSizes.every((size) => Math.abs(size - expectedPtsSize) < 0.01),
    `${context}: every corner value uses the points scale`
  ).toBe(true);
  expect(layout.escapedLetters, `${context}: letters stay inside their cells`).toEqual([]);
  expect(layout.escapedPoints, `${context}: corner values stay inside their cells`).toEqual([]);
  expect(layout.overlappingPoints, `${context}: letters do not overlap their corner values`).toEqual([]);
  expect(layout.boardLeft, `${context}: board left edge inside viewport`).toBeGreaterThanOrEqual(-0.5);
  expect(layout.boardRight, `${context}: board right edge inside viewport`).toBeLessThanOrEqual(
    layout.viewportWidth + 0.5
  );
  return layout.boardFontSize;
}

for (const viewport of MATRIX_VIEWPORTS) {
  for (const textScale of TEXT_SCALES) {
    for (const skin of ["standard", "arcade"] as const satisfies readonly SkinId[]) {
      test(`board typography matrix · ${skin} · ${viewport.width}×${viewport.height} · ${textScale}% text`, async ({
        page,
      }) => {
        const wire = await openScene(page, {
          viewport,
          skin,
          scene: playingScene(BOARD_SINGLES),
        });
        await expect(page.locator("#board .tile")).toHaveCount(16);
        await page.evaluate((scale) => {
          document.documentElement.style.fontSize = `${scale}%`;
        }, textScale);

        const context = `${skin} ${viewport.width}×${viewport.height} ${textScale}%`;
        const singlesSize = await expectBoardGeometry(page, `${context} singles`, { textScale });

        const shapes = [
          { label: "either-or", board: BOARD_EITHER, firstTile: "a/s" },
          { label: "digram", board: BOARD_DIGRAM, firstTile: "sch" },
        ] as const;

        for (const shape of shapes) {
          wire.send(snapshotFor(shape.board));
          await expect(page.locator("#board .tile").first()).toContainText(shape.firstTile);

          const shapeSize = await expectBoardGeometry(page, `${context} ${shape.label}`, {
            textScale,
          });
          expect(shapeSize, `${context}: ${shape.label} keeps the singles size`).toBeCloseTo(singlesSize, 1);

          // Rotation is arrangement-only: the repaint must not restore a
          // content-derived scale (ADR-0002 amendments #151 and #242).
          const beforeRotation = await page.locator("#board").getAttribute("data-rotation");
          await page.locator("#board-rotation").click();
          await expect(page.locator("#board")).not.toHaveAttribute("data-rotation", beforeRotation ?? "");
          const rotatedSize = await expectBoardGeometry(page, `${context} ${shape.label} rotated`, {
            textScale,
          });
          expect(rotatedSize, `${context}: rotated ${shape.label} keeps the singles size`).toBeCloseTo(
            singlesSize,
            1
          );
        }
      });
    }
  }
}
