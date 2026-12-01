# Genres tab: Techno, Acid, House, Goa

Short design. Approved in conversation on 2026-11-27.

## Why

Chris wants to understand echo state networks better by experimenting with them, and to hear the network play in a recognisable style. The current page (Playground) stays as the open sandbox. A new **Genres** tab plays the same network as Techno, Acid, House or Goa.

The key idea: a genre's character is mostly in its rhythm, its sound and what changes over time, not in its notes. In the Playground the network decides everything: whether the kick hits and every pitch. A genre recipe splits the music into:

1. **Backbone:** fixed patterns the genre always keeps (for example a kick on every beat).
2. **Sound:** the synth and drum voices of the genre.
3. **Network controls:** the knobs the network turns. This is what makes it feel alive and lets the keys steer it.
4. **Network settings:** ρ, leak rate and hotwired rings, chosen so the network moves at the genre's pace.

## Goals

- A Genres tab in `docs/index.html` with four genres. Picking one makes the network play in that style straight away.
- The keys Q to P still push the network, and you can hear it change the groove.
- Each genre shows in plain words what is fixed and what the network controls, so you learn while you listen.
- The water view labels the neurons a genre is listening to.
- The Playground sounds and behaves exactly as it does today.

## Non-goals

- Learned styles (training the output layer on MIDI). This is the planned next step, and the recipe structure should leave room for it.
- Genre presets in the Python/Sardine version.
- Arrangement (intros, breakdowns, drops lasting minutes). At most a simple build driven by the network.

## Anti-goals

- Genres that sound like a fixed loop with the network barely audible. The network's part has to be obvious, and the keys have to matter.
- Breaking the single self-contained file, or adding a build step or dependencies.

## Approaches considered

1. **One page, two tabs sharing one network. Chosen.** The sequencer reads its rules from a recipe object, and the Playground becomes one recipe. Both tabs share the network, the water view and the keys, so switching tabs restyles the live network.
2. A separate `genres.html`. Rejected: it duplicates the network and audio code, the two copies would drift apart, and you lose switching styles live.
3. Learned readouts trained on MIDI. Deferred to a later step and built on approach 1.

## Design

**Tabs.** "Playground" and "Genres" switch the right-hand control panel. The water view, trace and keys are shared. Leaving the Playground saves its settings (ρ, leak, tempo, rings) and returning restores them.

**Genres panel.** Four genre buttons, a Play/Stop button, a one-line description, a short "fixed / network controls" list, and two sliders: **Tempo** (limited to the genre's range) and **Energy** (how freely the network may act: it lowers thresholds and widens the filter and note ranges).

**Picking a genre** sets ρ, leak and tempo, unwires and hotwires the genre's rings, chooses the tap neurons and kicks the network.

**Recipes (builder's starting point, tune by ear):**

| Genre | Tempo | Backbone (fixed) | Sound | Network controls | Network settings |
|---|---|---|---|---|---|
| Techno | 128–136, default 132 | Kick every beat, open hat on the offbeats | Dark rumble bass, short noise hats, a resonant stab | Hat density on 16ths, slow filter sweep on the stab and bass, occasional clap or percussion, stab note | Low leak (about 0.08) for slow changes over many bars, ρ about 0.98, one long oscillator ring |
| Acid | 120–130, default 126 | 909-style kick every beat, clap on 2 and 4, offbeat hat | 303-style bass: saw through a resonant low-pass, accents, slides | The 303 line: per 16th, rest or note, pitch on the scale, accent, slide. One slow neuron turns the cutoff and resonance (the "knob") | Leak about 0.25, ρ about 1.0, two oscillator rings of different lengths |
| House | 118–126, default 122 | Kick every beat, clap on 2 and 4, offbeat open hat, swung 16th shaker | Minor 7th/9th chord stabs, round bass, swing about 58% | Where the stabs fall (syncopated slots), which chord of a short progression, stab filter, bass octave jumps | Leak about 0.2, a latch for the chord choice plus an oscillator |
| Goa | 140–150, default 145 | Kick every beat, rolling bass on the three 16ths after each kick | Saw bass, bright detuned saw lead with dotted-8th delay, Phrygian scale | Lead arpeggio notes and on/off gating, lead filter and resonance, bass pitch changes, a build that opens the filter as energy rises | Higher leak (about 0.4) for fast note changes, ρ about 1.02, 3- and 5-node oscillator rings |

**Code shape.** Keep the network code unchanged. Add a recipe interface `{ id, name, blurb, fixed[], controls[], bpm: [min, def, max], rho, leak, rings, taps(), tick(t, step16, net) }`. `schedule()` calls the active recipe's `tick`. The Playground recipe's `tick` is today's scheduling code. Taps carry labels so the water view can show them (for example D, B, L, F for filter). New voices (303 bass, chord stab, saw lead with delay, open hat, clap) go next to the existing ones.

**Guide.** Add a "Genres" section to How it works, and a few lines to the README.

## Left to the builder

- Exact patterns, synth patches and thresholds, tuned by listening.
- The tab styling, matching the existing panel look.
- Verification: the page loads with no console errors, the Playground still schedules the same way, and each genre plays with the network audibly in control (checked in the browser by Chris).

Spec lives in `specs/` and not in `docs/`, because `docs/` is the published GitHub Pages site.
