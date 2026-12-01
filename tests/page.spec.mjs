import { test, expect } from "@playwright/test";

const PAGE = new URL("../docs/index.html", import.meta.url).href;
const MINOR_PENTA = [0, 3, 5, 7, 10];

// copy of the page's note mapping, so expected notes are computed independently
function toNote(v, root, span, sc = MINOR_PENTA) {
  const t = Math.min(0.999, Math.max(0, (v + 1) / 2));
  const deg = Math.floor(t * span);
  return root + 12 * Math.floor(deg / sc.length) + sc[deg % sc.length];
}

// most tests start from the Playground (#playground); the page itself opens on Genres
async function open(page, hash = "#playground") {
  const errors = [];
  page.on("pageerror", e => errors.push(String(e)));
  page.on("console", m => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(PAGE + hash);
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

// ---------- genres ----------
const at = (ev, v) => ev.filter(e => e.v === v).map(e => e.s16);
const range = (n, f) => [...Array(n).keys()].filter(f);

test("genre applies settings", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="techno"]');
  const s = await page.evaluate(() => ({ bpm: RK.P.bpm, leak: RK.P.leak, rho: RK.P.rho, id: RK.active.id, rings: RK.loops.length }));
  expect(s).toEqual({ bpm: 132, leak: 0.08, rho: 0.98, id: "techno", rings: 1 });
  await expect(page.locator("#genreControls li")).not.toHaveCount(0);
});

test("techno keeps kick with dead network", async ({ page }) => {
  await open(page);
  const ev = await page.evaluate(() => { RK.applyGenre("techno"); RK.setX(new Array(RK.N).fill(0)); return RK.runTicks(64); });
  expect(at(ev, "kick")).toEqual(range(64, s => s % 4 === 0));
  expect(at(ev, "openHat")).toEqual(range(64, s => s % 4 === 2));
});

test("techno network moves hats", async ({ page }) => {
  await open(page);
  const count = v => page.evaluate(v => {
    RK.applyGenre("techno");
    const x = new Array(RK.N).fill(0); x[RK.G.taps.H[0]] = v; RK.setX(x);
    return RK.runTicks(64).filter(e => e.v === "hat").length;
  }, v);
  const hi = await count(0.8), lo = await count(-0.8);
  expect(hi).toBeGreaterThan(lo);
});

test("resize while genre active", async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    RK.applyGenre("techno");
    const el = document.getElementById("size"); el.value = "50"; el.dispatchEvent(new Event("change"));
    return { id: RK.active.id, N: RK.N, nodes: Object.values(RK.G.taps).flat() };
  });
  expect(r.id).toBe("techno");
  expect(r.N).toBe(50);
  for (const n of r.nodes) expect(n).toBeLessThan(50);
});

test("genre before audio", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="techno"]'); // picking a genre starts the sound
  await expect(page.locator("#status")).toHaveClass(/on/);
  await expect(page.locator("#genrePlay")).toHaveText("Stop");
});

const PHRYG = [0, 1, 3, 5, 7, 8, 10], MINOR7 = [0, 2, 3, 5, 7, 8, 10];
// deterministic pseudo-random activations in [-1, 1]
const fillX = (N, seed = 1) => Array.from({ length: N }, (_, i) => Math.sin(i * 12.9898 + seed * 78.233) * 0.9);

// apply: false reuses the current genre's neurons, so two runs differ only in what `set` changes
async function ticks(page, id, { x, energy = 0.5, n = 64, set = {}, apply = true } = {}) {
  return page.evaluate(({ id, x, energy, n, set, apply }) => {
    if (apply) RK.applyGenre(id);
    RK.G.energy = energy;
    const arr = x ?? new Array(RK.N).fill(0);
    for (const [lab, vals] of Object.entries(set)) RK.G.taps[lab].forEach((node, i) => { arr[node] = vals[i % vals.length]; });
    RK.setX(arr);
    return { ev: RK.runTicks(n, 0.125), N: RK.N };
  }, { id, x, energy, n, set, apply });
}

test("acid line follows network", async ({ page }) => {
  await open(page);
  const x = fillX(200);
  const R = [0.9, -0.9, 0.9, 0.9]; // gate neurons: step 1 of every 4 rests
  const { ev } = await ticks(page, "acid", { x, set: { R } });
  const acid = ev.filter(e => e.v === "acid");
  expect(acid.map(e => e.s16)).toEqual(range(64, s => s % 4 !== 1));
  for (const e of acid) expect(MINOR7).toContain(((e.args[1] - 33) % 12 + 12) % 12);
  expect(at(ev, "kick")).toEqual(range(64, s => s % 4 === 0));
  const moved = (await ticks(page, "acid", { x, set: { R, N: [0.9, -0.9, 0.3, -0.3] }, apply: false })).ev.filter(e => e.v === "acid").map(e => e.args[1]);
  expect(moved).not.toEqual(acid.map(e => e.args[1]));
  // accent opens the filter further on the same step
  const up = (await ticks(page, "acid", { x, set: { A: [0.95], R: [0.9] }, apply: false })).ev.filter(e => e.v === "acid");
  const down = (await ticks(page, "acid", { x, set: { A: [-0.95], R: [0.9] }, apply: false })).ev.filter(e => e.v === "acid");
  expect(up.every(e => e.args[2] === true)).toBe(true);
  expect(down.every(e => e.args[2] === false)).toBe(true);
  for (const e of up) { const d = down.find(o => o.s16 === e.s16); if (d) expect(e.args[4]).toBeGreaterThan(d.args[4]); }
});

test("house swing", async ({ page }) => {
  await open(page);
  const { ev } = await ticks(page, "house", { x: fillX(200) });
  const shaker = ev.filter(e => e.v === "hat");
  expect(shaker.length).toBe(64);
  for (const e of shaker) {
    const due = e.s16 * 0.125 + (e.s16 % 2 ? 0.16 * 0.125 : 0);
    expect(Math.abs(e.args[0] - due)).toBeLessThan(1e-9);
  }
  expect(at(ev, "kick")).toEqual(range(64, s => s % 4 === 0));
  expect(at(ev, "clap")).toEqual(range(64, s => s % 16 === 4 || s % 16 === 12));
});

test("goa rolling bass", async ({ page }) => {
  await open(page);
  const { ev } = await ticks(page, "goa", { x: fillX(200), energy: 1, set: { G: [0.9] } }); // gate neuron open
  expect(at(ev, "bass")).toEqual(range(64, s => s % 4 !== 0));
  expect(at(ev, "kick")).toEqual(range(64, s => s % 4 === 0));
  const lead = ev.filter(e => e.v === "saw");
  expect(lead.length).toBeGreaterThan(0);
  for (const e of lead) expect(PHRYG).toContain(((e.args[1] - 64) % 12 + 12) % 12);
  for (const e of ev.filter(e => e.v === "bass")) expect(PHRYG).toContain(((e.args[1] - 40) % 12 + 12) % 12);
});

const NETWORK_VOICES = { techno: ["hat", "clap", "stab"], acid: ["acid"], house: ["stab"], goa: ["saw"] };
for (const id of Object.keys(NETWORK_VOICES)) {
  test(`${id} energy extremes stay finite`, async ({ page }) => {
    await open(page);
    for (const energy of [0, 1]) {
      const { ev } = await ticks(page, id, { x: fillX(200, 3), energy });
      for (const e of ev) for (const a of e.args.flat()) if (typeof a === "number") expect(Number.isFinite(a)).toBe(true);
    }
    // a mildly active network at full energy must let the network's voices through
    const { ev } = await ticks(page, id, { x: new Array(200).fill(0.3), energy: 1 });
    expect(ev.some(e => NETWORK_VOICES[id].includes(e.v))).toBe(true);
  });
}

test("every genre plays real audio without errors", async ({ page }) => {
  const errors = await open(page);
  await page.click("#tabGenres");
  for (const id of Object.keys(NETWORK_VOICES)) {
    await page.click(`[data-genre="${id}"]`);
    await page.keyboard.down("q"); await page.waitForTimeout(400); await page.keyboard.up("q");
    await page.waitForTimeout(800);
  }
  expect(errors.filter(e => !/fonts\.(googleapis|gstatic)/.test(e))).toEqual([]);
});

test("guide lists all genres", async ({ page }) => {
  await open(page);
  const text = await page.locator("#how-it-works").innerText();
  for (const name of ["Techno", "Acid", "House", "Goa"]) expect(text).toContain(name);
  await expect(page.locator("#guideGenres li")).toHaveCount(4);
});

// ---------- three keyboard rows: Q-P drums, A-L lead, Z-M bass ----------
const ROWS = { drums: "qwertyuiop", lead: "asdfghjkl", bass: "zxcvbnm" };

test("26 keys in three rows", async ({ page }) => {
  await open(page);
  await expect(page.locator("#keys .key")).toHaveCount(26);
  for (const [g, keys] of Object.entries(ROWS)) await expect(page.locator(`#keys [data-row="${g}"] .key`)).toHaveCount(keys.length);
});

// for every neuron the current sound listens to: keys of its own row reach it, keys of other rows don't
async function groupWiring(page) {
  return page.evaluate(ROWS => {
    const groups = RK.tapGroups(); // { drums: [neurons], lead: [...], bass: [...] }
    const bad = [];
    for (const [g, nodes] of Object.entries(groups)) for (const n of nodes)
      for (const [row, keys] of Object.entries(ROWS)) {
        const w = [...keys].map(k => RK.inputWeight(k, n));
        if (row === g && !w.every(v => Math.abs(v) > 0.5)) bad.push(`${g} neuron ${n}: weak from own row`);
        if (row !== g && !w.every(v => v === 0)) bad.push(`${g} neuron ${n}: reached from ${row} row`);
      }
    return { groups, bad };
  }, ROWS);
}

test("playground rows reach only their own voice", async ({ page }) => {
  await open(page);
  let r = await groupWiring(page);
  expect(r.groups.drums.length).toBe(3); expect(r.groups.lead.length).toBe(2); expect(r.groups.bass.length).toBe(1);
  expect(r.bad).toEqual([]);
  await page.click("#wireBtn"); // hotwiring moves the taps onto ring neurons; inputs must follow
  r = await groupWiring(page);
  expect(r.bad).toEqual([]);
});

for (const id of ["techno", "acid", "house", "goa"]) {
  test(`${id}: every row has neurons, and rows reach only their own`, async ({ page }) => {
    await open(page);
    await page.evaluate(id => RK.applyGenre(id), id);
    const r = await groupWiring(page);
    for (const g of Object.keys(ROWS)) expect(r.groups[g].length).toBeGreaterThan(0);
    expect(r.bad).toEqual([]);
  });
}

test("holding Z pushes the bass neuron", async ({ page }) => {
  await open(page);
  const b0 = await page.evaluate(() => Math.abs(RK.x[RK.taps.bass]));
  await page.keyboard.down("z"); await page.waitForTimeout(500);
  const b1 = await page.evaluate(() => Math.abs(RK.x[RK.taps.bass]));
  await page.keyboard.up("z");
  expect(b0).toBeLessThan(0.05);
  expect(b1).toBeGreaterThan(0.5);
});

test("genre rings never share neurons", async ({ page }) => {
  await open(page);
  await page.evaluate(() => { const el = document.getElementById("size"); el.value = "50"; el.dispatchEvent(new Event("change")); });
  for (let i = 0; i < 20; i++) {
    const nodes = await page.evaluate(() => { RK.applyGenre("acid"); return RK.loops.flatMap(l => l.nodes); });
    expect(new Set(nodes).size).toBe(nodes.length);
  }
});

test("reservoir size is adjustable from Genres", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="goa"]');
  await page.selectOption("#size", "100");
  const r = await page.evaluate(() => ({ N: RK.N, id: RK.active.id, nodes: Object.values(RK.G.taps).flat() }));
  expect(r).toMatchObject({ N: 100, id: "goa" });
  for (const n of r.nodes) expect(n).toBeLessThan(100);
  await page.click("#tabPlayground"); // network was rebuilt: Playground still gets its own settings back
  expect(await page.evaluate(() => [RK.P.leak, RK.P.bpm, RK.P.rho])).toEqual([0.3, 120, 0.95]);
});

test("Play button shows Stop once a key starts the sound", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await expect(page.locator("#genrePlay")).toHaveText("Play");
  await page.keyboard.down("q"); await page.keyboard.up("q");
  await expect(page.locator("#genrePlay")).toHaveText("Stop");
  await page.click("#genrePlay");
  await expect(page.locator("#genrePlay")).toHaveText("Play");
  await expect(page.locator("#status")).toContainText("Paused");
});

test("demo keeps a genre's rings", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="acid"]');
  const before = await page.evaluate(() => RK.loops.map(l => l.nodes.join()));
  await page.click("#demoBtn");
  await page.waitForTimeout(300);
  expect(await page.evaluate(() => [RK.active.id, RK.loops.map(l => l.nodes.join())])).toEqual(["acid", before]);
});

test("acid slides only out of a note that played", async ({ page }) => {
  await open(page);
  // the gate neurons flip between steps: closed while step s-1 is played, open by the time step s is read.
  // A slide must follow what actually played, not what the gate reads now.
  const ev = await page.evaluate(() => {
    RK.applyGenre("acid"); RK.G.energy = 0.5;
    const x = new Array(RK.N).fill(0); x[RK.G.taps.S[0]] = 0.95;
    return RK.runTicks(16, 0.125, s => {
      const open = s % 2 === 1; // odd steps: gate open; even steps: gate closed (rest)
      RK.G.taps.R.forEach(n => { x[n] = open ? 0.9 : -0.9; }); RK.setX(x);
    }).filter(e => e.v === "acid");
  });
  expect(ev.length).toBeGreaterThan(0);
  for (const e of ev) expect(e.args[3]).toBe(false);
});

// ---------- Codex review follow-ups ----------
test("house survives activations outside [-1, 1] (after Kick network)", async ({ page }) => {
  await open(page);
  const r = await page.evaluate(() => {
    RK.applyGenre("house");
    const out = [];
    for (const v of [-1.8, 1.8]) {
      const x = new Array(RK.N).fill(v); RK.setX(x);
      try { out.push(RK.runTicks(16).length); } catch (e) { out.push(String(e)); }
    }
    return out;
  });
  for (const v of r) expect(typeof v).toBe("number");
});

test("playground hotwiring never puts one neuron in two rows", async ({ page }) => {
  await open(page);
  await page.selectOption("#size", "50");
  await page.selectOption("#len", "3");
  for (let i = 0; i < 40; i++) {
    if (i % 2 === 0) await page.click("#unwireBtn");
    await page.click("#wireBtn");
    const r = await groupWiring(page);
    const all = Object.values(r.groups).flat();
    expect(new Set(all).size).toBe(all.length);
    expect(r.bad).toEqual([]);
  }
});

test("Play demo after Stop plays", async ({ page }) => {
  await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="techno"]');
  await page.click("#genrePlay"); // stop
  await expect(page.locator("#status")).toContainText("Paused");
  await page.click("#demoBtn");
  await expect(page.locator("#status")).toContainText("Sound on");
  await expect(page.locator("#genrePlay")).toHaveText("Stop");
});

test("cancelling the demo keeps a key you are still holding", async ({ page }) => {
  await open(page);
  await page.click("#demoBtn");
  await page.keyboard.down("x");
  await page.click("#tabGenres"); // cancels the demo
  expect(await page.evaluate(() => RK.held[RK.keys.indexOf("x")])).toBe(1);
  await page.keyboard.up("x");
});

test("resizing away and back does not bring old Playground rings onto a new network", async ({ page }) => {
  await open(page);
  await page.click("#wireBtn");
  await page.click("#tabGenres");
  await page.selectOption("#size", "50");
  await page.selectOption("#size", "200");
  await page.click("#tabPlayground");
  expect(await page.evaluate(() => RK.loops.length)).toBe(0);
});

test("a tab round trip keeps how Playground keys push", async ({ page }) => {
  await open(page);
  const w = () => page.evaluate(() => [..."qaz"].map(k => RK.tapGroups()[{ q: "drums", a: "lead", z: "bass" }[k]].map(n => RK.inputWeight(k, n))));
  const before = await w();
  await page.click("#tabGenres"); await page.click("#tabPlayground");
  expect(await w()).toEqual(before);
});

test("acid plays without cancelAndHoldAtTime (Firefox path)", async ({ page }) => {
  await page.addInitScript(() => { delete AudioParam.prototype.cancelAndHoldAtTime; });
  const errors = await open(page);
  await page.click("#tabGenres");
  await page.click('[data-genre="acid"]');
  await page.evaluate(() => { RK.G.taps.R.forEach(n => { RK.x[n] = 0.9; }); });
  await page.waitForTimeout(1500);
  expect(errors.filter(e => !/fonts\.(googleapis|gstatic)/.test(e))).toEqual([]);
});

test("page opens on the Genres tab, silent until you play", async ({ page }) => {
  await open(page, "");
  await expect(page.locator("#ctlGenres")).toBeVisible();
  await expect(page.locator("#tabGenres")).toHaveAttribute("aria-selected", "true");
  expect(await page.evaluate(() => RK.active.id)).toBe("techno");
  await expect(page.locator("#status")).not.toHaveClass(/on/);
  await page.click("#tabPlayground"); // Playground still has its own defaults
  expect(await page.evaluate(() => [RK.active.id, RK.P.rho, RK.P.leak, RK.P.bpm])).toEqual(["playground", 0.95, 0.3, 120]);
  expect(page.url()).toMatch(/#playground$/);
});

test("#playground opens the Playground", async ({ page }) => {
  await open(page, "#playground");
  await expect(page.locator("#ctlPlayground")).toBeVisible();
  expect(await page.evaluate(() => RK.active.id)).toBe("playground");
});
