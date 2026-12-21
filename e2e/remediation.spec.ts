import type { Page } from "@playwright/test";
import {
  ROOM_CODE,
  intermissionSnapshot,
  lobbySnapshot,
  playingSnapshot,
  roundStarted,
  seat,
  wordAccepted,
} from "../packages/client/tests/fixtures.js";
import { BOARD_DRAG } from "./scenarios.js";
import { DESKTOP, FIXED_NOW, PHONE_SMALL, expect, openPage, openScene, test } from "./support.js";

/**
 * The game-screen interface remediation (#351): keyboard and screen-reader
 * play, contrast and focus tokens, zoom/reflow and typography guarantees,
 * asserted in the production client.
 */

function gameScene(board: readonly string[] = BOARD_DRAG, nickname = "Lena") {
  return {
    entry: { mode: "create" as const, nickname },
    greeting: [
      playingSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname,
        role: "player",
        board,
        deadline: FIXED_NOW + 100_000,
        players: [seat({ seatId: 1, nickname })],
      }),
    ],
  };
}

async function overflowWidth(page: Page): Promise<{ document: number; viewport: number }> {
  return page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
}

test("board keyboard formation, editing, submission and focus restoration", async ({ page }) => {
  const wire = await openScene(page, { viewport: DESKTOP, skin: "standard", scene: gameScene() });

  const board = page.locator("#board");
  await expect(board).toHaveAttribute("role", "group");
  await expect(board).toHaveAttribute("aria-label", "Spielfeld");
  await expect(board).toHaveAttribute("aria-describedby", "board-keyboard-help");
  await expect(page.locator("#board-keyboard-help")).toHaveClass(/visually-hidden/);
  await expect(page.locator("#board-keyboard-help")).toHaveText(
    "Wähle Felder mit Tab oder den Pfeiltasten und füge sie mit Eingabetaste oder Leertaste hinzu. Mit Rücktaste entfernst du das letzte Feld, mit Escape die ganze Auswahl und mit Wort einreichen gibst du das Wort ab."
  );
  const tiles = page.locator("#board .tile");
  await expect(tiles).toHaveCount(16);
  for (const tile of await tiles.all()) {
    await expect(tile).toHaveJSProperty("tagName", "BUTTON");
    expect(await tile.getAttribute("title")).toBeNull();
  }
  await expect(page.locator("#countdown")).toHaveAttribute("role", "timer");
  await expect(page.locator("#countdown")).toHaveAttribute("aria-label", "Verbleibende Zeit: 1:40");
  const score = page.locator("#round-score");
  await expect(score.locator(".timer-score-value")).toHaveText("0 P");
  await expect(score.locator(".timer-score-value")).toHaveAttribute("aria-hidden", "true");
  await expect(score.locator(".timer-score-label")).toHaveText("Punkte in dieser Runde: 0 Punkte");
  await expect(score).not.toHaveAttribute("aria-label");
  await expect(page.locator("#found .chip.none")).toHaveText("Noch keine Wörter.");
  await expect(page.locator("#submit-word-btn")).toBeDisabled();

  // Enter appends h; Space appends the adjacent a; Enter appends u.
  await tiles.nth(0).focus();
  await page.keyboard.press("Enter");
  await expect(tiles.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#trace")).toHaveText("h");
  await expect(page.locator("#submit-word-btn")).toBeEnabled();
  await page.keyboard.press("ArrowRight");
  await expect(tiles.nth(1)).toBeFocused();
  await page.keyboard.press("Space");
  await expect(page.locator("#trace")).toHaveText("ha");
  await tiles.nth(2).press("Enter");
  await expect(page.locator("#trace")).toHaveText("hau");

  // Backspace removes only the last tile; Escape clears the whole trace.
  await tiles.nth(2).press("Backspace");
  await expect(page.locator("#trace")).toHaveText("ha");
  await expect(tiles.nth(2)).toHaveAttribute("aria-pressed", "false");
  await expect(tiles.nth(1)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator("#trace")).toHaveText("Wische oder wähle Felder, um ein Wort zu bilden.");
  await expect(page.locator("#submit-word-btn")).toBeDisabled();
  await expect(tiles.nth(0)).toHaveAttribute("aria-pressed", "false");
  await expect(tiles.nth(1)).toHaveAttribute("aria-pressed", "false");

  // AT-synthesized click activation builds the trace; a pointer-originated
  // click (detail 1) changes nothing.
  await tiles.nth(0).evaluate((el) => (el as HTMLButtonElement).click());
  await tiles.nth(1).evaluate((el) => (el as HTMLButtonElement).click());
  await tiles.nth(2).evaluate((el) => (el as HTMLButtonElement).click());
  await expect(page.locator("#trace")).toHaveText("hau");
  await expect(page.locator("#submit-word-btn")).toBeEnabled();
  const sentBefore = wire.received.length;
  await tiles.nth(3).dispatchEvent("click", { detail: 1 });
  await expect(page.locator("#trace")).toHaveText("hau");
  expect(wire.received.slice(sentBefore)).toEqual([]);

  await page.locator("#submit-word-btn").click();
  await expect
    .poll(() => wire.received.find((m) => m.type === "submit-word"))
    .toMatchObject({ type: "submit-word", word: "hau" });
  await expect(page.locator("#trace")).toHaveText("Wische oder wähle Felder, um ein Wort zu bilden.");
  await expect(page.locator("#submit-word-btn")).toBeDisabled();

  // A same-key structural rebuild keeps focus on the same tile.
  await tiles.nth(2).focus();
  wire.send({
    type: "player-joined",
    player: seat({ seatId: 2, nickname: "Ben" }),
  });
  await expect(page.locator("#board .tile").nth(2)).toBeFocused();
});

test("round score exposes accessible text, not the visible P abbreviation, in the AX tree", async ({
  page,
}) => {
  const wire = await openScene(page, { viewport: DESKTOP, skin: "standard", scene: gameScene() });
  const score = page.locator("#round-score");

  await expect(score.locator(".timer-score-value")).toHaveText("0 P");
  await expect(score.locator(".timer-score-value")).toHaveAttribute("aria-hidden", "true");
  await expect(score.locator(".timer-score-label")).toHaveText("Punkte in dieser Runde: 0 Punkte");
  await expect(page.locator("#timer")).toMatchAriaSnapshot(`
    - 'timer /Verbleibende Zeit: 1:40/'
    - text: 'Punkte in dieser Runde: 0 Punkte'
  `);
  expect(await page.locator("#timer").ariaSnapshot()).not.toMatch(/\b\d+ P\b/);

  wire.send(wordAccepted("hau", 5));
  await expect(score.locator(".timer-score-value")).toHaveText("5 P");
  await expect(score.locator(".timer-score-label")).toHaveText("Punkte in dieser Runde: 5 Punkte");
  await expect(page.locator("#timer")).toMatchAriaSnapshot(`
    - 'timer /Verbleibende Zeit: 1:40/'
    - text: 'Punkte in dieser Runde: 5 Punkte'
  `);
  expect(await page.locator("#timer").ariaSnapshot()).not.toMatch(/\b\d+ P\b/);
});

test("restores focus to the same board tile or control across same-key rebuilds", async ({ page }) => {
  const wire = await openScene(page, { viewport: DESKTOP, skin: "standard", scene: gameScene() });
  const tiles = page.locator("#board .tile");

  // An invalid-word error is a same-key structural rebuild too.
  await tiles.nth(2).focus();
  wire.send({ type: "error", code: "invalid-word" });
  await expect(page.locator("#notice-error")).toHaveText(
    "Kein gültiges Wort. Versuche es mit einem anderen."
  );
  await expect(tiles.nth(2)).toBeFocused();

  await page.locator("#board-rotation").focus();
  wire.send({ type: "player-joined", player: seat({ seatId: 2, nickname: "Ben" }) });
  await expect(page.locator("#board-rotation")).toBeFocused();

  await page.locator("#leave-btn").focus();
  wire.send({ type: "error", code: "word-duplicate" });
  await expect(page.locator("#leave-btn")).toBeFocused();

  // A live trace keeps Wort einreichen enabled across the error rebuild, so
  // its focus survives alongside the selection.
  await tiles.nth(0).focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(page.locator("#trace")).toHaveText("ha");
  await page.locator("#submit-word-btn").focus();
  wire.send({ type: "error", code: "invalid-word" });
  await expect(page.locator("#submit-word-btn")).toBeEnabled();
  await expect(page.locator("#submit-word-btn")).toBeFocused();
  await expect(page.locator("#trace")).toHaveText("ha");

  // A new round is a different screen and gets normal focus behaviour.
  wire.send(roundStarted(BOARD_DRAG, 2, FIXED_NOW + 100_000));
  await expect(page.locator("#screen h1")).toHaveText("Runde 2");
  await expect(page.locator("#submit-word-btn")).not.toBeFocused();
});

test("zoom is allowed and the board reflows at 320 px with 200% text", async ({ page }) => {
  const wire = await openScene(page, {
    viewport: PHONE_SMALL,
    skin: "standard",
    scene: gameScene(BOARD_DRAG, "Thomas-Maximilian-Anna-Sophie"),
  });
  const viewport = await page.locator('meta[name="viewport"]').getAttribute("content");
  expect(viewport).toBe("width=device-width, initial-scale=1.0, viewport-fit=cover");
  await expect(page.locator("#board")).toHaveCSS("touch-action", "pinch-zoom");

  wire.send(wordAccepted("donaudampfschifffahrtsgesellschaft", 42));
  await expect(page.locator("#found .chip.find")).toHaveCount(1);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });

  const overflow = await overflowWidth(page);
  expect(overflow.document).toBeLessThanOrEqual(overflow.viewport);

  // No tile's letters escape its cell at 200% text.
  const escaped = await page.locator("#board .tile").evaluateAll((tiles) =>
    tiles.flatMap((tile) => {
      const text = tile.firstChild;
      if (!text) return [];
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      const cell = tile.getBoundingClientRect();
      return box.left >= cell.left - 0.5 && box.right <= cell.right + 0.5 ? [] : ["tile"];
    })
  );
  expect(escaped).toEqual([]);
});

for (const skin of ["standard", "arcade"] as const) {
  test(`empty Deine Wörter state wraps within the panel at 320 px and 200% text · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, {
      viewport: { width: 320, height: 640 },
      skin,
      scene: gameScene(),
    });
    await expect(page.locator("#found .chip.none")).toHaveText("Noch keine Wörter.");
    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });

    await expect(page.locator(".area-found")).toMatchAriaSnapshot(`
      - heading "Deine Wörter" [level=2]
      - list:
        - listitem: Noch keine Wörter.
    `);

    const layout = await page.evaluate(() => {
      const item = document.querySelector<HTMLElement>("#found .chip.none")!;
      const panel = item.closest(".area-found")!;
      const range = document.createRange();
      range.selectNodeContents(item);
      const itemBox = item.getBoundingClientRect();
      const panelBox = panel.getBoundingClientRect();
      const style = getComputedStyle(item);
      return {
        documentWidth: document.documentElement.scrollWidth,
        viewportWidth: window.innerWidth,
        itemLeft: itemBox.left,
        itemRight: itemBox.right,
        panelLeft: panelBox.left,
        panelRight: panelBox.right,
        itemClientWidth: item.clientWidth,
        itemScrollWidth: item.scrollWidth,
        textLines: range.getClientRects().length,
        whiteSpace: style.whiteSpace,
        overflowWrap: style.overflowWrap,
      };
    });
    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.itemLeft).toBeGreaterThanOrEqual(layout.panelLeft - 0.5);
    expect(layout.itemRight).toBeLessThanOrEqual(layout.panelRight + 0.5);
    expect(layout.itemScrollWidth).toBeLessThanOrEqual(layout.itemClientWidth + 1);
    expect(layout.whiteSpace).toBe("normal");
    expect(layout.overflowWrap).toBe("anywhere");
    expect(layout.textLines).toBeGreaterThanOrEqual(2);
  });
}

for (const skin of ["standard", "arcade"] as const) {
  test(`shared token roles and focus ring contrast · ${skin}`, async ({ page }) => {
    await openPage(page, { viewport: DESKTOP, skin });
    await page.keyboard.press("Tab");
    const focus = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement!);
      return { width: style.outlineWidth, style: style.outlineStyle, color: style.outlineColor };
    });
    expect(focus.style).toBe("solid");
    expect(focus.width).toBe("3px");

    const result = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      const token = (name: string) => style.getPropertyValue(name).trim();
      const parse = (value: string): [number, number, number, number] => {
        if (value.startsWith("#")) {
          let hex = value.slice(1);
          if (hex.length === 3 || hex.length === 4) {
            hex = [...hex].map((c) => c + c).join("");
          }
          return [
            Number.parseInt(hex.slice(0, 2), 16),
            Number.parseInt(hex.slice(2, 4), 16),
            Number.parseInt(hex.slice(4, 6), 16),
            hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1,
          ];
        }
        const m = value.match(/rgba?\(([^)]+)\)/);
        const parts = (m?.[1] ?? "0,0,0,1").split(",").map((n) => Number.parseFloat(n.trim()));
        return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
      };
      const blend = (fg: [number, number, number, number], bg: [number, number, number, number]) => {
        const a = fg[3];
        return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1] as [
          number,
          number,
          number,
          number,
        ];
      };
      const lum = (rgb: [number, number, number, number]) => {
        const [r, g, b] = rgb.slice(0, 3).map((c) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        }) as [number, number, number];
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const contrast = (a: [number, number, number, number], b: [number, number, number, number]) => {
        const [l1, l2] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number];
        return (l1! + 0.05) / (l2! + 0.05);
      };
      const panel = parse(token("--panel"));
      const surface = parse(token("--surface"));
      const inset = parse(token("--panel-inset"));
      const controlBorder = parse(token("--control-border"));
      const focusRing = parse(token("--focus-ring"));
      const soft = blend(parse(token("--accent-soft")), panel);
      const softInk = parse(token("--accent-soft-ink"));
      return {
        borderPanel: contrast(controlBorder, panel),
        borderSurface: contrast(controlBorder, surface),
        borderInset: contrast(controlBorder, inset),
        focusPanel: contrast(focusRing, panel),
        focusSurface: contrast(focusRing, surface),
        softInk: contrast(softInk, soft),
        focusRing: token("--focus-ring"),
        glowAlpha: parse(token("--glow"))[3],
      };
    });
    expect(result.borderPanel).toBeGreaterThanOrEqual(3);
    expect(result.borderSurface).toBeGreaterThanOrEqual(3);
    expect(result.borderInset).toBeGreaterThanOrEqual(3);
    expect(result.focusPanel).toBeGreaterThanOrEqual(3);
    expect(result.focusSurface).toBeGreaterThanOrEqual(3);
    expect(result.softInk).toBeGreaterThanOrEqual(4.5);
    expect(result.focusRing.startsWith("#")).toBe(true);
    expect(result.glowAlpha).toBeLessThan(1);
    expect(result.glowAlpha).toBeGreaterThan(0);
    expect(focus.color).toBe(skin === "standard" ? "rgb(37, 99, 235)" : "rgb(34, 211, 238)");
  });
}

test("shared typography roles use literal values and scores are tabular", async ({ page }) => {
  await openPage(page, { viewport: DESKTOP, skin: "standard" });
  const styles = await page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const h1 = getComputedStyle(document.querySelector("h1")!);
    const ratio = (el: Element) => {
      const s = getComputedStyle(el);
      return Number.parseFloat(s.lineHeight) / Number.parseFloat(s.fontSize);
    };
    return {
      bodyRatio: Number.parseFloat(body.lineHeight) / Number.parseFloat(body.fontSize),
      headingRatio: ratio(document.querySelector("h1")!),
      h1Size: h1.fontSize,
    };
  });
  expect(styles.bodyRatio).toBeCloseTo(1.5, 2);
  expect(styles.headingRatio).toBeCloseTo(1.2, 2);

  const wire = await openScene(page, {
    viewport: DESKTOP,
    skin: "standard",
    scene: gameScene(),
  });
  wire.send(wordAccepted("hau", 5));
  await expect(page.locator("#found .chip.find")).toHaveCount(1);
  await expect(page.locator("#players .chip .score")).toHaveCount(1);

  const chipStyles = await page.evaluate(() => {
    const chip = document.querySelector(".chip")!;
    const score = document.querySelector(".chip .score")!;
    const badge = document.querySelector(".chip .badge")!;
    const scoreStyle = getComputedStyle(score);
    const badgeStyle = getComputedStyle(badge);
    const chipStyle = getComputedStyle(chip);
    return {
      chipRatio: Number.parseFloat(chipStyle.lineHeight) / Number.parseFloat(chipStyle.fontSize),
      badgeSize: Number.parseFloat(badgeStyle.fontSize),
      badgeTracking: Number.parseFloat(badgeStyle.letterSpacing) / Number.parseFloat(badgeStyle.fontSize),
      numeric: scoreStyle.fontVariantNumeric,
    };
  });
  expect(chipStyles.chipRatio).toBeCloseTo(1.2, 2);
  expect(chipStyles.badgeSize).toBeGreaterThanOrEqual(12);
  expect(chipStyles.badgeTracking).toBeCloseTo(0.05, 2);
  expect(chipStyles.numeric).toContain("tabular-nums");
});

test("long nicknames wrap inside lobby chips at 320 px and 200% text", async ({ page }) => {
  const longName = "Thomas-Maximilian-Anna-Sophie";
  await openScene(page, {
    viewport: { width: 320, height: 640 },
    skin: "standard",
    scene: {
      entry: { mode: "create", nickname: longName },
      greeting: [
        lobbySnapshot({
          code: ROOM_CODE,
          nickname: longName,
          players: [
            seat({ seatId: 1, nickname: longName }),
            seat({ seatId: 2, nickname: "Anne-Sophie Charlotte", connected: false }),
          ],
        }),
      ],
    },
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const overflow = await overflowWidth(page);
  expect(overflow.document).toBeLessThanOrEqual(overflow.viewport);
});

test("long words and standings chips wrap in the pause at 320 px and 200% text", async ({ page }) => {
  const longName = "Thomas-Maximilian-Anna-Sophie";
  const longWord = "donaudampfschifffahrtsgesellschaft";
  await openScene(page, {
    viewport: { width: 320, height: 640 },
    skin: "standard",
    scene: {
      entry: { mode: "create", nickname: longName },
      greeting: [
        intermissionSnapshot({
          code: ROOM_CODE,
          selfSeatId: 1,
          nickname: longName,
          hostSeatId: 1,
          board: BOARD_DRAG,
          reveal: {
            groups: [{ length: longWord.length, words: [{ word: longWord, points: 42, foundBy: [1] }] }],
          },
          players: [
            seat({ seatId: 1, nickname: longName, cumulativeScore: 128 }),
            seat({ seatId: 2, nickname: "Anne-Sophie Charlotte", cumulativeScore: 96, connected: false }),
          ],
        }),
      ],
    },
  });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  const overflow = await overflowWidth(page);
  expect(overflow.document).toBeLessThanOrEqual(overflow.viewport);
});
