import type { Page } from "@playwright/test";
import { CANONICAL_SCENARIOS, LONG_CHIP_SCENARIOS, runScenario } from "./scenarios.js";
import { DESKTOP, PHONE_LARGE, PHONE_SMALL, TABLET, expect, test, type Viewport } from "./support.js";

/**
 * The responsive audit (#175, ADR-0020 amendment): the widths named by the
 * acceptance criteria, wider than the screenshot matrix's four viewports.
 * Heights only give the browser a window; horizontal overflow is the
 * property under test.
 */
const AUDIT_VIEWPORTS: readonly Viewport[] = [
  { width: 320, height: 640 },
  PHONE_SMALL,
  PHONE_LARGE,
  TABLET,
  { width: 860, height: 800 },
  { width: 1024, height: 768 },
  DESKTOP,
  { width: 1440, height: 900 },
];

const TARGET_MIN = 44;

interface ControlBox {
  name: string;
  height: number;
  width: number;
  iconOnly: boolean;
}

/**
 * Every visible control at the current state, measured in CSS pixels. Icon
 * buttons must be square-ish targets; all buttons and inputs share the
 * 44 px minimum from the token (ADR-0022 §6).
 */
async function controlBoxes(page: Page): Promise<ControlBox[]> {
  return page.locator("button, input, select").evaluateAll((elements) =>
    elements
      .map((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          name:
            element.getAttribute("aria-label") ||
            element.id ||
            (element.textContent ?? "").trim().slice(0, 24) ||
            element.tagName.toLowerCase(),
          height: rect.height,
          width: rect.width,
          iconOnly: element.classList.contains("icon-btn"),
          visible:
            style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0,
        };
      })
      .filter((control) => control.visible)
      .map(({ name, height, width, iconOnly }) => ({ name, height, width, iconOnly }))
  );
}

for (const scenario of CANONICAL_SCENARIOS) {
  for (const viewport of AUDIT_VIEWPORTS) {
    for (const skin of scenario.skins) {
      const title = `${scenario.id} · ${skin} · ${viewport.width}×${viewport.height}`;

      test(`${title} · no horizontal overflow`, async ({ page }) => {
        await runScenario(page, scenario, { viewport, skin });

        const overflow = await page.evaluate(() => ({
          document: document.documentElement.scrollWidth,
          body: document.body.scrollWidth,
          viewport: window.innerWidth,
        }));
        expect(overflow.document, "document scrollWidth").toBeLessThanOrEqual(overflow.viewport);
        expect(overflow.body, "body scrollWidth").toBeLessThanOrEqual(overflow.viewport);

        for (const control of await controlBoxes(page)) {
          expect(control.height, `${control.name} height`).toBeGreaterThanOrEqual(TARGET_MIN);
          if (control.iconOnly) {
            expect(control.width, `${control.name} width`).toBeGreaterThanOrEqual(TARGET_MIN);
          }
        }
      });
    }
  }
}

/**
 * The #346 zoom/reflow audit: every canonical scenario is opened at the
 * narrowest viewport with root text at 200%, in both skins, and neither the
 * document nor the body may overflow horizontally.
 */
for (const scenario of CANONICAL_SCENARIOS) {
  for (const skin of scenario.skins) {
    test(`${scenario.id} · ${skin} · 320×640 at 200% text · no horizontal overflow`, async ({ page }) => {
      await runScenario(page, scenario, { viewport: { width: 320, height: 640 }, skin });
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });

      const overflow = await page.evaluate(() => ({
        document: document.documentElement.scrollWidth,
        body: document.body.scrollWidth,
        viewport: window.innerWidth,
      }));
      expect(overflow.document, "document scrollWidth at 200% text").toBeLessThanOrEqual(overflow.viewport);
      expect(overflow.body, "body scrollWidth at 200% text").toBeLessThanOrEqual(overflow.viewport);
    });
  }
}

/**
 * The #347 long-content audit (#370): the shared chip wrapping contract keeps
 * long 24-character nicknames and long German words inside their panels at
 * both narrow phone widths. Every semantic segment (rank/place, badges,
 * scores, connection state and found-word points) stays atomic, while the
 * nickname and found-word word break only inside themselves.
 */
const LONG_CHIP_AUDIT_VIEWPORTS: readonly Viewport[] = [{ width: 320, height: 640 }, PHONE_SMALL];

async function longChipLayout(page: Page) {
  return page.evaluate(() => {
    const inside = (inner: DOMRect, outer: DOMRect) =>
      inner.left >= outer.left - 0.5 && inner.right <= outer.right + 0.5;

    return {
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      viewportWidth: window.innerWidth,
      chips: Array.from(document.querySelectorAll<HTMLElement>(".chip")).map((chip) => {
        const panel = chip.closest<HTMLElement>(".panel");
        const style = getComputedStyle(chip);
        return {
          label: (chip.textContent ?? "").trim().slice(0, 32),
          insidePanel: panel ? inside(chip.getBoundingClientRect(), panel.getBoundingClientRect()) : false,
          scrollWidth: chip.scrollWidth,
          clientWidth: chip.clientWidth,
          boxSizing: style.boxSizing,
          maxWidth: style.maxWidth,
          flexWrap: style.flexWrap,
          whiteSpace: style.whiteSpace,
        };
      }),
      nickStyles: Array.from(document.querySelectorAll<HTMLElement>(".chip.player .nick")).map((el) => {
        const style = getComputedStyle(el);
        return { minWidth: style.minWidth, overflowWrap: style.overflowWrap };
      }),
      wordStyles: Array.from(document.querySelectorAll<HTMLElement>(".chip.find .word")).map((el) => {
        const style = getComputedStyle(el);
        return { minWidth: style.minWidth, overflowWrap: style.overflowWrap };
      }),
      foundPointStyles: Array.from(document.querySelectorAll<HTMLElement>(".chip.find small")).map((el) => {
        const style = getComputedStyle(el);
        return {
          whiteSpace: style.whiteSpace,
          flexShrink: style.flexShrink,
          boxes: el.getClientRects().length,
        };
      }),
      atomStyles: Array.from(
        document.querySelectorAll<HTMLElement>(
          ".chip .place, .chip .no, .chip .badge, .chip .score, .chip .score-sep, .chip .conn"
        )
      ).map((el) => {
        const style = getComputedStyle(el);
        return {
          className: el.className,
          whiteSpace: style.whiteSpace,
          flexShrink: style.flexShrink,
          boxes: el.getClientRects().length,
        };
      }),
      connStyles: Array.from(document.querySelectorAll<HTMLElement>(".chip .conn")).map((el) => {
        const style = getComputedStyle(el);
        const dot = el.querySelector<HTMLElement>(".dot");
        const away = el.querySelector<HTMLElement>(".away");
        return {
          display: style.display,
          flexWrap: style.flexWrap,
          whiteSpace: style.whiteSpace,
          flexShrink: style.flexShrink,
          hasDot: Boolean(dot),
          awayGrouped: away ? Boolean(dot && away.parentElement === el) : true,
          boxes: el.getClientRects().length,
        };
      }),
    };
  });
}

for (const scenario of LONG_CHIP_SCENARIOS) {
  for (const viewport of LONG_CHIP_AUDIT_VIEWPORTS) {
    for (const skin of scenario.skins) {
      const title = `${scenario.id} · ${skin} · ${viewport.width}×${viewport.height} · long chips wrap inside panels`;

      test(title, async ({ page }) => {
        await runScenario(page, scenario, { viewport, skin });
        const layout = await longChipLayout(page);

        expect(layout.documentWidth, "document scrollWidth").toBeLessThanOrEqual(layout.viewportWidth);
        expect(layout.bodyWidth, "body scrollWidth").toBeLessThanOrEqual(layout.viewportWidth);
        expect(layout.chips.length, "long-content chips present").toBeGreaterThan(0);

        for (const chip of layout.chips) {
          expect(chip.insidePanel, `${chip.label}: chip inside its panel`).toBe(true);
          expect(chip.scrollWidth, `${chip.label}: no horizontal overflow within chip`).toBeLessThanOrEqual(
            chip.clientWidth + 1
          );
          expect(chip.boxSizing, `${chip.label}: border-box`).toBe("border-box");
          expect(chip.maxWidth, `${chip.label}: max-width 100%`).toBe("100%");
          expect(chip.flexWrap, `${chip.label}: wraps between segments`).toBe("wrap");
          expect(chip.whiteSpace, `${chip.label}: normal white-space`).toBe("normal");
        }

        expect(layout.nickStyles.length, "nicknames present").toBeGreaterThan(0);
        for (const nick of layout.nickStyles) {
          expect(nick.minWidth, "nickname min-width").toBe("0px");
          expect(nick.overflowWrap, "nickname break rule").toBe("anywhere");
        }

        if (scenario.id.includes("found-words")) {
          expect(layout.wordStyles.length, "found words present").toBe(2);
          expect(layout.foundPointStyles.length, "found-word points present").toBe(2);
        }
        for (const word of layout.wordStyles) {
          expect(word.minWidth, "found word min-width").toBe("0px");
          expect(word.overflowWrap, "found word break rule").toBe("anywhere");
        }
        for (const points of layout.foundPointStyles) {
          expect(points.whiteSpace, "found-word points nowrap").toBe("nowrap");
          expect(points.flexShrink, "found-word points flex-none").toBe("0");
          expect(points.boxes, "found-word points one atomic box").toBe(1);
        }

        expect(layout.atomStyles.length, "atomic player segments present").toBeGreaterThan(0);
        for (const atom of layout.atomStyles) {
          expect(atom.whiteSpace, `${atom.className}: nowrap`).toBe("nowrap");
          expect(atom.flexShrink, `${atom.className}: flex-none`).toBe("0");
          expect(atom.boxes, `${atom.className}: one atomic box`).toBe(1);
        }

        expect(layout.connStyles.length, "connection groups present").toBeGreaterThan(0);
        for (const conn of layout.connStyles) {
          expect(["flex", "inline-flex"], "connection group is a flex box").toContain(conn.display);
          expect(conn.flexWrap, "connection group never wraps internally").toBe("nowrap");
          expect(conn.whiteSpace, "connection group nowrap").toBe("nowrap");
          expect(conn.flexShrink, "connection group flex-none").toBe("0");
          expect(conn.hasDot, "connection group contains its dot").toBe(true);
          expect(conn.awayGrouped, "away label stays grouped with its dot").toBe(true);
          expect(conn.boxes, "connection group one atomic box").toBe(1);
        }
      });
    }
  }
}

/**
 * The board is the drag surface, so it must be fully on screen at the two
 * viewports the acceptance criteria name — the desktop dashboard and the
 * large phone — without scrolling.
 */
for (const viewport of [DESKTOP, PHONE_LARGE]) {
  for (const skin of ["standard", "arcade"] as const) {
    test(`game board fully visible · ${skin} · ${viewport.width}×${viewport.height}`, async ({ page }) => {
      const game = CANONICAL_SCENARIOS.find((scenario) => scenario.id === "game-digram");
      if (!game) throw new Error("the game scenario is missing from the canonical matrix");

      await runScenario(page, game, { viewport, skin });

      const board = await page.locator("#board").boundingBox();
      const viewportSize = page.viewportSize();
      if (!board || !viewportSize) throw new Error("the board or viewport has no box");

      expect(board.x, "board left edge").toBeGreaterThanOrEqual(0);
      expect(board.y, "board top edge").toBeGreaterThanOrEqual(0);
      expect(board.x + board.width, "board right edge").toBeLessThanOrEqual(viewportSize.width);
      expect(board.y + board.height, "board bottom edge").toBeLessThanOrEqual(viewportSize.height);
      expect(await page.evaluate(() => window.scrollY), "page scroll").toBe(0);
    });
  }
}
