# Genres Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a Genres tab to Reservoir Keys that plays the shared echo state network as Techno, Acid, House or Goa, while the Playground stays unchanged.

**Architecture:** `schedule()` delegates each sixteenth to the active *recipe*. A recipe's `tick` emits note events through a `voices` object (real Web Audio voices in the page; a recorder in tests). The Playground's recipe is today's scheduling code, moved without changing its behaviour. The network code stays untouched.

**Tech Stack:** a single self-contained `docs/index.html` (vanilla JS, Web Audio, canvas). Tests use Playwright with its cached Chromium, kept in `tests/` with their own `package.json`, outside the published `docs/`.

**Spec:** `specs/2026-11-27-genres-tab-design.md`

## Global Constraints

- `docs/index.html` stays one self-contained file: no build step, no new runtime dependencies.
- The Playground must sound and behave exactly as before: same event timing, same thresholds, same voices.
- Network code (`build`, `rebuild`, `step`, `hotwire`, `kick`, the 100 Hz loop) is not modified, except that `hotwire` gains an optional third argument `retap` (default `true`).
- Genre tempos, as `[min, default, max]`: techno `[128,132,136]`, acid `[120,126,130]`, house `[118,122,126]`, goa `[140,145,150]`.
- Copy is plain English, matching the existing guide's tone.

## Review Focus

1. Switching tabs while sound plays: there must be no stuck notes, no doubled scheduler and no lost key state. Back in the Playground, ρ, leak, tempo, threshold and rings are restored to what they were. (Test in Task 2.)
2. Changing reservoir size while a genre is active: the genre's taps and rings are rebuilt for the new network, and indexes never point past `N`. (Test in Task 3.)
3. A silent network (energy near 0, nothing pressed, rings dead): the genre backbone keeps playing, because the techno kick never stops. (Test in Task 3.)
4. Picking a genre before sound has started: the settings apply, and pressing Play or any key starts audio. (Test in Task 3.)
5. The Energy slider at its extremes (0 and 1): no NaN frequencies and no threshold above 1 that silences the network's part completely. (Test in Task 4.)

---

### Task 1: Test harness and recipe seam (Playground unchanged)

**Files:**
- Create: `tests/package.json` (`{"type":"module","devDependencies":{"@playwright/test":"*"}}`), `tests/playwright.config.mjs`, `tests/page.spec.mjs`
- Modify: `docs/index.html` (script section: the `schedule` function, the voice functions, and a new test hook)
- Modify: `.gitignore` (add `tests/node_modules/`, `tests/test-results/`)

**Interfaces:**
- Produces:
  - `voices`: an object with methods `kick(t, amp)`, `snare(t, amp)`, `hat(t, amp)`, `lead(t, note, bright, room)`, `bass(t, note, dur)`. The real implementation wraps the existing functions.
  - `recipes`: an object keyed by id. `recipes.playground = { id:"playground", tick(t, s16, sixteenth, V) }`, where `V` is a voices object.
  - `let active = recipes.playground;` and `schedule()` calls `active.tick(t, step16, sixteenth, voices)`.
  - The test hook `window.RK = { recipes, get active(), get x(), get N(), P, loops, taps, on, setX(arr), runTicks(n, sixteenth) -> events[] }`. `runTicks` calls `active.tick` `n` times with a recording voices object, using step indexes 0..n-1, and returns `[{v:"kick", s16, args:[...]}, ...]`. It does not touch `step16` or audio.

- [ ] **Step 1: Write the failing tests** in `tests/page.spec.mjs` (load `file://.../docs/index.html`):
  - `loads without console errors`: collect `pageerror` and console `error`, then expect an empty list.
  - `playground tick matches original rules`: call `RK.setX` with a fixed vector where the drum taps are `[0.5, 0.1, 0.3]`, the bass tap is `0.6` and the lead taps are `0.2` and `0.7`. `runTicks(16, 0.125)` must emit exactly: a kick at every step, no snare, a hat at every step with `amp == min(1, 0.3+0.3)` (`V.hat` applies the 0.35 scaling inside), a lead at even steps only with the note equal to `toNote(0.2,60,12)` for the minor pentatonic `[0,3,5,7,10]`, which is `77`, and a bass at steps 0, 4, 8 and 12 with `note == toNote(0.6,36,5)`, which is `46`. Before asserting, compute the expected notes in the test with a copy of `toNote`.
- [ ] **Step 2: Run** `cd tests && npm i && npx playwright test`. Expected: FAIL (`RK` is undefined).
- [ ] **Step 3: Implement the seam.** Move the body of the `schedule()` loop into `recipes.playground.tick`, replacing direct voice calls with `V.*`. Hats go through `V.hat(t, a)`, which does what the old inline `noiseHit(tt, a*0.35, 7000, 0.05, false)` did, so the recorded hat amp is the pre-scaling `a` and the audio stays identical. Add `window.RK`.
- [ ] **Step 4: Run tests.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `refactor: route sequencer through recipe + voices seam; add Playwright tests`.

### Task 2: Tabs and Playground state save/restore

**Files:** Modify `docs/index.html` (markup above the controls panel, CSS, script). Test: `tests/page.spec.mjs`.

**Interfaces:**
- Consumes: `recipes`, `active` (Task 1).
- Produces:
  - `setTab(name: "playground"|"genres")`. It shows `#ctlPlayground` or `#ctlGenres` (the two children of the controls panel) and marks the tab buttons `#tabPlayground` and `#tabGenres` with `aria-selected`.
  - `savePlayground()` and `restorePlayground()`. They snapshot and restore `P.rho, P.leak, P.bpm, P.thr`, the `loops` (kind and nodes) with the `hot` matrix, and `taps`, and they sync the slider DOM values and labels.
  - `RK.setTab` exposed.
- [ ] **Step 1: Failing tests:** `tabs switch panels` (after clicking Genres, `#ctlGenres` is visible and `#ctlPlayground` hidden), and `playground restored after genres`. For the second: set ρ to 1.1 and hotwire one ring, switch to genres, change `P.rho` and the loops, then switch back. Expect `P.rho == 1.1`, `loops.length == 1` with the same nodes, the `#rho` input value `"1.1"` and `RK.active.id == "playground"`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** a tab bar styled like `.btn`, with a selected state using `--accent`. The existing controls are wrapped in `#ctlPlayground`, and `#ctlGenres` starts as an empty placeholder. Also make the "D · L · B" legend line in the water panel say "Labels = neurons the current sound is listening to". Add `retap` to `hotwire(kind, len, retap = true)` so genres can wire rings without the Playground's tap reassignment.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Commit** with the message `feat: Playground/Genres tabs with Playground state restore`.

### Task 3: Genre framework, panel, and Techno

**Files:** Modify `docs/index.html`. Test: `tests/page.spec.mjs`.

**Interfaces:**
- Consumes: `voices`, `recipes`, `setTab`, `hotwire(kind, len, retap)`, `unwire`, `kick`, `pickNodes`.
- Produces:
  - The genre recipe shape: `{ id, name, blurb, fixed: string[], controls: string[], bpm: [min,def,max], rho, leak, rings: [kind,len][], tapSpec: {label: count}, tick(t, s16, sixteenth, V, G) }`. `G = { taps: {label: number[]}, energy: 0..1 }`.
  - `applyGenre(id)`. It sets `P.rho`, `P.leak` and `P.bpm` to the default, calls `rebuild()` and `unwire()`, wires each ring with `retap=false`, fills `G.taps` (ring nodes first, then `pickNodes`), sets `active`, kicks with 0.5 and renders the panel. `onBuild` re-runs `applyGenre(active.id)` when a genre is active.
  - New voices: `V.openHat(t, amp)`, `V.clap(t, amp)`, and `V.stab(t, notes: number[], cutoff, res, dur)`.
  - Water-view tap labels come from `G.taps` while a genre is active.
  - `RK.applyGenre`, `RK.G`.
- [ ] **Step 1: Failing tests:**
  - `techno keeps kick with dead network`: `applyGenre("techno")`, then `setX(zeros)`, then `runTicks(64)` has a kick at every step where `s16 % 4 == 0` (16 kicks) and an open hat at every `s16 % 4 == 2`.
  - `techno network moves hats`: compare the closed-hat count from `runTicks(64)` with the filter/hat taps set to +0.8 against −0.8. They must differ.
  - `genre applies settings`: `P.bpm == 132` and `P.leak == 0.08` after `applyGenre("techno")`.
  - `resize while genre active`: set `#size` to 50, then every node in `RK.G.taps` is `< 50` and `RK.active.id == "techno"`.
  - `genre before audio`: clicking the genre button and then the Play button gives `#status` the class `on`.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the `#ctlGenres` panel: four genre buttons, Play/Stop (`#genrePlay`, which calls `startAudio` and toggles muting by gating `schedule`), the blurb, two lists titled "Always plays" (`fixed`) and "The network controls" (`controls`), a Tempo slider clamped to `bpm[0]..bpm[2]`, and an Energy slider (0..1, default 0.5). Techno per the spec table: rho 0.98, leak 0.08, rings `[["osc",9]]`. The sixteenth-note closed hat fires when `x[hat] > 0.35 - 0.3*energy`. The stab and bass cutoff follows a slow filter tap (`200 + 3800*(x+1)/2`). The stab note comes from a tap on the minor scale. A clap is added when a perc tap is above its threshold.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Listen** in Arc (`open -b company.thebrowser.browser docs/index.html`). Tune the patterns and patches by ear. Rerun the tests.
- [ ] **Step 6: Commit** with the message `feat: genre framework, Genres panel, Techno`.

### Task 4: Acid, House, Goa

**Files:** Modify `docs/index.html`. Test: `tests/page.spec.mjs`.

**Interfaces:**
- Consumes: the Task 3 recipe shape, `applyGenre`, `V.openHat/clap/stab`.
- Produces: new voices `V.acid(t, note, accent: bool, slide: bool, cutoff, res, dur)`, which keeps one persistent saw → 2 lowpass → gain chain so that slides glide the pitch with `setTargetAtTime`, and `V.saw(t, note, cutoff, res, dur, delaySend)`, which adds one dotted-8th `DelayNode` with feedback 0.35 to the graph. Add `recipes.acid`, `recipes.house` and `recipes.goa` per the spec table. House swing: odd sixteenths are delayed by `(0.58-0.5)*2*sixteenth`.
- [ ] **Step 1: Failing tests (each genre on a fixed random `x` with seed-like values):**
  - `acid line follows network`: every `acid` note is in `root + scale`. Changing the pitch tap changes at least one note. Any event with `accent` has a higher cutoff than the same step without it. Kicks fall on every `s16%4==0`.
  - `house swing`: odd-step shaker event times are later than `s16*sixteenth` by `0.16*sixteenth` (±1e-9). Kick and clap positions are fixed (claps at `s16%16` in {4,12}).
  - `goa rolling bass`: bass at `s16%4` in {1,2,3}, never at 0. The kick is at 0. Lead notes are in Phrygian `[0,1,3,5,7,8,10]` relative to the root.
  - `energy extremes`: for each genre at energy 0 and at 1, `runTicks(64)` has no event with a NaN or non-finite numeric argument, and at energy 1 at least one network-controlled event happens.
- [ ] **Step 2: Run.** Expected: FAIL.
- [ ] **Step 3: Implement** the three recipes and the two voices.
- [ ] **Step 4: Run.** Expected: PASS.
- [ ] **Step 5: Listen** to each genre in Arc, tune, and rerun the tests.
- [ ] **Step 6: Commit** with the message `feat: Acid, House and Goa genres`.

### Task 5: Guide and README

**Files:** Modify `docs/index.html` (a "Genres" `<div>` in `.gcols` and a "Things to try" item) and `README.md` (a "Genres" section after "Hotwiring", plus a `tests/` row in the project layout).

- [ ] **Step 1:** Write the guide section: the four layers (backbone, sound, network controls, network settings), one line per genre on what the network controls, and that a later step will learn styles from MIDI. The text comes from the recipes' `controls`, so it isn't duplicated: render it from `recipes` into the guide.
- [ ] **Step 2:** Add a test, `guide lists all genres`: the `#how-it-works` text contains Techno, Acid, House and Goa.
- [ ] **Step 3:** Run all tests. Expected: PASS.
- [ ] **Step 4: Commit** with the message `docs: explain Genres in the guide and README`.
