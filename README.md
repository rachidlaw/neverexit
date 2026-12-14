# NEVEREXIT — The Idle Omniverse

A 60-skill idle RPG that runs in one static web page. Mine, smelt, chop wood, fish,
farm, cook and adventure **at the same time** (up to ten slots), level skills to **300**,
level your character to **200**, and come back up to **24 hours** later to offline
gains. Very low CPU by design: no server, no images, a 250 ms tick.

> You don't play it, then leave. You leave it running, and it keeps you.

## Run it

Just open the file — no build step, no dependencies:

```bash
open index.html        # macOS
# or serve it properly:
python3 -m http.server 8000   # then http://localhost:8000
```

Your save lives in `localStorage` for that origin. Export/Import buttons in the
top-right move it between browsers/machines as a JSON file.

## How to play (30 seconds)

1. Click **Mining** (left) → **Slot 1** on *Mine Copper Ore*. You're earning.
2. Reach **player levels 2 / 5 / 9 / 15 / 25 / 40 / 65 / 100 / 150** to unlock slots 2–10 (early slots come fast, later ones take real levels). Every skill has **30 tiers** to climb.
3. Run producers beside processors: **Mining + Smelting** (needs ore + coal),
   **Fishing + Cooking** (needs fish + crops), **Smelting + Woodcutting +
   Blacksmithing** (Forge Line synergy, +50% XP).
4. **Plant crops** in the Farm panel (you start with 10 plots; buy up to 40 with gold), harvest when ripe.
5. **Send your adventurer** into a zone — kills eat your cooked food for +25%
   rewards and train 8 combat skills at once. Death just means an early night.
6. Before closing the tab, pick an **offline stance** (Tended / Wild / Stockpile).
   Up to 24h of gains wait for you — more with Dreamwalking & Chronomancy.

Full design rationale, formulas and the measured 100–1000+ hour pacing:
see **DESIGN.md**.

## What's inside

- `index.html` — the whole game shell (open me)
- `js/data.js` — 60 skills × 30 tiers, 1,831 resources, 20 zones, 30 crops, synergies, quests
- `js/engine.js` — pure game logic: XP curves, tick loop, farm/combat, offline simulation, save/load
- `js/ui.js` — rendering/input (throttled DOM updates, 250 ms tick)
- `css/styles.css` — minimal dark theme, no assets
- `tests/run-tests.js` — headless engine tests + balance integration (`node tests/run-tests.js`)
- `tests/qa-browser.mjs` — browser QA script (start an action, plant a crop, screenshot)

## Systems at a glance

| | |
|---|---|
| Skills | **60** (Gathering, Crafting, Mind & Magic, Body & Combat, World & Tech, Living Arts), Lv **1–300**, **30 tiers each** (30 mineable ores, 30 woods, 30 fish, 30 crops…) |
| Player | Lv **1–300**, gates the 20 slots (1–10 easy to Lv150, 11–15 medium to 235, 16–20 medium-hard to 300) and 20 adventure zones |
| Simultaneous play | **20 work slots** for any skills, **plus Adventure on its own slot**; presets, per-slot task queues, auto-tier-upgrade, named synergies + Omni Stream |
| Farming | **30 real crops**, start with 10 plots and **buy up to 40** with gold, grow offline in real time |
| Shop | **Overclock Engines** — permanent ×2 (◆1K), ×3 (◆25K), ×4 (◆500K), ×5 (◆10M) game speed, bought in order; plus 10 helpers: auto-harvest, auto-plant, fertilizer rig, merchant seal, scholar's satchel, war saddle, heart charm, dream pillow, lucky horseshoe, farm automaton |
| Offline | **24h cap** (→72h), Camp Stances, analytic simulation, return report |
| Extras | Seasons (hourly rotation), Paradox Surges (×3 XP), Feast buff, Glitchcraft double-yields, 20 quests, sell-back floor prices, export/import saves |

## Tests

```bash
node tests/run-tests.js
```

14 engine tests (loops close: mine→smelt, fish+crop→cook; farm plant/harvest;
adventure kills; offline cap; save round-trip; no-NaN long tick) plus the printed
balance integration (Lv99 ≈ 26.4 focused hours raw, Lv300 ≈ 114.8;
all-60-to-300 ≈ 689 wall-hours on 10 slots before bonuses). Browser-verified: slot start,
inventory gains, planting, zero console errors.

No microtransactions, no ads, no energy timers, no fail states. Ever.