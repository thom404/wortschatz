import type { Locator, Page } from "@playwright/test";
import {
  ROOM_CODE,
  intermissionSnapshot,
  playingSnapshot,
  seat,
  wordAccepted,
  type Scene,
} from "../packages/client/tests/fixtures.js";
import { BOARD_DIGRAM, BOARD_DRAG } from "./scenarios.js";
import { DESKTOP, FIXED_NOW, SKINS, expect, openScene, test, type Viewport } from "./support.js";

/**
 * No-hover touch devices (#349): hover-only tooltips and link hover styles
 * are gated behind @media (hover: hover), while focus-visible stays
 * unconditional.
 */
test.use({ hasTouch: true });

const NARROW: Viewport = { width: 320, height: 640 };
const ROTATION_SENTENCE = "Mit dem Pfeil unter dem Spielfeld drehst du das Spielfeld in 90°-Schritten.";
const LONG_NAME = "Maximilian-Alexander-Mai";
const LONG_OTHER_NAME = "Anne-Sophie-Hohensteiner";
const LONG_WORDS = ["donaudampfschifffahrtsgesellschaft", "rechtsschutzversicherungsgesellschaften"] as const;
const TOOLTIP_CONTROLS = ["#board-rotation", "#leave-btn", "#menu-trigger"] as const;

function gameScene(long = false): Scene {
  const nickname = long ? LONG_NAME : "Lena";
  const players = long
    ? [seat({ seatId: 1, nickname }), seat({ seatId: 2, nickname: LONG_OTHER_NAME, cumulativeScore: 12 })]
    : [seat({ seatId: 1, nickname })];
  return {
    entry: { mode: "create", nickname },
    greeting: [
      playingSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname,
        role: "player",
        board: long ? BOARD_DIGRAM : BOARD_DRAG,
        deadline: FIXED_NOW + 100_000,
        players,
      }),
      ...(long ? [wordAccepted(LONG_WORDS[0], 42), wordAccepted(LONG_WORDS[1], 58)] : []),
    ],
  };
}

function pauseScene(): Scene {
  return {
    entry: { mode: "create", nickname: LONG_NAME },
    greeting: [
      intermissionSnapshot({
        code: ROOM_CODE,
        selfSeatId: 1,
        nickname: LONG_NAME,
        hostSeatId: 1,
        board: BOARD_DIGRAM,
        reveal: {
          groups: [
            {
              length: LONG_WORDS[0].length,
              words: [{ word: LONG_WORDS[0], points: 42, foundBy: [1] }],
            },
          ],
        },
        links: { [LONG_WORDS[0]]: `https://de.wiktionary.org/wiki/${LONG_WORDS[0]}` },
        players: [
          seat({ seatId: 1, nickname: LONG_NAME, cumulativeScore: 128 }),
          seat({
            seatId: 2,
            nickname: LONG_OTHER_NAME,
            cumulativeScore: 96,
            connected: false,
          }),
        ],
      }),
    ],
  };
}

async function expectNoHoverContext(page: Page): Promise<void> {
  const media = await page.evaluate(() => ({
    hoverHover: matchMedia("(hover: hover)").matches,
    hoverNone: matchMedia("(hover: none)").matches,
    pointerCoarse: matchMedia("(pointer: coarse)").matches,
  }));
  expect(media.hoverHover).toBe(false);
  expect(media.hoverNone).toBe(true);
  expect(media.pointerCoarse).toBe(true);
}

async function setTextScale(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
}

async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(overflow.document).toBeLessThanOrEqual(overflow.viewport);
  expect(overflow.body).toBeLessThanOrEqual(overflow.viewport);
}

async function tooltipState(page: Page, selector: string) {
  return page.locator(selector).evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return {
      display: after.display,
      opacity: after.opacity,
      visibility: after.visibility,
    };
  });
}

async function expectTooltipHidden(page: Page, selector: string): Promise<void> {
  const state = await tooltipState(page, selector);
  expect(state.display, `${selector} tooltip display`).toBe("none");
  expect(state.opacity, `${selector} tooltip opacity`).toBe("0");
  expect(state.visibility, `${selector} tooltip visibility`).toBe("hidden");
}

async function expectTooltipFocused(page: Page, selector: string): Promise<void> {
  await expect.poll(async () => (await tooltipState(page, selector)).opacity).toBe("1");
  const state = await page.locator(selector).evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return {
      focusVisible: el.matches(":focus-visible"),
      display: after.display,
      opacity: after.opacity,
      visibility: after.visibility,
    };
  });
  expect(state.focusVisible, `${selector} matches :focus-visible`).toBe(true);
  expect(state.display, `${selector} focused tooltip display`).toBe("block");
  expect(state.visibility, `${selector} focused tooltip visibility`).toBe("visible");
}

async function tabTo(page: Page, selector: string): Promise<void> {
  for (let step = 0; step < 120; step += 1) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate((sel) => document.activeElement?.matches(sel) ?? false, selector);
    if (focused) return;
  }
  throw new Error(`Tab never reached ${selector}`);
}

async function blockActivation(page: Page, selector: string): Promise<void> {
  await page.evaluate((sel) => {
    if (!document.querySelector<HTMLElement>(sel)) throw new Error(`missing ${sel}`);
    document.addEventListener(
      "click",
      (ev) => {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      },
      { capture: true, once: true }
    );
  }, selector);
}

async function verifyTooltipControl(page: Page, selector: (typeof TOOLTIP_CONTROLS)[number]): Promise<void> {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  // Leaving the room immediately replaces the screen, so block that one
  // activation to inspect the tapped control's own state.
  if (selector === "#leave-btn") await blockActivation(page, selector);
  await page.locator(selector).tap();
  if (selector === "#menu-trigger") {
    await expect(page.locator("#menu-panel")).toBeVisible();
  }
  await expectTooltipHidden(page, selector);
  if (selector === "#menu-trigger") {
    await page.keyboard.press("Escape");
    await expect(page.locator("#menu-panel")).toBeHidden();
  }

  // Keyboard focus still shows the tooltip on a no-hover device.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await tabTo(page, selector);
  await expectTooltipFocused(page, selector);
}

async function linkStyle(locator: Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      color: style.color,
      textDecorationLine: style.textDecorationLine,
      hovered: el.matches(":hover"),
      focusVisible: el.matches(":focus-visible"),
    };
  });
}

async function verifyLink(page: Page, selector: ".menu-link" | ".rw-link"): Promise<void> {
  const link = page.locator(selector);
  await expect(link).toBeVisible();
  const base = await linkStyle(link);

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await blockActivation(page, selector);
  await link.tap();

  // Chromium latches :hover on a tapped element in touch emulation; the
  // gated styles must stay at their resting values despite that latch.
  const tapped = await linkStyle(link);
  expect(tapped.hovered, `${selector} :hover latched after tap`).toBe(true);
  expect(tapped.color, `${selector} colour after tap`).toBe(base.color);
  expect(tapped.textDecorationLine, `${selector} underline after tap`).toBe(base.textDecorationLine);
  expect(tapped.focusVisible, `${selector} focus-visible after tap`).toBe(false);

  // Keyboard focus keeps the unconditional :focus-visible styling.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await tabTo(page, selector);
  const focused = await linkStyle(link);
  expect(focused.focusVisible, `${selector} matches :focus-visible`).toBe(true);
  expect(focused.textDecorationLine, `${selector} underlined on focus`).toBe("underline");
  if (selector === ".rw-link") {
    expect(focused.color, `${selector} accent colour on focus`).not.toBe(base.color);
  }
}

for (const skin of SKINS) {
  test(`touch controls do not latch tooltips and keyboard focus still shows them · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, { viewport: DESKTOP, skin, scene: gameScene() });
    await expectNoHoverContext(page);

    for (const selector of TOOLTIP_CONTROLS) {
      await verifyTooltipControl(page, selector);
    }
  });

  test(`touch controls stay hover-gated at 320 px and 200% text with long content · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, { viewport: NARROW, skin, scene: gameScene(true) });
    await expect(page.locator("#found .chip.find")).toHaveCount(2);
    await setTextScale(page);
    await expectNoHorizontalOverflow(page);
    await expectNoHoverContext(page);

    for (const selector of TOOLTIP_CONTROLS) {
      await verifyTooltipControl(page, selector);
    }
  });

  test(`menu and Wiktionary links stay hover-gated at 320 px and 200% text with long content · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, { viewport: NARROW, skin, scene: pauseScene() });
    await expect(page.locator(".rw-link")).toHaveCount(1);
    await setTextScale(page);
    await expectNoHorizontalOverflow(page);
    await expectNoHoverContext(page);

    await page.locator("#menu-trigger").tap();
    await expect(page.locator("#menu-panel")).toBeVisible();
    await verifyLink(page, ".menu-link");

    await page.keyboard.press("Escape");
    await expect(page.locator("#menu-panel")).toBeHidden();
    await verifyLink(page, ".rw-link");
  });

  test(`Spielanleitung rotation sentence wraps inside the menu panel at 320 px and 200% text · ${skin}`, async ({
    page,
  }) => {
    await openScene(page, { viewport: NARROW, skin, scene: gameScene(true) });
    await expect(page.locator("#found .chip.find")).toHaveCount(2);
    await setTextScale(page);
    await expectNoHoverContext(page);

    await page.locator("#menu-trigger").tap();
    await expect(page.locator("#menu-panel")).toBeVisible();
    await page.locator('.menu-toggle[aria-controls="menu-rules"]').tap();
    await expect(page.locator("#menu-rules")).toBeVisible();
    await expect(page.locator("#menu-rules")).toContainText(ROTATION_SENTENCE);

    const layout = await page.evaluate((sentence) => {
      const panel = document.querySelector<HTMLElement>("#menu-panel")!;
      const target = Array.from(document.querySelectorAll<HTMLElement>("#menu-rules li")).find((item) =>
        (item.textContent ?? "").includes(sentence)
      );
      if (!target) throw new Error("rotation sentence missing from Spielanleitung");
      const panelStyle = getComputedStyle(panel);
      const panelBox = panel.getBoundingClientRect();
      const contentLeft =
        panelBox.left +
        Number.parseFloat(panelStyle.borderLeftWidth) +
        Number.parseFloat(panelStyle.paddingLeft);
      const contentRight =
        panelBox.right -
        Number.parseFloat(panelStyle.borderRightWidth) -
        Number.parseFloat(panelStyle.paddingRight);
      const range = document.createRange();
      range.selectNodeContents(target);
      const lineBoxes = Array.from(range.getClientRects()).filter(
        (rect) => rect.width > 0 && rect.height > 0
      );
      const targetStyle = getComputedStyle(target);
      return {
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        viewportWidth: window.innerWidth,
        panelLeft: panelBox.left,
        panelRight: panelBox.right,
        panelClientWidth: panel.clientWidth,
        panelScrollWidth: panel.scrollWidth,
        contentLeft,
        contentRight,
        lineCount: lineBoxes.length,
        minLeft: Math.min(...lineBoxes.map((rect) => rect.left)),
        maxRight: Math.max(...lineBoxes.map((rect) => rect.right)),
        targetClientWidth: target.clientWidth,
        targetScrollWidth: target.scrollWidth,
        whiteSpace: targetStyle.whiteSpace,
      };
    }, ROTATION_SENTENCE);

    expect(layout.documentWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.bodyWidth).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.panelLeft).toBeGreaterThanOrEqual(0);
    expect(layout.panelRight).toBeLessThanOrEqual(layout.viewportWidth);
    expect(layout.panelScrollWidth).toBeLessThanOrEqual(layout.panelClientWidth + 1);
    expect(layout.lineCount, "rotation sentence wraps").toBeGreaterThanOrEqual(2);
    expect(layout.minLeft, "sentence stays inside panel left edge").toBeGreaterThanOrEqual(
      layout.contentLeft - 0.5
    );
    expect(layout.maxRight, "sentence stays inside panel right edge").toBeLessThanOrEqual(
      layout.contentRight + 0.5
    );
    expect(layout.targetScrollWidth).toBeLessThanOrEqual(layout.targetClientWidth + 1);
    expect(layout.whiteSpace).toBe("normal");
  });
}
