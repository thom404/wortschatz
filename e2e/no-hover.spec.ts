import { ROOM_CODE, playingSnapshot, seat } from "../packages/client/tests/fixtures.js";
import { BOARD_DRAG } from "./scenarios.js";
import { DESKTOP, FIXED_NOW, expect, openScene, test } from "./support.js";

/**
 * No-hover touch devices (#349): hover-only tooltips and link hover styles
 * are gated behind @media (hover: hover), while focus-visible stays
 * unconditional.
 */
test.use({ hasTouch: true });

test("touch tooltip does not stick after a tap and focus still shows it", async ({ page }) => {
  await openScene(page, {
    viewport: DESKTOP,
    skin: "standard",
    scene: {
      entry: { mode: "create", nickname: "Lena" },
      greeting: [
        playingSnapshot({
          code: ROOM_CODE,
          selfSeatId: 1,
          nickname: "Lena",
          role: "player",
          board: BOARD_DRAG,
          deadline: FIXED_NOW + 100_000,
          players: [seat({ seatId: 1, nickname: "Lena" })],
        }),
      ],
    },
  });

  expect(await page.evaluate(() => matchMedia("(hover: hover)").matches)).toBe(false);

  const rotation = page.locator("#board-rotation");
  await rotation.tap();
  const afterTap = await rotation.evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return { display: after.display, opacity: after.opacity };
  });
  expect(afterTap.display).toBe("none");
  expect(afterTap.opacity).toBe("0");

  // Keyboard focus exercises the unconditional :focus-visible rule.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  let focused = false;
  for (let step = 0; step < 30 && !focused; step += 1) {
    await page.keyboard.press("Tab");
    focused = await rotation.evaluate((el) => el === document.activeElement);
  }
  expect(focused).toBe(true);
  await expect.poll(() => rotation.evaluate((el) => getComputedStyle(el, "::after").opacity)).toBe("1");
});
