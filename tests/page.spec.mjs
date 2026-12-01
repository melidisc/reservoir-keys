import { test, expect } from "@playwright/test";

const PAGE = new URL("../docs/index.html", import.meta.url).href;
const MINOR_PENTA = [0, 3, 5, 7, 10];

// copy of the page's note mapping, so expected notes are computed independently
function toNote(v, root, span, sc = MINOR_PENTA) {
  const t = Math.min(0.999, Math.max(0, (v + 1) / 2));
  const deg = Math.floor(t * span);
  return root + 12 * Math.floor(deg / sc.length) + sc[deg % sc.length];
}

async function open(page) {
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(PAGE);
  await page.waitForFunction(() => window.RK, null, { timeout: 5000 });
  return errors;
}

test("loads without console errors", async ({ page }) => {
  const errors = await open(page);
  await page.waitForTimeout(300);
  // ignore web-font fetch failures when offline
  expect(errors.filter(e => !/fonts\.(googleapis|gstatic)/.test(e))).toEqual([]);
});

test("playground tick matches original rules", async ({ page }) => {
  await open(page);
  const ev = await page.evaluate(() => {
    const { taps, N } = RK;
    const x = new Array(N).fill(0.05); // background activity keeps energy above the lead gate (0.02)
    [0.5, 0.1, 0.3].forEach((v, i) => { x[taps.drums[i]] = v; });
    x[taps.lead[0]] = 0.2; x[taps.lead[1]] = 0.7; x[taps.bass] = 0.6;
    RK.setX(x);
    return RK.runTicks(16, 0.125);
  });
  const of = v => ev.filter(e => e.v === v);
  expect(of("kick").map(e => e.s16)).toEqual([...Array(16).keys()]);
  expect(of("snare")).toEqual([]);
  expect(of("hat").map(e => e.s16)).toEqual([...Array(16).keys()]);
  for (const e of of("hat")) expect(e.args[1]).toBeCloseTo(Math.min(1, 0.3 + 0.3), 6);
  expect(of("lead").map(e => e.s16)).toEqual([0, 2, 4, 6, 8, 10, 12, 14]);
  for (const e of of("lead")) expect(e.args[1]).toBe(toNote(0.2, 60, 12));
  expect(toNote(0.2, 60, 12)).toBe(77);
  expect(of("bass").map(e => e.s16)).toEqual([0, 4, 8, 12]);
  for (const e of of("bass")) expect(e.args[1]).toBe(46);
});

test("tabs switch panels", async ({ page }) => {
  await open(page);
  await expect(page.locator("#ctlPlayground")).toBeVisible();
  await expect(page.locator("#ctlGenres")).toBeHidden();
  await page.click("#tabGenres");
  await expect(page.locator("#ctlGenres")).toBeVisible();
  await expect(page.locator("#ctlPlayground")).toBeHidden();
  await expect(page.locator("#tabGenres")).toHaveAttribute("aria-selected", "true");
  await page.click("#tabPlayground");
  await expect(page.locator("#ctlPlayground")).toBeVisible();
});

test("playground restored after genres", async ({ page }) => {
  await open(page);
  await page.fill("#rho", "1.1"); await page.dispatchEvent("#rho", "input");
  await page.click("#wireBtn");
  const before = await page.evaluate(() => RK.loops.map(l => [l.kind, [...l.nodes]]));
  await page.click("#tabGenres");
  await page.evaluate(() => { RK.P.rho = 0.7; RK.P.leak = 0.9; RK.loops.length = 0; });
  await page.click("#tabPlayground");
  const after = await page.evaluate(() => ({ rho: RK.P.rho, leak: RK.P.leak, loops: RK.loops.map(l => [l.kind, [...l.nodes]]), id: RK.active.id }));
  expect(after.rho).toBe(1.1);
  expect(after.leak).toBe(0.3);
  expect(after.loops).toEqual(before);
  expect(after.id).toBe("playground");
  await expect(page.locator("#rho")).toHaveValue("1.1");
});
