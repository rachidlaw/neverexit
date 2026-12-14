# NEVEREXIT — Game Design Document

**The idle omniverse.** A single-player browser idle RPG: 60 skills (levels 1–300),
a separate player level (1–200), up to ten simultaneous slots, real-time farming,
idle adventure zones, and up to 24h of offline gains — in one static page with no
server, no images, and a 250 ms tick (near-zero CPU/GPU).

---

## 1. Pillars

1. **Ten lives at once.** Mining, Smelting, Woodcutting, Fishing — running
   simultaneously, feeding each other. Slots unlock at player levels 3 and 10.
2. **Production is the game.** Processing skills consume other skills' outputs every
   cycle (ore+coal → ingots → gear; fish+crop → meals → combat food). The camp is a
   closed loop the player tunes, not a set of isolated grinds.
3. **Never punished.** No death penalty (retreat at 0 HP, loot kept), no spoilage,
   no energy, no timers that fail you. Stalled slots simply wait for inputs.
4. **Your absence is play, not a multiplier.** Choose an offline *stance* (Tended /
   Wild / Stockpile) before you leave; the return screen is a camp report.
5. **A thousand hours, honestly.** Measured with the shipped formulas (see §7):
   first Lv99 ≈ 36 focused slot-hours raw (≈24h with typical bonuses), all 60 skills
   to Lv99 ≈ 158 wall-hours on 10 slots, all 60 to Lv300 ≈ 689 wall-hours raw
   (real play is slower — slots stall, tiers lag, processing waits).

## 2. Core loops

- **Gather → Process → Gear/Feast → Adventure → better zones → rarer loot.**
  Adventure kills eat cooked food (+25% rewards, well-fed), so Cooking is combat
  infrastructure. Gear score from Blacksmithing/Tailoring/Leatherworking scales damage.
- **Plant → Harvest → Cook/Brew/Tailor.** 20 real crops (potato … grape) grow on
  wall-clock timers across 10 starting plots (buy up to 40); they keep growing offline.
- **Resonance tuning.** Running the right skills together names the moment:
  synergies (Forge Line, Harvest Table, Paradox Engine… +40–75% XP), pair
  resonances (+15%), Omni Stream (+15% for three different skills), plus a rotating
  hourly season (+30% to one skill family) and rare ×3 Paradox Surges.

## 3. Structure

| System | Shape |
|---|---|
| Skills | 60, in 6 categories (Gathering 8, Crafting 12, Mind & Magic 10, Body & Combat 9, World & Tech 11, Living Arts 10); each 1–300, 30 action tiers (unlock every 10 levels, last at 288) |
| Player level | 1–200, fed by 22% of all skill XP; gates the 10 slots (Lv 1/2/5/9/15/25/40/65/100/150 — easy early, growing steps late) and adventure zones (20 zones, Lv 1–191) |
| Slots | 20 work slots (1–10 easy, 11–15 medium, 16–20 medium-hard) + Adventure permanently on its own slot; presets, queues, auto-tier; echo-split for duplicate skills |
| Tiers | 30 per skill (unlock every 10 levels, last at 288); 1,831 resources total; headline skills (mining/wood/fish/farming/foraging/hunting/prospecting) have 30 handcrafted outputs each |
| Farming | 30 crops, 20s–40min grow times, 10 starting plots buyable to 40 with gold, Botany speeds growth, Computing ≥30 auto-harvests |
| Combat | 20 zones, boss every 25 kills, trains 8 combat skills per kill, retreat-not-death |
| Offline | 24h cap base (+1h per 4 Dreamwalking Lv, +1h per 8 Chronomancy Lv, max 72h); analytic batch simulation; stance-modified |
| Quests | 20-milestone ladder from "First Steps" to "The Level After Last" (player Lv200) |
| Economy | Sell anything at fixed floor prices; 1,831 resources; gold sinks: farm plots (250g, ×1.65 each, max 40) and the Shop's four permanent Overclock Engines (×2 ◆1K → ×3 ◆25K → ×4 ◆500K → ×5 ◆10M, bought in order; speed divides cycle/attack/growth durations everywhere incl. offline) — deliberately softlock-proof |

## 4. The unique mechanics (why it isn't a clone)

1. **Deca-Stream synergies** — loadouts are puzzles; named triples and distinct-skill breadth change behaviour, not just rates.
2. **Camp Stances** — offline identity is a choice with trade-offs (Tended 85% / Wild 100% / Stockpile 100% but no adventure).
3. **Combat eats your production** — a camp that only mines starves its adventurer.
4. **Living plots on a biological clock** — farming continues in every mode, attended or not.
5. **Paradox Surges & seasons** — the world itself occasionally/joyfully breaks its own XP rules.
6. **Glitchcraft** — a real skill whose level raises the chance every action in the game double-produces.

## 5. Art & tech direction

- **Minimal by design:** dark panels, one accent gold, system fonts, emoji-as-icons
  already on the player's device. No images, no audio files, no network calls.
- **Performance:** fixed 250 ms logic tick, DOM writes batched/throttled, inventory and
  cards re-render on signature change only. Offline runs are analytic (cycles computed
  per level segment), never simulated per-second.
- **Save:** localStorage JSON, autosaved every 5s and on unload; export/import JSON file.

## 6. Anti-softlock rules

Free to start (Mining T1 costs nothing); processing stalls rather than errors;
selling any resource yields gold; death = retreat; imports validated; old saves merge
forward over new defaults.

## 7. Balance (measured, `node tests/run-tests.js`)

XP curves: skill `next(L) = 30·L^1.85 + 80·L`, player `next(L) = 45·L^1.78 + 220·L`.
Effective XP/cycle = `tierXP · (1 + 0.04·(lvl−1)) · synergy/season/feast/paradox`.
Focused-slot integration, zero bonuses, always best available tier:

| Milestone | Hours (1 slot) |
|---|---|
| Skill Lv 10 | 0.9 |
| Skill Lv 50 | 14.7 |
| Skill Lv 99 | 26.4 |
| Skill Lv 150 | 57.5 |
| Skill Lv 300 | 114.8 |

Bonuses (synergies/feast/seasons/paradox/Glitchcraft) typically cut these by
30–40% in real play; up to ten parallel slots divide wall-clock further.

## 8. Roadmap (post-launch, in priority order)

1. **Hot Chain freshness** — fish/ore batches decay into "fresh/hot" bonuses for the
   processor running beside them; stale stock still works, just weaker.
2. **Proofs & Mutations** — at Lv 10/25/40/… pick 1 of 3 trade-offs per skill;
   loop-completion feats grant permanent rule unlocks.
3. **World Ages** — discovery currency from first-time finds spends on slots/quality
   of life, transforming the camp instead of resetting it.
4. **Slot 4–5 & task queues** — queued actions per slot for true afternoon-long setups.
5. Sound (synthesised, mutable), achievements export, cloud-save optional sync.