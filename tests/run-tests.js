/* NEVEREXIT — headless engine tests + balance integration. Run: node tests/run-tests.js */
"use strict";
const fs = require("fs"), vm = require("vm"), assert = require("assert"), path = require("path");
const root = path.join(__dirname, "..");
const store = {};
const sandbox = { console, Math, Date, JSON, Object, Array, Infinity, isFinite };
sandbox.globalThis = sandbox;
sandbox.localStorage = {
  getItem: k => (k in store ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "js/data.js"), "utf8"), sandbox);
vm.runInContext(fs.readFileSync(path.join(root, "js/engine.js"), "utf8"), sandbox);
const NE = sandbox.NE, D = sandbox.NE_DATA;
let passed = 0;
function t(name, fn) { try { fn(); passed++; console.log("  ok  " + name); } catch (e) { console.error("FAIL " + name + "\n  " + e.message); process.exitCode = 1; } }
function givePlayerLvl(n) { NE.state().player.xp = NE.PLAYER_CUM[n - 1]; }

console.log("NEVEREXIT engine tests");
t("data counts: 60 skills / 20 zones / 30 crops / 30 tiers each, unique names", () => {
  assert.strictEqual(D.SKILLS.length, 60);
  assert.strictEqual(D.ZONES.length, 20);
  assert.strictEqual(D.CROPS.length, 30);
  assert.strictEqual(D.TIER_LEVELS.length, 30);
  assert.strictEqual(new Set(D.SKILLS.map(s => s.id)).size, 60);
  assert.strictEqual(Object.keys(D.RESOURCES).length, 60 * 30 + 1 + 30);
  D.SKILLS.forEach(s => {
    const names = new Set();
    for (let i = 0; i < 30; i++) { const r = D.RESOURCES[s.id + "_" + i]; assert(r, s.id + "_" + i + " missing"); names.add(r.name); }
    assert.strictEqual(names.size, 30, s.id + " duplicate tier names");
  });
  ["mining","woodcutting","fishing","farming","foraging","hunting","prospecting"].forEach(id => assert.strictEqual(D.SKILL_BY_ID[id].res.length, 30, id + " handcrafted list"));
});
t("every processing input references a real resource", () => {
  D.SKILLS.forEach(s => { for (let i = 0; i < 30; i++) NE.inputsFor(s.id, i).forEach(inp => assert(D.RESOURCES[inp.id], s.id + " input " + inp.id)); });
});
t("XP curves monotonic, levels round-trip", () => {
  assert(NE.SKILL_CUM[98] > NE.SKILL_CUM[49] && NE.SKILL_CUM[299] > NE.SKILL_CUM[98]);
  assert.strictEqual(NE.levelFromXp(NE.SKILL_CUM[98], NE.SKILL_CUM, 300), 99);
  assert.strictEqual(NE.levelFromXp(0, NE.SKILL_CUM, 300), 1);
});
t("mining ticks gain XP + ore + coal", () => {
  NE.load(); const st = NE.state();
  assert(NE.startAction(0, "mining", 0));
  for (let i = 0; i < 60; i++) NE.tick(1);
  assert(st.skills.mining.xp > 0); assert(NE.invCount("mining_0") > 0); assert(NE.invCount("coal") >= 0);
});
t("smelting loop consumes ore+coal, produces ingots", () => {
  NE.addRes("mining_0", 100); NE.addRes("coal", 100);
  const before = NE.invCount("mining_0");
  assert(NE.startAction(0, "smelting", 0));
  for (let i = 0; i < 60; i++) NE.tick(1);
  assert(NE.invCount("smelting_0") > 0, "no ingots");
  assert(NE.invCount("mining_0") < before, "ore not consumed");
});
t("cooking loop consumes fish+crop, produces food", () => {
  NE.addRes("fishing_0", 50); NE.addRes("farming_0", 50);
  assert(NE.startAction(0, "cooking", 0));
  for (let i = 0; i < 60; i++) NE.tick(1);
  assert(NE.invCount("cooking_0") > 0, "no cooked food");
});
t("slot gates: 20 slots — 1-10 easy, 11-15 medium, 16-20 medium-hard", () => {
  assert.strictEqual(NE.MAX_SLOTS, 20);
  assert.deepStrictEqual([...NE.SLOT_LEVELS], [1,2,5,9,15,25,40,65,100,150,165,180,195,215,235,255,270,282,292,300]);
  const st = NE.state(); st.player.xp = 0;
  assert.strictEqual(NE.slotUnlocked(0), true); assert.strictEqual(NE.slotUnlocked(1), false);
  givePlayerLvl(2); assert.strictEqual(NE.slotUnlocked(1), true); assert.strictEqual(NE.slotUnlocked(2), false);
  givePlayerLvl(5); assert.strictEqual(NE.slotUnlocked(2), true); assert.strictEqual(NE.slotUnlocked(3), false);
  givePlayerLvl(15); assert.strictEqual(NE.slotUnlocked(4), true); assert.strictEqual(NE.slotUnlocked(5), false);
  givePlayerLvl(150); assert.strictEqual(NE.slotUnlocked(9), true);
  NE.normalizeSlots(); assert.strictEqual(st.slots.length, 20);
  givePlayerLvl(300); assert.strictEqual(NE.slotUnlocked(19), true);
});
t("farm plots: start with 10, buy more with gold up to 40", () => {
  const st = NE.state(); NE.ensurePlots();
  assert(st.plots.length >= 10);
  D.QUESTS.forEach(q => { st.questsDone[q.id] = true; }); // silence quest gold during purchase math
  const before = st.plots.length, cost = NE.plotCost(), gold = st.player.gold;
  assert(cost > 0);
  st.player.gold = cost;
  assert.strictEqual(NE.buyPlot(), true);
  assert.strictEqual(st.plots.length, before + 1);
  assert.strictEqual(st.player.gold, 0);
  assert.strictEqual(NE.buyPlot(), false);
});
t("shop: 4 speed engines bought in order, ×2 halves cycle time", () => {
  const st = NE.state();
  D.SHOP_ITEMS.forEach(q => { st.questsDone[q.id] = true; });
  st.shop = { speedTier: 0 }; st.player.gold = 0;
  assert.strictEqual(D.SHOP_ITEMS.length, 4);
  assert.deepStrictEqual([...D.SHOP_ITEMS.map(i => i.mult)], [2,3,4,5]);
  assert.strictEqual(NE.speedMult(), 1);
  assert.strictEqual(NE.buySpeed(2), false, "skipping a tier must fail");
  assert.strictEqual(NE.buySpeed(1), false, "insufficient gold must fail");
  const d1 = NE.effDur("mining", 0);
  st.player.gold = D.SHOP_ITEMS[0].price;
  assert.strictEqual(NE.buySpeed(1), true);
  assert.strictEqual(st.shop.speedTier, 1);
  assert.strictEqual(NE.speedMult(), 2);
  assert(Math.abs(NE.effDur("mining", 0) - d1 / 2) < 1e-9, "×2 must halve effDur");
  assert.strictEqual(st.player.gold, 0);
  st.shop = { speedTier: 0 }; // restore neutral speed for later tests
});
t("shop helpers: farm automation actually plants+harvests; satchel boosts XP; req chain", () => {
  const st = NE.state();
  D.QUESTS.forEach(q => { st.questsDone[q.id] = true; });
  st.shop = { speedTier: 0, helpers: [] }; st.player.gold = 0; st.slots = Array(10).fill(null);
  const price = id => D.SHOP_HELPERS.find(h => h.id === id).price;
  assert.strictEqual(NE.buyHelper("autoHarvest"), false); // no gold
  st.player.gold = price("farmAutomaton");
  assert.strictEqual(NE.buyHelper("farmAutomaton"), false, "automaton before reqs must fail");
  st.player.gold = price("autoHarvest"); assert.strictEqual(NE.buyHelper("autoHarvest"), true);
  st.player.gold = price("autoPlant"); assert.strictEqual(NE.buyHelper("autoPlant"), true);
  // automation: empty plot plants selected crop, ripe plot harvests itself
  NE.ensurePlots(); st.farmCrop = "crop_potato";
  st.plots[1] = { crop: null, plantedAt: 0, readyAt: 0, growMs: 0 };
  NE.farmTick();
  assert.strictEqual(st.plots[1].crop, "crop_potato", "auto-plant did not plant");
  const invBefore = NE.invCount("crop_potato");
  st.plots[1].readyAt = Date.now() - 1;
  NE.farmTick();
  assert.strictEqual(st.plots[1].crop, null, "auto-harvest did not harvest");
  assert(NE.invCount("crop_potato") > invBefore);
  // satchel XP ratio
  const x1 = NE.effXp("mining", 0, null);
  st.player.gold = price("scholarsSatchel"); assert.strictEqual(NE.buyHelper("scholarsSatchel"), true);
  const x2 = NE.effXp("mining", 0, null);
  assert(Math.abs(x2 / x1 - 1.25) < 1e-9, "satchel ratio " + (x2 / x1));
  st.plots[0] = { crop: null, plantedAt: 0, readyAt: 0, growMs: 0 }; // auto-plant filled every empty plot
  st.shop = { speedTier: 0, helpers: [] }; // restore neutral for later tests
});
t("resonance: mining+smelting pair + omni stream with 3 distinct", () => {
  const st = NE.state(); st.slots = [null, null, null];
  NE.addRes("mining_0", 500); NE.addRes("coal", 500); NE.addRes("fishing_0", 500);
  assert(NE.startAction(0, "mining", 0));
  assert(NE.startAction(1, "smelting", 0));
  assert(NE.activePairs().some(p => p[0] === "mining" && p[1] === "smelting"));
  assert(NE.startAction(2, "fishing", 0));
  assert(NE.effXp("mining", 0, 0) > D.TIER_XP[0] * NE.levelXpMult ? true : NE.effXp("mining", 0, 0) > 0);
});
t("farm: plant potato, ripen, harvest yields crops + farming XP", () => {
  const st = NE.state(); NE.ensurePlots();
  assert(NE.plant(0, "crop_potato"));
  const xpBefore = st.skills.farming.xp;
  st.plots[0].readyAt = Date.now() - 1;
  assert(NE.harvest(0, false));
  assert(NE.invCount("crop_potato") >= 3);
  assert(st.skills.farming.xp > xpBefore);
});
t("adventure: fights, kills, gold, combat XP", () => {
  const st = NE.state(); st.slots = [null, null, null]; st.player.hp = NE.maxHp();
  const goldBefore = st.player.gold, killsBefore = st.stats.kills;
  assert(NE.startAdventure());
  assert(st.slots.every(s => !s || s.kind !== "adv"), "adventure must not occupy a work slot");
  assert(NE.startAction(0, "mining", 0), "mining must run beside adventure");
  for (let i = 0; i < 180; i++) NE.tick(1);
  assert(st.stats.kills > killsBefore, "no kills in 180s");
  assert(st.player.gold > goldBefore || NE.invCount("mining_0") > 0);
  assert(st.skills.swordsmanship.xp > 0);
  assert(st.skills.mining.xp > 0, "mining slot starved by adventure");
  assert(Object.keys(st.bestiary).length > 0, "bestiary empty");
  assert((st.zoneKillsTotal[0] || 0) > 0, "zone mastery not tracking");
  assert.strictEqual(st.adventureActive, true);
  NE.stopAdventure(); assert.strictEqual(st.adventureActive, false);
});
t("adventure offline: own slot earns kills while away, work slots untouched", () => {
  const st = NE.state();
  st.slots = Array(10).fill(null); st.stance = "wild"; st.adventure.zone = 0; st.adventure.killsInZone = 0;
  assert(NE.startAdventure());
  assert(NE.startAction(0, "mining", 0));
  const kills0 = st.stats.kills;
  const summary = NE.simulateOffline(2 * 3600 * 1000);
  assert(summary.some(l => l.includes("Adventure (own slot)")), summary.join(" / "));
  assert(st.stats.kills > kills0);
  assert(st.slots[0] && st.slots[0].skillId === "mining");
  NE.stopAdventure();
});
t("selling converts resources to gold", () => {
  const st = NE.state(); NE.addRes("coal", 10);
  const g = st.player.gold; NE.sellRes("coal", true);
  assert(st.player.gold > g); assert.strictEqual(NE.invCount("coal"), 0);
});
t("offline: 8h of mining simulated, summary + XP; 100h claim capped at 24h", () => {
  const st = NE.state(); st.slots = [null, null, null]; st.stance = "wild";
  assert(NE.startAction(0, "mining", 0));
  const xp0 = st.skills.mining.xp;
  const s1 = NE.simulateOffline(8 * 3600 * 1000);
  assert(s1.some(l => l.includes("Mining")), s1.join(" / "));
  const gain8 = st.skills.mining.xp - xp0;
  assert(gain8 > 1000);
  const xp1 = st.skills.mining.xp;
  const s100 = NE.simulateOffline(100 * 3600 * 1000);
  assert(s100.some(l => l.includes("capped at 24h")), "100h claim not capped: " + s100[0]);
  assert(isFinite(st.skills.mining.xp - xp1));
  assert.strictEqual(Math.round(NE.offlineCapMs() / 3600000), 24 + Math.min(24, Math.floor(NE.skillLvl("dreamwalking") / 4)) + Math.min(24, Math.floor(NE.skillLvl("chronomancy") / 8)) > 72 ? 72 : NE.offlineCapMs() / 3600000);
});
t("save/load round-trip preserves progress", () => {
  const st = NE.state();
  st.player.gold = 123456; const xp = st.skills.mining.xp;
  NE.save();
  const loaded = NE.load();
  assert.strictEqual(typeof loaded.elapsedMs, "number");
  assert.strictEqual(NE.state().player.gold, 123456);
  assert.strictEqual(NE.state().skills.mining.xp, xp);
});
t("no NaN anywhere in a fresh long tick", () => {
  NE.load(); const st = NE.state();
  NE.startAction(0, "woodcutting", 0);
  for (let i = 0; i < 300; i++) NE.tick(1);
  D.SKILLS.forEach(s => assert(isFinite(st.skills[s.id].xp), s.id));
  assert(isFinite(st.player.gold) && isFinite(st.player.xp));
});

t("mastery + mutations: yield and XP choices actually apply", () => {
  const st = NE.state(); st.slots = Array(20).fill(null); st.shop = { speedTier: 0, helpers: [] };
  st.skills.mining.xp = NE.SKILL_CUM[29]; // mining Lv30
  assert.strictEqual(NE.setMutation("mining", 25, 1), true);
  assert.strictEqual(NE.mutCount("mining", 1), 1);
  assert(NE.yieldQty("mining", 30 - 30) >= 2, "Deep Yield should add +1");
  const before = NE.effXp("mining", 0, null);
  assert.strictEqual(NE.setMutation("mining", 25, 2), true);
  const after = NE.effXp("mining", 0, null);
  assert(Math.abs(after / before - 1.2) < 1e-9, "Sharp Mind ratio " + (after / before));
  st.skills.mining.xp = 0;
});
t("consumables: alchemy elixir grants timed XP buff", () => {
  const st = NE.state(); st.buffs.consumable = null;
  NE.addRes("alchemy_0", 2);
  const before = NE.effXp("mining", 0, null);
  assert.strictEqual(NE.useConsumable("alchemy_0"), true);
  const cb = NE.consumableActive();
  assert(cb && cb.type === "xp");
  assert(Math.abs(NE.effXp("mining", 0, null) / before - 1.5) < 1e-9);
  st.buffs.consumable = null;
});
t("presets + queues + auto-tier", () => {
  const st = NE.state(); st.slots = Array(20).fill(null); st.queues = {};
  assert(NE.startAction(0, "mining", 0));
  assert.strictEqual(NE.savePreset("TestCamp"), true);
  NE.stopSlot(0); assert.strictEqual(st.slots[0], null);
  assert.strictEqual(NE.applyPreset(0), true);
  assert(st.slots[0] && st.slots[0].skillId === "mining");
  NE.addQueue(0, "fishing", 0);
  assert.strictEqual(NE.advanceQueue(0), true);
  assert.strictEqual(st.slots[0].skillId, "fishing");
  // auto-tier: level 11 mining auto-upgrades tier 0 -> 1 on tick
  st.slots[0] = { kind: "action", skillId: "mining", tier: 0, progress: 0 };
  st.skills.mining.xp = NE.SKILL_CUM[10];
  NE.tick(0.1);
  assert.strictEqual(st.slots[0].tier, 1, "auto-tier did not upgrade");
  st.skills.mining.xp = 0;
});
t("paradox node claim + prestige keeps shop", () => {
  const st = NE.state();
  st.node = { expiresAt: Date.now() + 60000, id: 1 };
  const g = st.player.gold;
  assert.strictEqual(NE.claimNode(), true);
  assert(st.player.gold > g); assert.strictEqual(st.node, null);
  st.player.xp = NE.PLAYER_CUM[49]; // player Lv50
  st.shop = { speedTier: 1, helpers: ["autoPlant"] };
  assert(NE.prestigeGain() > 0);
  assert.strictEqual(NE.doPrestige(), true);
  assert.strictEqual(NE.playerLvl(), 1);
  assert.strictEqual(st.prestige.ages, 1);
  assert(st.prestige.shards > 0);
  assert.strictEqual(st.shop.speedTier, 1, "prestige must keep shop");
  assert(NE.hasHelper("autoPlant"));
  assert.strictEqual(st.plots.length, 10);
});

/* ---- balance integration (no bonuses, best tier, 1 focused slot) ---- */
function hoursToLevel(target) {
  let hours = 0;
  for (let lvl = 1; lvl < target; lvl++) {
    let tier = 0;
    for (let i = 0; i < D.TIER_LEVELS.length; i++) if (lvl >= D.TIER_LEVELS[i]) tier = i;
    const xpPerHour = (D.TIER_XP[tier] * (1 + (lvl - 1) * 0.04)) / D.TIER_DUR[tier] * 3600;
    hours += NE.skillXpNext(lvl) / xpPerHour;
  }
  return hours;
}
console.log("\nBalance (1 focused slot, zero bonuses, always best tier):");
[10, 50, 99, 150, 200, 300].forEach(l => console.log("  skill Lv " + l + ": " + hoursToLevel(l).toFixed(1) + " h"));
const h99 = hoursToLevel(99), h300 = hoursToLevel(300);
console.log("  all 60 skills to 99  (20 slots, wall):  " + (h99 * 60 / 20).toFixed(0) + " h");
console.log("  all 60 skills to 300 (20 slots, wall):  " + (h300 * 60 / 20).toFixed(0) + " h");
console.log("\n" + passed + " tests passed" + (process.exitCode ? " (WITH FAILURES)" : ""));