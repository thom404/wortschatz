import type { Page } from "@playwright/test";
import {
  ROOM_CODE,
  intermissionSnapshot,
  lobbySnapshot,
  playingSnapshot,
  roundStarted,
  seat,
  wordAccepted,
  type Scene,
} from "../packages/client/tests/fixtures.js";
import { BOARD_DRAG } from "./scenarios.js";
import {
  DESKTOP,
  FIXED_NOW,
  PHONE_SMALL,
  expect,
  openPage,
  openScene,
  test,
  type SkinId,
} from "./support.js";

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

const LONG_NICKNAMES = [
  "Maximilian-Alexander-Mai",
  "Anne-Sophie-Hohensteiner",
  "Friedrich-Wilhelm-Rother",
  "Charlotte-Maria-Bergmann",
] as const;

const LONG_WORD = "donaudampfschifffahrtsgesellschaft";

/** #350 intermission scene: session standings plus reveal finder chips. */
function sessionTypographyScene(): Scene {
  const players = [
    seat({ seatId: 1, nickname: "Lena", cumulativeScore: 66 }),
    seat({ seatId: 2, nickname: "Jonas", cumulativeScore: 54 }),
    seat({ seatId: 3, nickname: "Aylin", cumulativeScore: 30, connected: false }),
  ];
  return {
    entry: { mode: "create", nickname: "Lena" },
    greeting: [
      intermissionSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname: "Lena",
        hostSeatId: 1,
        board: BOARD_DRAG,
        reveal: {
          groups: [
            {
              length: 3,
              words: [
                { word: "hau", points: 5, foundBy: [1] },
                { word: "ast", points: 3, foundBy: [2] },
              ],
            },
          ],
        },
        players,
      }),
      {
        type: "score-update",
        roundNumber: 1,
        scores: [
          { seatId: 1, nickname: "Lena", roundScore: 24, cumulativeScore: 66 },
          { seatId: 2, nickname: "Jonas", roundScore: 18, cumulativeScore: 54 },
          { seatId: 3, nickname: "Aylin", roundScore: 12, cumulativeScore: 30 },
        ],
      },
    ],
  };
}

/** #350 crowding: long names, host/spectator badges, a three-digit round
 *  score and a long found-word chip in the narrow 200% text layout. */
function crowdedGameScene(): Scene {
  const players = [
    seat({ seatId: 1, nickname: LONG_NICKNAMES[0], cumulativeScore: 128 }),
    seat({ seatId: 2, nickname: LONG_NICKNAMES[1], cumulativeScore: 96 }),
    seat({ seatId: 3, nickname: LONG_NICKNAMES[2], cumulativeScore: 84, connected: false }),
    seat({ seatId: 4, nickname: LONG_NICKNAMES[3], role: "spectator", cumulativeScore: 0 }),
  ];
  return {
    entry: { mode: "create", nickname: LONG_NICKNAMES[0] },
    greeting: [
      playingSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname: LONG_NICKNAMES[0],
        role: "player",
        board: BOARD_DRAG,
        deadline: FIXED_NOW + 100_000,
        players,
      }),
      {
        type: "score-update",
        roundNumber: 1,
        scores: [
          { seatId: 1, nickname: LONG_NICKNAMES[0], roundScore: 128, cumulativeScore: 128 },
          { seatId: 2, nickname: LONG_NICKNAMES[1], roundScore: 96, cumulativeScore: 96 },
          { seatId: 3, nickname: LONG_NICKNAMES[2], roundScore: 84, cumulativeScore: 84 },
          { seatId: 4, nickname: LONG_NICKNAMES[3], roundScore: 0, cumulativeScore: 0 },
        ],
      },
      wordAccepted(LONG_WORD, 42),
    ],
  };
}

async function overflowWidth(page: Page): Promise<{ document: number; viewport: number }> {
  return page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
}

type Rgba = [number, number, number, number];

function parseColor(value: string): Rgba {
  const trimmed = value.trim();
  if (trimmed.startsWith("#")) {
    let hex = trimmed.slice(1);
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
  const match = trimmed.match(/rgba?\(([^)]+)\)/);
  const parts = (match?.[1] ?? "0,0,0,1").split(",").map((n) => Number.parseFloat(n.trim()));
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
}

function blendColor(fg: Rgba, bg: Rgba): Rgba {
  const alpha = fg[3];
  return [
    fg[0] * alpha + bg[0] * (1 - alpha),
    fg[1] * alpha + bg[1] * (1 - alpha),
    fg[2] * alpha + bg[2] * (1 - alpha),
    1,
  ];
}

function luminance(rgb: Rgba): number {
  const [r, g, b] = rgb.slice(0, 3).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: Rgba, b: Rgba): number {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

function rgbString(color: Rgba): string {
  return `rgb(${color[0]}, ${color[1]}, ${color[2]})`;
}

const FOCUS_RING_RGB: Record<SkinId, string> = {
  standard: "rgb(37, 99, 235)",
  arcade: "rgb(34, 211, 238)",
};

async function tabTo(page: Page, selector: string): Promise<void> {
  for (let step = 0; step < 100; step += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, selector);
    if (focused) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

async function expectFocusRing(page: Page, selector: string, skin: SkinId): Promise<void> {
  const focus = await page.evaluate((sel) => {
    const element = document.querySelector<HTMLElement>(sel);
    if (!element) throw new Error(`missing ${sel}`);
    if (document.activeElement !== element) throw new Error(`${sel} does not have focus`);
    const style = getComputedStyle(element);
    let ancestor = element.parentElement;
    let surface = "";
    while (ancestor && !surface) {
      const bg = getComputedStyle(ancestor).backgroundColor;
      if (bg && bg !== "transparent" && bg !== "rgba(0, 0, 0, 0)") {
        const alpha = bg.startsWith("rgba(") ? Number.parseFloat(bg.slice(bg.lastIndexOf(",") + 1, -1)) : 1;
        if (alpha > 0) surface = bg;
      }
      ancestor = ancestor.parentElement;
    }
    return {
      focusVisible: element.matches(":focus-visible"),
      width: style.outlineWidth,
      style: style.outlineStyle,
      color: style.outlineColor,
      offset: style.outlineOffset,
      surface,
    };
  }, selector);
  expect(focus.focusVisible, `${selector} matches :focus-visible`).toBe(true);
  expect(focus.width, `${selector} outline width`).toBe("3px");
  expect(focus.style, `${selector} outline style`).toBe("solid");
  expect(focus.offset, `${selector} outline offset`).toBe("0px");
  expect(focus.color, `${selector} outline colour`).toBe(FOCUS_RING_RGB[skin]);
  expect(focus.surface, `${selector} adjacent surface`).not.toBe("");
  expect(
    contrastRatio(parseColor(focus.color), parseColor(focus.surface)),
    `${selector} focus ring contrast against ${focus.surface}`
  ).toBeGreaterThanOrEqual(3);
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
    viewport: { width: 320, height: 640 },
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
    const tokens = await page.evaluate(() => {
      const style = getComputedStyle(document.body);
      const token = (name: string) => style.getPropertyValue(name).trim();
      return {
        panel: token("--panel"),
        surface: token("--surface"),
        inset: token("--panel-inset"),
        controlBorder: token("--control-border"),
        focusRing: token("--focus-ring"),
        focusRingSpread: token("--focus-ring-spread"),
        soft: token("--accent-soft"),
        softInk: token("--accent-soft-ink"),
        glow: token("--glow"),
      };
    });
    const panel = parseColor(tokens.panel);
    const surface = parseColor(tokens.surface);
    const inset = parseColor(tokens.inset);
    const controlBorder = parseColor(tokens.controlBorder);
    const focusRing = parseColor(tokens.focusRing);
    const soft = blendColor(parseColor(tokens.soft), panel);
    const softInk = parseColor(tokens.softInk);
    expect(contrastRatio(controlBorder, panel), "control border on panel").toBeGreaterThanOrEqual(3);
    expect(contrastRatio(controlBorder, surface), "control border on surface").toBeGreaterThanOrEqual(3);
    expect(contrastRatio(controlBorder, inset), "control border on inset").toBeGreaterThanOrEqual(3);
    expect(contrastRatio(focusRing, panel), "focus ring on panel").toBeGreaterThanOrEqual(3);
    expect(contrastRatio(focusRing, surface), "focus ring on surface").toBeGreaterThanOrEqual(3);
    expect(contrastRatio(softInk, soft), "accent-soft ink on soft wash").toBeGreaterThanOrEqual(4.5);
    expect(tokens.focusRing.startsWith("#")).toBe(true);
    expect(tokens.focusRingSpread).toBe("3px");
    expect(parseColor(tokens.glow)[3]).toBeLessThan(1);
    expect(parseColor(tokens.glow)[3]).toBeGreaterThan(0);

    await page.keyboard.press("Tab");
    await expect(page.locator("#create-btn")).toBeFocused();
    await expectFocusRing(page, "#create-btn", skin);
  });

  test(`actually focused controls show the 3 px ring over their adjacent surface · ${skin}`, async ({
    page,
  }) => {
    await openPage(page, { viewport: DESKTOP, skin });

    // Primary button on Home, focused through Tab.
    await page.keyboard.press("Tab");
    await expect(page.locator("#create-btn")).toBeFocused();
    await expectFocusRing(page, "#create-btn", skin);

    // Icon-only button and the keyboard-opened Menü panel.
    await tabTo(page, "#menu-trigger");
    await expect(page.locator("#menu-trigger")).toBeFocused();
    await expectFocusRing(page, "#menu-trigger", skin);
    await page.keyboard.press("Enter");
    await expect(page.locator("#menu-panel")).toBeFocused();
    await expectFocusRing(page, "#menu-panel", skin);

    // Disclosure toggle button, expanded sources link, menu link and select.
    await page.keyboard.press("Tab");
    await expect(page.locator("#menu-panel .menu-toggle").first()).toBeFocused();
    await expectFocusRing(page, "#menu-panel .menu-toggle", skin);
    await tabTo(page, '#menu-panel .menu-toggle[aria-controls="menu-sources"]');
    await page.keyboard.press("Enter");
    await tabTo(page, "#menu-sources a");
    await expect(page.locator("#menu-sources a")).toBeFocused();
    await expectFocusRing(page, "#menu-sources a", skin);
    await page.keyboard.press("Tab");
    await expect(page.locator(".menu-link")).toBeFocused();
    await expectFocusRing(page, ".menu-link", skin);
    await page.keyboard.press("Tab");
    await expect(page.locator("#skin-select")).toBeFocused();
    await expectFocusRing(page, "#skin-select", skin);

    // Close the Menü, enter Create, and check its input and both buttons.
    await page.keyboard.press("Escape");
    await expect(page.locator("#menu-trigger")).toBeFocused();
    await page.locator("#create-btn").click();
    await expect(page.locator("#mk-nick")).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(page.locator("#mk-nick")).toBeFocused();
    await expectFocusRing(page, "#mk-nick", skin);
    await page.keyboard.press("Tab");
    await expect(page.locator("#mk-btn")).toBeFocused();
    await expectFocusRing(page, "#mk-btn", skin);
    await page.keyboard.press("Tab");
    await expect(page.locator("#back-btn")).toBeFocused();
    await expectFocusRing(page, "#back-btn", skin);
  });

  test(`game tile focus and the self-chip halo use the settled token roles · ${skin}`, async ({ page }) => {
    await openScene(page, { viewport: DESKTOP, skin, scene: gameScene() });
    await expect(page.locator("#board .tile")).toHaveCount(16);

    await tabTo(page, "#board .tile");
    await expect(page.locator("#board .tile").first()).toBeFocused();
    await expectFocusRing(page, "#board .tile", skin);

    const applied = await page.evaluate(() => {
      const style = (selector: string) => getComputedStyle(document.querySelector(selector)!);
      const probe = document.createElement("span");
      probe.style.backgroundColor = "var(--glow)";
      document.body.append(probe);
      const glow = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return {
        controlBorder: style("body").getPropertyValue("--control-border").trim(),
        accentSoftInk: style("body").getPropertyValue("--accent-soft-ink").trim(),
        haloSpread: style("body").getPropertyValue("--halo-spread").trim(),
        tileBorder: style("#board .tile").borderTopColor,
        leaveBorder: style("#leave-btn").borderTopColor,
        rotationBorder: style("#board-rotation").borderTopColor,
        hostColor: style("#players .badge.host").color,
        hostBackground: style("#players .badge.host").backgroundColor,
        panelColor: style(".panel.area-score").backgroundColor,
        selfHalo: style("#players .chip.me").boxShadow,
        glow,
      };
    });
    const controlBorder = rgbString(parseColor(applied.controlBorder));
    expect(applied.tileBorder).toBe(controlBorder);
    expect(applied.leaveBorder).toBe(controlBorder);
    expect(applied.rotationBorder).toBe(controlBorder);

    const softInk = rgbString(parseColor(applied.accentSoftInk));
    expect(applied.hostColor).toBe(softInk);
    const softComposite = blendColor(parseColor(applied.hostBackground), parseColor(applied.panelColor));
    expect(contrastRatio(parseColor(applied.hostColor), softComposite)).toBeGreaterThanOrEqual(4.5);

    expect(applied.haloSpread).toBe("2px");
    expect(parseColor(applied.glow)[3]).toBeLessThan(1);
    expect(applied.selfHalo).toContain(applied.glow);
    expect(applied.selfHalo).toContain("2px");
  });
}

for (const skin of ["standard", "arcade"] as const satisfies readonly SkinId[]) {
  test(`typography roles and micro-label floors · ${skin}`, async ({ page }) => {
    await openPage(page, { viewport: DESKTOP, skin });
    await page.locator("#menu-trigger").click();
    await expect(page.locator("#menu-panel")).toBeVisible();
    await page.locator('#menu-panel .menu-toggle[aria-controls="menu-changelog"]').click();
    await expect(page.locator("#menu-changelog")).toBeVisible();
    await expect(page.locator("#menu-changelog .menu-current")).toHaveText("aktuell");

    const base = await page.evaluate(() => {
      const ratio = (element: Element) => {
        const style = getComputedStyle(element);
        return Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
      };
      const current = document.querySelector<HTMLElement>("#menu-changelog .menu-current")!;
      return {
        bodyRatio: ratio(document.body),
        h1Ratio: ratio(document.querySelector("h1")!),
        h3Ratio: ratio(document.querySelector("#menu-changelog h3")!),
        menuCurrentSize: Number.parseFloat(getComputedStyle(current).fontSize),
      };
    });
    expect(base.bodyRatio, "body leading").toBeCloseTo(1.5, 2);
    expect(base.h1Ratio, "h1 leading").toBeCloseTo(1.2, 2);
    expect(base.h3Ratio, "h3 leading").toBeCloseTo(1.2, 2);
    expect(base.menuCurrentSize, "menu-current micro-text floor").toBeGreaterThanOrEqual(12);

    const wire = await openScene(page, { viewport: DESKTOP, skin, scene: gameScene() });
    await expect(page.locator("#board .tile")).toHaveCount(16);
    wire.send(wordAccepted("hau", 5));
    await expect(page.locator("#found .chip.find")).toHaveCount(1);
    await expect(page.locator("#players .chip .score")).toHaveCount(1);

    const game = await page.evaluate(() => {
      const ratio = (style: CSSStyleDeclaration) =>
        Number.parseFloat(style.lineHeight) / Number.parseFloat(style.fontSize);
      const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
      const style = (selector: string) => getComputedStyle(element(selector));
      const timerDigits = style(".timer-digits");
      const timerScore = style(".timer-score");
      const tooltip = getComputedStyle(element("#board-rotation"), "::after");
      const chip = style(".chip.player");
      const badge = style(".chip .badge");
      const score = style(".chip .score");
      const findChip = style(".chip.find");
      const board = element("#board");
      const frame = board.closest<HTMLElement>(".board-frame")!;
      const frameStyle = getComputedStyle(frame);
      const boardStyle = getComputedStyle(board);
      const containerWidth =
        frame.getBoundingClientRect().width -
        Number.parseFloat(frameStyle.borderLeftWidth) -
        Number.parseFloat(frameStyle.borderRightWidth) -
        Number.parseFloat(frameStyle.paddingLeft) -
        Number.parseFloat(frameStyle.paddingRight);
      const gap = Number.parseFloat(boardStyle.columnGap || boardStyle.gap);
      const cell = (containerWidth - 3 * gap) / 4;
      const rootFontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
      return {
        bodyRatio: ratio(getComputedStyle(document.body)),
        h2Ratio: ratio(style("#screen h2")),
        timerDigitsRatio: ratio(timerDigits),
        timerScoreRatio: ratio(timerScore),
        tooltipRatio: ratio(tooltip),
        timerScoreSize: Number.parseFloat(timerScore.fontSize),
        chipRatio: ratio(chip),
        findChipRatio: ratio(findChip),
        badgeSize: Number.parseFloat(badge.fontSize),
        badgeTracking: Number.parseFloat(badge.letterSpacing) / Number.parseFloat(badge.fontSize),
        rankedScoreNumeric: score.fontVariantNumeric,
        findChipTracking: findChip.letterSpacing,
        expectedTilePts: Math.min(0.6 * rootFontSize, 0.18 * cell),
        tilePts: Number.parseFloat(style(".tile .pts").fontSize),
      };
    });
    expect(game.bodyRatio, "game body leading").toBeCloseTo(1.5, 2);
    expect(game.h2Ratio, "h2 leading").toBeCloseTo(1.2, 2);
    expect(game.timerDigitsRatio, "timer digits leading").toBeCloseTo(1.1, 2);
    expect(game.timerScoreRatio, "timer score leading").toBeCloseTo(1.1, 2);
    expect(game.tooltipRatio, "tooltip leading").toBeCloseTo(1.2, 2);
    expect(game.timerScoreSize, "timer-score micro-text floor").toBeGreaterThanOrEqual(12);
    expect(game.chipRatio, "chip leading").toBeCloseTo(1.2, 2);
    expect(game.findChipRatio, "found-word chip leading").toBeCloseTo(1.2, 2);
    expect(game.badgeSize, "badge micro-text floor").toBeGreaterThanOrEqual(12);
    expect(game.badgeTracking, "uppercase badge tracking").toBeCloseTo(0.05, 2);
    expect(game.rankedScoreNumeric, "ranked score tabular figures").toContain("tabular-nums");
    expect(game.findChipTracking, "found-word tracking unchanged").toBe("normal");
    expect(game.tilePts, "board-corner points scale").toBeCloseTo(game.expectedTilePts, 1);
    expect(game.tilePts, "the micro-text floor does not apply to .tile .pts").toBeLessThan(12);

    await openScene(page, { viewport: DESKTOP, skin, scene: sessionTypographyScene() });
    await expect(page.locator(".rw .fby")).toHaveCount(2);
    await expect(page.locator("#players .chip.session .score")).toHaveCount(6);

    const pause = await page.evaluate(() => {
      const element = (selector: string) => document.querySelector<HTMLElement>(selector)!;
      const style = (selector: string) => getComputedStyle(element(selector));
      const word = style(".rw-word");
      const fby = style(".rw .fby");
      return {
        fbySize: Number.parseFloat(fby.fontSize),
        rwPtsNumeric: style(".rw-pts").fontVariantNumeric,
        rwWordTracking: Number.parseFloat(word.letterSpacing) / Number.parseFloat(word.fontSize),
        sessionScoreNumerics: Array.from(
          document.querySelectorAll<HTMLElement>("#players .chip.session .score")
        ).map((score) => getComputedStyle(score).fontVariantNumeric),
      };
    });
    expect(pause.fbySize, "found-by micro-text floor").toBeGreaterThanOrEqual(12);
    expect(pause.rwPtsNumeric, ".rw-pts stays proportional").toBe("normal");
    expect(pause.rwWordTracking, "uppercase reveal word tracking unchanged").toBeCloseTo(0.02, 2);
    expect(pause.sessionScoreNumerics).toHaveLength(6);
    for (const numeric of pause.sessionScoreNumerics) {
      expect(numeric, "session score tabular figures").toContain("tabular-nums");
    }
  });

  test(`typography stays contained at 320 px / 200% text with long names, badges and timer · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, {
      viewport: { width: 320, height: 640 },
      skin,
      scene: crowdedGameScene(),
    });
    await expect(page.locator("#players .chip.player")).toHaveCount(4);
    await expect(page.locator("#players .badge.host")).toHaveText("Gastgeber");
    await expect(page.locator("#players .badge.spec")).toHaveText("Zuschauer");
    await expect(page.locator("#found .chip.find")).toHaveCount(1);
    await expect(page.locator("#round-score .timer-score-value")).toHaveText("170 P");

    await page.evaluate(() => {
      document.documentElement.style.fontSize = "200%";
    });

    const layout = await page.evaluate(() => {
      const inside = (inner: DOMRect, outer: DOMRect) =>
        inner.left >= outer.left - 0.5 &&
        inner.right <= outer.right + 0.5 &&
        inner.top >= outer.top - 0.5 &&
        inner.bottom <= outer.bottom + 0.5;
      const timer = document.querySelector<HTMLElement>("#timer")!;
      const timerStyle = getComputedStyle(timer);
      const timerBox = timer.getBoundingClientRect();
      const inset = Number.parseFloat(timerStyle.getPropertyValue("--timer-inset"));
      const digits = document.querySelector<HTMLElement>("#countdown")!;
      const score = document.querySelector<HTMLElement>("#round-score")!;
      const digitsBox = digits.getBoundingClientRect();
      const scoreBox = score.getBoundingClientRect();
      const digitsStyle = getComputedStyle(digits);
      const scoreStyle = getComputedStyle(score);
      const chips = Array.from(document.querySelectorAll<HTMLElement>(".chip")).map((chip) => {
        const panel = chip.closest<HTMLElement>(".panel");
        const style = getComputedStyle(chip);
        return {
          label: (chip.textContent ?? "").trim().slice(0, 36),
          insidePanel: panel ? inside(chip.getBoundingClientRect(), panel.getBoundingClientRect()) : false,
          scrollWidth: chip.scrollWidth,
          clientWidth: chip.clientWidth,
          boxSizing: style.boxSizing,
          maxWidth: style.maxWidth,
          flexWrap: style.flexWrap,
          whiteSpace: style.whiteSpace,
        };
      });
      const atoms = Array.from(
        document.querySelectorAll<HTMLElement>(".chip .badge, .chip .score, .chip .score-sep, .chip .conn")
      ).map((atom) => {
        const style = getComputedStyle(atom);
        return {
          className: atom.className,
          whiteSpace: style.whiteSpace,
          flexShrink: style.flexShrink,
          boxes: atom.getClientRects().length,
        };
      });
      return {
        rootFontSize: Number.parseFloat(getComputedStyle(document.documentElement).fontSize),
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        viewportWidth: window.innerWidth,
        timer: {
          width: timerBox.width,
          height: timerBox.height,
          sizeToken: timerStyle.getPropertyValue("--timer-size").trim(),
          insetToken: timerStyle.getPropertyValue("--timer-inset").trim(),
          digitsFontSize: Number.parseFloat(digitsStyle.fontSize),
          scoreFontSize: Number.parseFloat(scoreStyle.fontSize),
          digitsRatio: Number.parseFloat(digitsStyle.lineHeight) / Number.parseFloat(digitsStyle.fontSize),
          scoreRatio: Number.parseFloat(scoreStyle.lineHeight) / Number.parseFloat(scoreStyle.fontSize),
          digitsInside: inside(digitsBox, timerBox),
          scoreInside: inside(scoreBox, timerBox),
          stackInsideDiscHeight:
            digitsBox.top >= timerBox.top + inset - 0.5 && scoreBox.bottom <= timerBox.bottom - inset + 0.5,
          stackOverlap: digitsBox.bottom > scoreBox.top + 0.5,
        },
        chips,
        atoms,
      };
    });

    expect(layout.rootFontSize, "root text at 200%").toBe(32);
    expect(layout.documentWidth, "document scrollWidth").toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.bodyWidth, "body scrollWidth").toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.timer.width, "ring stays 72 px wide").toBe(72);
    expect(layout.timer.height, "ring stays 72 px tall").toBe(72);
    expect(layout.timer.sizeToken).toBe("72px");
    expect(layout.timer.insetToken).toBe("6px");
    expect(layout.timer.digitsFontSize, "timer digits scale with root text").toBeCloseTo(30.4, 1);
    expect(layout.timer.scoreFontSize, "larger score at 200% text").toBeGreaterThanOrEqual(24);
    expect(layout.timer.digitsRatio).toBeCloseTo(1.1, 2);
    expect(layout.timer.scoreRatio).toBeCloseTo(1.1, 2);
    expect(layout.timer.digitsInside, "digits stay inside the ring box").toBe(true);
    expect(layout.timer.scoreInside, "score stays inside the ring box").toBe(true);
    expect(layout.timer.stackInsideDiscHeight, "timer stack fits inside the inner disc height").toBe(true);
    expect(layout.timer.stackOverlap, "digits and score do not overlap").toBe(false);

    expect(layout.chips).toHaveLength(5);
    for (const chip of layout.chips) {
      expect(chip.insidePanel, `${chip.label}: chip inside its panel`).toBe(true);
      expect(chip.scrollWidth, `${chip.label}: no horizontal chip overflow`).toBeLessThanOrEqual(
        chip.clientWidth + 1
      );
      expect(chip.boxSizing, `${chip.label}: border-box`).toBe("border-box");
      expect(chip.maxWidth, `${chip.label}: max-width 100%`).toBe("100%");
      expect(chip.flexWrap, `${chip.label}: wraps between segments`).toBe("wrap");
      expect(chip.whiteSpace, `${chip.label}: normal white-space`).toBe("normal");
    }

    expect(layout.atoms.length, "badge/score segments present").toBeGreaterThan(0);
    for (const atom of layout.atoms) {
      expect(atom.whiteSpace, `${atom.className}: nowrap`).toBe("nowrap");
      expect(atom.flexShrink, `${atom.className}: flex-none`).toBe("0");
      expect(atom.boxes, `${atom.className}: one atomic box`).toBe(1);
    }
  });
}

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
