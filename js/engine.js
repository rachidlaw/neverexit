/* NEVEREXIT — engine.js : pure game logic (no DOM except storage/key helpers).
   Tick-driven, analytic offline simulation, localStorage save.          */
(function (global) {
  "use strict";
  var D = global.NE_DATA;
  var SAVE_KEY = "neverexit_save_v1";
  var MAX_SKILL_LVL = 300, MAX_PLAYER_LVL = 300;

  /* ---------- XP curves ---------- */
  function skillXpNext(lvl) { return Math.round(30 * Math.pow(lvl, 1.85) + 80 * lvl); }   // from lvl -> lvl+1
  function playerXpNext(lvl) { return Math.round(45 * Math.pow(lvl, 1.78) + 220 * lvl); }
  var SKILL_CUM = [0], PLAYER_CUM = [0], i;
  for (i = 1; i <= MAX_SKILL_LVL; i++) SKILL_CUM[i] = SKILL_CUM[i - 1] + skillXpNext(i);
  for (i = 1; i <= MAX_PLAYER_LVL; i++) PLAYER_CUM[i] = PLAYER_CUM[i - 1] + playerXpNext(i);
  function cumTo(cum, lvl) { return cum[Math.min(lvl, cum.length - 1)]; } // cum xp needed to BE lvl (cum[1]=cost 1->2?) see below
  /* CUM[lvl] = total xp to reach lvl+1 from 1. Level from xp: */
  function levelFromXp(xp, cum, maxLvl) {
    var lo = 1, hi = maxLvl;
    while (lo < hi) {
      var mid = (lo + hi + 1) >> 1;
      if (cum[mid - 1] <= xp) lo = mid; else hi = mid - 1;
    }
    return lo;
  }
  function xpInto(xp, cum, lvl) { return xp - cum[lvl - 1]; }
  function xpNeededForNext(cum, lvl) { return cum[lvl] - cum[lvl - 1]; }

  /* ---------- state ---------- */
  function newSkill() { return { xp: 0, actions: 0 }; }
  function newGame(now) {
    var skills = {};
    D.SKILLS.forEach(function (s) { skills[s.id] = newSkill(); });
    return {
      v: 1, createdAt: now, lastSeen: now,
      player: { xp: 0, gold: 40, hp: 90 },
      skills: skills, inv: {},
      slots: new Array(20).fill(null),
      mastery: {}, mutations: {}, presets: [], queues: {},
      prestige: { ages: 0, shards: 0, spent: {} },
      bestiary: {}, zoneKillsTotal: {}, offlineHistory: [], node: null,
      soundOn: true, autoTier: true,
      plots: [], farmCrop: "crop_potato",
      adventureActive: false,
      adventure: { zone: 0, killsInZone: 0, enemyName: "", enemyHp: 1, enemyMax: 1, boss: false, atkT: 0, enemyT: 0, paused: false },
      questsDone: {}, stance: "tended", shop: { speedTier: 0, helpers: [] },
      buffs: { paradoxUntil: 0, feastUntil: 0, consumable: null },
      stats: { actions: 0, kills: 0, harvests: 0, playSeconds: 0, totalSkillXp: 0, paradoxes: 0, plotsBought: 0 },
      events: []
    };
  }
  var state = null;
  function skillLvl(id) { var s = state.skills[id]; return s ? levelFromXp(s.xp, SKILL_CUM, MAX_SKILL_LVL) : 1; }
  function playerLvl() { return levelFromXp(state.player.xp, PLAYER_CUM, MAX_PLAYER_LVL); }
  var SLOT_LEVELS = [1, 2, 5, 9, 15, 25, 40, 65, 100, 150, 165, 180, 195, 215, 235, 255, 270, 282, 292, 300]; // 1-10 easy, 11-15 medium, 16-20 medium-hard
  var MAX_SLOTS = SLOT_LEVELS.length;
  var MIN_PLOTS = 10, MAX_PLOTS = 40;
  function slotUnlocked(idx) { return playerLvl() >= SLOT_LEVELS[idx || 0]; }
  function normalizeSlots() {
    if (!state.slots) state.slots = [];
    while (state.slots.length < MAX_SLOTS) state.slots.push(null);
    state.slots.length = MAX_SLOTS;
  }
  function ensurePlots() {
    if (!state.plots) state.plots = [];
    while (state.plots.length < MIN_PLOTS) state.plots.push({ crop: null, plantedAt: 0, readyAt: 0, growMs: 0 });
    if (state.plots.length > MAX_PLOTS) state.plots.length = MAX_PLOTS;
  }
  function plotCost() {
    var owned = Math.max(MIN_PLOTS, (state.plots || []).length);
    return owned >= MAX_PLOTS ? null : Math.round(250 * Math.pow(1.65, owned - MIN_PLOTS));
  }
  function buyPlot() {
    ensurePlots();
    var cost = plotCost();
    if (cost === null) { log("Farm is at maximum size (" + MAX_PLOTS + " plots)."); return false; }
    if (state.player.gold < cost) { log("A new plot costs ◆ " + fmt(cost) + " gold. You have ◆ " + fmt(state.player.gold) + ". Sell surplus or finish quests."); return false; }
    state.player.gold -= cost;
    state.plots.push({ crop: null, plantedAt: 0, readyAt: 0, growMs: 0 });
    state.stats.plotsBought = (state.stats.plotsBought || 0) + 1;
    log("🌾 Bought a farm plot for ◆ " + fmt(cost) + " — " + state.plots.length + " plots now.");
    checkQuests();
    return true;
  }

  function log(msg) {
    state.events.unshift(msg);
    if (state.events.length > 40) state.events.length = 40;
  }

  /* ---------- inventory / resources ---------- */
  function invCount(id) { return state.inv[id] || 0; }
  function addRes(id, n) { if (n <= 0) return; state.inv[id] = (state.inv[id] || 0) + n; }
  function removeRes(id, n) { state.inv[id] = Math.max(0, (state.inv[id] || 0) - n); if (state.inv[id] === 0) delete state.inv[id]; }
  function resName(id) { var r = D.RESOURCES[id]; return r ? r.name : id; }
  function sellRes(id, all) {
    var n = invCount(id), r = D.RESOURCES[id];
    if (!r || n <= 0) return 0;
    var qty = all ? n : 1;
    var cbG = consumableActive();
    var gold = Math.round(qty * r.value * (hasHelper("merchantsSeal") ? 1.5 : 1) * (1 + ageLvl("goldenAge") * 0.25) * (cbG && cbG.type === "gold" ? cbG.mult : 1));
    removeRes(id, qty); state.player.gold += gold;
    log("Sold " + fmt(qty) + "× " + r.name + " for " + fmt(gold) + " gold.");
    checkQuests();
    return gold;
  }
  function bestFood() {
    var best = null;
    Object.keys(state.inv).forEach(function (id) {
      var r = D.RESOURCES[id];
      if (r && r.kind === "food" && invCount(id) > 0 && (!best || r.tier > D.RESOURCES[best].tier)) best = id;
    });
    return best;
  }
  function worstFood() {
    var best = null;
    Object.keys(state.inv).forEach(function (id) {
      var r = D.RESOURCES[id];
      if (r && r.kind === "food" && invCount(id) > 0 && (!best || r.tier < D.RESOURCES[best].tier)) best = id;
    });
    return best;
  }

  /* ---------- XP grants ---------- */
  function addPlayerXp(amt) {
    if (amt <= 0) return 0;
    var before = playerLvl();
    state.player.xp += amt;
    var after = playerLvl();
    if (after > before) {
      log("⭐ Player level " + after + "!" + (after === 3 ? " Slot 2 unlocked." : "") + (after === 10 ? " Slot 3 unlocked." : ""));
      ensurePlots();
    }
    return after - before;
  }
  function addSkillXp(id, amt, silent) {
    if (amt <= 0 || !state.skills[id]) return 0;
    var before = skillLvl(id);
    state.skills[id].xp += amt;
    state.stats.totalSkillXp += amt;
    var after = skillLvl(id);
    if (after > before && !silent) {
      log(D.SKILL_BY_ID[id].icon + " " + D.SKILL_BY_ID[id].name + " level " + after + (after % 10 === 0 ? " — new tiers may be unlocked!" : ""));
    }
    addPlayerXp(Math.round(amt * 0.22));
    return after - before;
  }

  /* ---------- seasons / buffs ---------- */
  function seasonIdx(now) { return Math.floor((now || Date.now()) / 3600000) % 4; }
  function season() { return D.SEASONS[seasonIdx()]; }
  function paradoxActive(now) { return state.buffs.paradoxUntil > (now || Date.now()); }
  function feastActive(now) { return state.buffs.feastUntil > (now || Date.now()); }

  /* ---------- synergy & resonance ---------- */
  var PAIRS = [
    ["mining","smelting","Hot Seam: mining & smelting feed each other","mining"],
    ["fishing","cooking","Shore Kitchen: fresh catch, cooked at source","cooking"],
    ["woodcutting","smelting","Charcoal Draw: timber feeds the furnace","smelting"],
    ["farming","cooking","Garden Pot: fresh crops straight to the pot","cooking"],
    ["hunting","leatherworking","Full Use: pelts to leather, immediately","leatherworking"],
    ["fishing","farming","Pond Fertilizer: catch composts the field","farming"],
    ["mining","woodcutting","Clearing: felled trees expose richer seams","mining"]
  ];
  function activeSkillIds() {
    var set = {};
    state.slots.forEach(function (sl) { if (sl) set[sl.kind === "adv" ? "adventure" : sl.skillId] = true; });
    if (state.adventureActive) set["adventure"] = true;
    return set;
  }
  function activeSynergies() {
    var set = activeSkillIds(), out = [];
    D.SYNERGIES.forEach(function (sy) {
      if (sy.skills.every(function (id) { return set[id]; })) out.push(sy);
    });
    return out;
  }
  function activePairs() {
    var set = activeSkillIds(), out = [];
    PAIRS.forEach(function (p) { if (set[p[0]] && set[p[1]]) out.push(p); });
    return out;
  }
  function synergyBonusFor(skillId) {
    var b = 0, set = activeSkillIds();
    activeSynergies().forEach(function (sy) { if (sy.skills.indexOf(skillId) >= 0) b += sy.bonus; });
    activePairs().forEach(function (p) { if (p[3] === skillId) b += 0.15; });
    var distinct = state.slots.filter(function (s) { return s && s.kind === "action"; });
    var ids = distinct.map(function (s) { return s.skillId; });
    var uniq = {}; ids.forEach(function (x) { uniq[x] = 1; });
    var nUniq = Object.keys(uniq).length;
    if (nUniq >= 3) b += Math.min(0.45, 0.15 + 0.03 * (nUniq - 3)) * (1 + ageLvl("omniMastery") * 0.5); // Omni Stream × age bonus
    return b;
  }
  function duplicateFactor(slotIdx) {
    var sl = state.slots[slotIdx];
    if (!sl || sl.kind !== "action") return 1;
    var count = 0;
    state.slots.forEach(function (s) { if (s && s.kind === "action" && s.skillId === sl.skillId) count++; });
    return count > 1 ? 1 / count + 0.25 : 1; // echo-split: parallel same-skill training is damped
  }

  /* ---------- actions ---------- */
  function tierUnlocked(skillId, tier) { return skillLvl(skillId) >= D.TIER_LEVELS[tier]; }
  function inputsFor(skillId, tier) {
    var sk = D.SKILL_BY_ID[skillId];
    if (!sk.proc) return [];
    function R(from, q) { return { id: from + "_" + tier, qty: q }; }
    if (skillId === "smelting") return [R("mining", 2), { id: "coal", qty: 1 }];
    if (skillId === "cooking") return [R("fishing", 1), R("farming", 1)];
    if (skillId === "blacksmithing") return [R("smelting", 2), R("woodcutting", 1)];
    if (skillId === "engineering") return [R("smelting", 1), R("carpentry", 1)];
    if (skillId === "jewelcrafting") return [R("prospecting", 1), R("smelting", 1)];
    if (skillId === "enchanting") return [R("runecrafting", 1), R("prospecting", 1)];
    var froms = sk.from || [];
    return froms.map(function (f, idx) { return R(f, froms.length > 1 ? 1 : 2); });
  }
  function canAfford(inputs) {
    for (var k = 0; k < inputs.length; k++) if (invCount(inputs[k].id) < inputs[k].qty) return inputs[k];
    return null;
  }
  function levelXpMult(id) { return 1 + (skillLvl(id) - 1) * 0.04; }
  function effXp(skillId, tier, slotIdx) {
    var v = D.TIER_XP[tier] * levelXpMult(skillId);
    v *= 1 + synergyBonusFor(skillId);
    if (season().skill === skillId || (season().cat && D.SKILL_BY_ID[skillId] && season().skill === skillId)) v *= 1.3;
    if (skillId === "music") v *= 1; // music boosts others below
    v *= 1 + Math.min(0.30, skillLvl("music") * 0.001);
    if (feastActive()) v *= 1.25;
    if (hasHelper("scholarsSatchel")) v *= 1.25;
    v *= 1 + masteryLevel(skillId, tier) * 0.002;
    v *= Math.pow(1.2, mutCount(skillId, 2));
    v *= 1 + ageLvl("wisdom") * 0.1;
    var cbXp = consumableActive();
    if (cbXp && cbXp.type === "xp") v *= cbXp.mult;
    if (paradoxActive()) v *= 3;
    if (slotIdx !== undefined && slotIdx !== null) v *= duplicateFactor(slotIdx);
    return v;
  }
  function normalizeShop() {
    if (!state.shop) state.shop = { speedTier: 0, helpers: [] };
    if (!Array.isArray(state.shop.helpers)) state.shop.helpers = [];
    if (!state.mastery) state.mastery = {};
    if (!state.mutations) state.mutations = {};
    if (!Array.isArray(state.presets)) state.presets = [];
    if (!state.queues) state.queues = {};
    if (!state.prestige) state.prestige = { ages: 0, shards: 0, spent: {} };
    if (!state.prestige.spent) state.prestige.spent = {};
    if (!state.bestiary) state.bestiary = {};
    if (!state.zoneKillsTotal) state.zoneKillsTotal = {};
    if (!Array.isArray(state.offlineHistory)) state.offlineHistory = [];
    if (state.soundOn === undefined) state.soundOn = true;
    if (state.autoTier === undefined) state.autoTier = true;
  }
  function masteryLevel(skillId, tier) {
    normalizeShop();
    var xp = state.mastery[skillId + "_" + tier] || 0;
    return Math.min(99, Math.floor(Math.pow(xp / 120, 0.55)));
  }
  function mutCount(skillId, choice) {
    normalizeShop();
    var n = 0;
    Object.keys(state.mutations).forEach(function (k) { if (k.indexOf(skillId + "_") === 0 && state.mutations[k] === choice) n++; });
    return n;
  }
  function setMutation(skillId, milestone, choice) {
    normalizeShop();
    if (skillLvl(skillId) < milestone) { log("🔒 " + D.SKILL_BY_ID[skillId].name + " mutation at Lv " + milestone + " — you're Lv " + skillLvl(skillId) + "."); return false; }
    state.mutations[skillId + "_" + milestone] = choice;
    log("🧬 " + D.SKILL_BY_ID[skillId].name + " mutation (Lv " + milestone + "): " + D.MUT_CHOICES[choice].name + " — " + D.MUT_CHOICES[choice].desc);
    return true;
  }
  function ageLvl(id) { return (state && state.prestige && state.prestige.spent && state.prestige.spent[id]) || 0; }
  function consumableActive() {
    var c = state && state.buffs ? state.buffs.consumable : null;
    return c && c.until > Date.now() ? c : null;
  }
  function isConsumable(resId) {
    var parts = String(resId).split("_");
    return parts.length === 2 && !!D.CONSUMABLE_DEFS[parts[0]];
  }
  function useConsumable(resId) {
    var parts = String(resId).split("_");
    var def = D.CONSUMABLE_DEFS[parts[0]];
    if (!def) return false;
    if (invCount(resId) < 1) { log("No " + resName(resId) + " to use."); return false; }
    removeRes(resId, 1);
    var durMs = (120 + parseInt(parts[1], 10) * 90) * 1000;
    state.buffs.consumable = { type: def.buff, mult: def.mult, until: Date.now() + durMs, label: def.label };
    log("🧪 Used " + resName(resId) + " — " + def.label + " (×" + def.mult + " " + def.buff + ") for " + fmtDuration(durMs / 1000) + ".");
    return true;
  }
  function prestigeGain() {
    if (playerLvl() < 50) return 0;
    var n300 = D.SKILLS.filter(function (s) { return skillLvl(s.id) >= 300; }).length;
    return 10 + Math.floor(playerLvl() / 10) + n300 * 25 + ((state.prestige && state.prestige.ages) || 0) * 5;
  }
  function doPrestige() {
    normalizeShop();
    var gain = prestigeGain();
    if (gain <= 0) { log("Prestige needs player level 50. You're Lv " + playerLvl() + "."); return false; }
    var keep = { shop: state.shop, presets: state.presets, mastery: state.mastery, mutations: state.mutations,
      bestiary: state.bestiary, zoneKillsTotal: state.zoneKillsTotal, offlineHistory: state.offlineHistory,
      soundOn: state.soundOn, autoTier: state.autoTier, stance: state.stance, playSeconds: state.stats.playSeconds };
    var ages = state.prestige.ages + 1, shards = state.prestige.shards + gain, spent = state.prestige.spent;
    var fresh = newGame(Date.now());
    Object.keys(state).forEach(function (k) { delete state[k]; });
    Object.assign(state, fresh);
    Object.assign(state, keep);
    state.stats.playSeconds = keep.playSeconds;
    state.prestige = { ages: ages, shards: shards, spent: spent };
    state.events = fresh.events;
    ensurePlots();
    log("🌟 WORLD AGE " + ages + " — the world is new, your wisdom remains. +" + gain + " Age Shards. Shop, mastery, mutations and presets kept.");
    return true;
  }
  function buyAgeUpgrade(id) {
    normalizeShop();
    var def = null;
    D.AGE_UPGRADES.forEach(function (u) { if (u.id === id) def = u; });
    if (!def) return false;
    var lvl = ageLvl(id);
    if (lvl >= def.max) { log(def.name + " is maxed."); return false; }
    var cost = def.baseCost * (lvl + 1);
    if (state.prestige.shards < cost) { log(def.name + " level " + (lvl + 1) + " costs ◆ " + cost + " Age Shards. You have " + state.prestige.shards + ". Prestige (player Lv50+) to earn more."); return false; }
    state.prestige.shards -= cost;
    state.prestige.spent[id] = lvl + 1;
    log("🌟 " + def.icon + " " + def.name + " Lv " + (lvl + 1) + " — " + def.desc);
    return true;
  }
  function hasHelper(id) { normalizeShop();
      normalizeAdventure(); return state.shop.helpers.indexOf(id) >= 0; }
  function buyHelper(id) {
    normalizeShop();
      normalizeAdventure();
    var item = null;
    D.SHOP_HELPERS.forEach(function (h) { if (h.id === id) item = h; });
    if (!item) return false;
    if (hasHelper(id)) { log("You already own " + item.name + "."); return false; }
    if (item.req) {
      var missing = item.req.filter(function (r) { return !hasHelper(r); });
      if (missing.length) { log(item.name + " needs: " + missing.map(function (r) { var n = r; D.SHOP_HELPERS.forEach(function (h) { if (h.id === r) n = h.name; }); return n; }).join(" + ") + "."); return false; }
    }
    if (state.player.gold < item.price) { log(item.name + " costs ◆ " + fmt(item.price) + " gold. You have ◆ " + fmt(state.player.gold) + "."); return false; }
    state.player.gold -= item.price;
    state.shop.helpers.push(id);
    log(item.icon + " " + item.name + " installed. " + item.desc);
    checkQuests();
    return true;
  }
  function speedMult() {
    var t = state && state.shop ? (state.shop.speedTier || 0) : 0;
    return D.SHOP_ITEMS[t - 1] ? D.SHOP_ITEMS[t - 1].mult : 1;
  }
  function buySpeed(tierIdx) {
    // tierIdx is 1..4 (the SHOP_ITEMS index + 1). Must buy in order.
    if (!state.shop) state.shop = { speedTier: 0 };
    var item = D.SHOP_ITEMS[tierIdx - 1];
    if (!item) return false;
    if (state.shop.speedTier >= tierIdx) { log("You already own the ×" + item.mult + " Overclock Engine."); return false; }
    if (state.shop.speedTier !== tierIdx - 1) { log("Buy the engines in order — next up is the ×" + D.SHOP_ITEMS[state.shop.speedTier].mult + " engine."); return false; }
    if (state.player.gold < item.price) { log("The ×" + item.mult + " Overclock Engine costs ◆ " + fmt(item.price) + " gold. You have ◆ " + fmt(state.player.gold) + " — sell surplus to fund it."); return false; }
    state.player.gold -= item.price;
    state.shop.speedTier = tierIdx;
    log(item.icon + " Overclock Engine Mk " + ["II","III","IV","V"][tierIdx - 1] + " installed — game speed now ×" + item.mult + " (cycles, attacks, crops, offline).");
    checkQuests();
    return true;
  }
  function effDur(skillId, tier) {
    var d = D.TIER_DUR[tier];
    d *= 1 - Math.min(0.30, skillLvl("agility") * 0.001);
    d *= Math.pow(0.85, mutCount(skillId, 0));
    d /= speedMult();
    var cbSp = consumableActive();
    if (cbSp && cbSp.type === "speed") d /= cbSp.mult;
    return d;
  }
  function yieldQty(skillId, tier) {
    var q = 1 + Math.floor(tier / 3);
    if (skillId === "mining" && skillLvl("geology") >= 50) q += 1;
    if (D.SKILL_BY_ID[skillId].proc && skillLvl("computing") >= 100) q += 1;
    q += Math.min(3, Math.floor(masteryLevel(skillId, tier) / 25));
    q += mutCount(skillId, 1);
    q += ageLvl("secondHarvest");
    return q;
  }
  function glitchChance() { return Math.min(0.45, skillLvl("glitchcraft") * 0.0015); }
  function produce(skillId, tier, cycles, expected) {
    var outId = skillId + "_" + tier;
    var q = yieldQty(skillId, tier) * cycles;
    var cbY = consumableActive();
    if (cbY && cbY.type === "yield") q = expected ? Math.round(q * cbY.mult) : Math.ceil(q * cbY.mult);
    if (expected) q = Math.round(q * (1 + glitchChance()));
    else if (Math.random() < glitchChance()) q *= 2;
    addRes(outId, q);
    if (skillId === "mining") {
      var coalChance = 0.30 + (skillLvl("geology") >= 100 ? 0.15 : 0);
      addRes("coal", expected ? Math.round(cycles * coalChance) : (Math.random() < coalChance ? 1 : 0));
    }
    return q;
  }
  function completeCycle(slotIdx, expected) {
    var sl = state.slots[slotIdx];
    if (!sl || sl.kind !== "action") return false;
    var inputs = inputsFor(sl.skillId, sl.tier);
    var missing = canAfford(inputs);
    if (missing) return false;
    inputs.forEach(function (inp) { removeRes(inp.id, inp.qty); });
    produce(sl.skillId, sl.tier, 1, expected);
    var xp = effXp(sl.skillId, sl.tier, slotIdx);
    normalizeShop();
    var mk = sl.skillId + "_" + sl.tier;
    state.mastery[mk] = (state.mastery[mk] || 0) + xp;
    addSkillXp(sl.skillId, xp);
    state.skills[sl.skillId].actions++;
    state.stats.actions++;
    if (!expected && Math.random() < 0.0015 && !paradoxActive()) {
      state.buffs.paradoxUntil = Date.now() + 30000;
      state.stats.paradoxes++;
      log("🌀 PARADOX SURGE — ×3 XP for 30 seconds!");
    }
    return true;
  }

  function startAction(slotIdx, skillId, tier) {
    if (!slotUnlocked(slotIdx)) { log("🔒 Slot " + (slotIdx + 1) + " unlocks at player level " + SLOT_LEVELS[slotIdx] + "."); return false; }
    if (!tierUnlocked(skillId, tier)) { log("🔒 " + D.SKILL_BY_ID[skillId].name + " tier needs level " + D.TIER_LEVELS[tier] + "."); return false; }
    var inputs = inputsFor(skillId, tier);
    var missing = canAfford(inputs);
    if (missing) { log("Needs " + resName(missing.id) + " to run " + D.SKILL_BY_ID[skillId].name + "."); return false; }
    state.slots[slotIdx] = { kind: "action", skillId: skillId, tier: tier, progress: 0 };
    log("▶ Slot " + (slotIdx + 1) + ": " + D.SKILL_BY_ID[skillId].verb + " (" + resName(skillId + "_" + tier) + ")");
    return true;
  }
  function stopSlot(idx) { state.slots[idx] = null; }
  function togglePause() { /* slots pause individually via UI flag */ }

  /* ---------- gear && combat ---------- */
  function gearScore() {
    var score = 0;
    Object.keys(state.inv).forEach(function (id) {
      var r = D.RESOURCES[id];
      if (r && (r.skill === "blacksmithing" || r.skill === "tailoring" || r.skill === "leatherworking") && r.tier >= 0) {
        score += invCount(id) * Math.pow(r.tier + 1, 2);
      }
    });
    return score;
  }
  function maxHp() { var set = (typeof gearSetTier === "function") ? gearSetTier() : -1; return Math.round((80 + playerLvl() * 6 + skillLvl("vitality") * 4) * (hasHelper("heartCharm") ? 1.5 : 1) * (set >= 0 ? 1 + set * 0.03 : 1)); }
  function attackDamage() {
    var avg = (skillLvl("swordsmanship") + skillLvl("archery") + skillLvl("spellweaving")) / 3;
    var dmg = 3 + avg * 1.6 + playerLvl() * 1.2 + gearScore() * 0.8 + skillLvl("beastcalling") * 0.5;
    var set2 = (typeof gearSetTier === "function") ? gearSetTier() : -1;
    return dmg * (hasHelper("warSaddle") ? 1.5 : 1) * (set2 >= 0 ? 1 + set2 * 0.04 : 1);
  }
  function attackInterval() { return (2 * (1 - Math.min(0.4, skillLvl("agility") * 0.001))) / speedMult(); }
  function critChance() { return Math.min(0.45, 0.05 + skillLvl("stealth") * 0.001 + (hasHelper("luckyHorseshoe") ? 0.10 : 0)); }
  function spawnEnemy() {
    var a = state.adventure, z = D.ZONES[a.zone];
    a.boss = (a.killsInZone > 0 && a.killsInZone % 25 === 0);
    a.enemyName = a.boss ? z.boss : z.normal;
    a.enemyMax = Math.round(z.enemyHp * (a.boss ? 4 : 1));
    a.enemyHp = a.enemyMax;
  }
  function ensureAdventure() {
    var a = state.adventure;
    if (!a.enemyName) spawnEnemy();
  }
  function grantKillRewards(zone, boss, mult, enemyName) {
    normalizeShop();
    var bkey = enemyName || zone.normal;
    state.bestiary[bkey] = (state.bestiary[bkey] || 0) + 1;
    var prevZoneKills = state.zoneKillsTotal[zone.idx] || 0;
    var zoneMastery = Math.min(10, Math.floor(prevZoneKills / 100));
    state.zoneKillsTotal[zone.idx] = prevZoneKills + 1;
    if (boss && (prevZoneKills + 1) % 100 === 0) log("📖 Zone mastery up: " + zone.name + " (loot bonus Lv " + Math.min(10, Math.floor((prevZoneKills + 1) / 100)) + ")");
    var zm = mult || 1;
    var wellFed = false;
    var food = worstFood();
    if (food) { removeRes(food, 1); wellFed = true; }
    var goldMult = (boss ? 5 : 1) * zm * (wellFed ? 1.25 : 1) * (1 + skillLvl("thieving") * 0.002 + skillLvl("diplomacy") * 0.001) * (1 + ageLvl("goldenAge") * 0.25);
    var gold = Math.max(1, Math.round(zone.gold * goldMult * (0.8 + Math.random() * 0.4)));
    state.player.gold += gold;
    var xp = Math.round(zone.xp * (boss ? 5 : 1) * zm * (wellFed ? 1.25 : 1));
    addPlayerXp(xp);
    ["swordsmanship","archery","spellweaving","wardcraft","vitality","agility","stealth","beastcalling"].forEach(function (id) {
      addSkillXp(id, Math.round(zone.xp * 0.55 * (boss ? 5 : 1) * zm), true);
    });
    addRes(zone.lootSkill + "_" + zone.lootTier, (boss ? 3 : 1) * Math.ceil(zm) + zoneMastery);
    if (boss) { var gt = Math.min(29, zone.lootTier + 2); addRes("blacksmithing_" + gt, 1); log("🎁 Boss gear drop: " + resName("blacksmithing_" + gt) + " (own 3+ of a tier for its set bonus)"); }
    state.stats.kills++; state.adventure.killsInZone++;
  }
  function adventureAttack() {
    var a = state.adventure, z = D.ZONES[a.zone];
    ensureAdventure();
    var crit = Math.random() < critChance();
    var dmg = attackDamage() * (crit ? 3 : 1) * (0.85 + Math.random() * 0.3);
    a.enemyHp -= dmg;
    if (a.enemyHp <= 0) {
      var boss = a.boss;
      grantKillRewards(z, boss, 1, a.enemyName);
      spawnEnemy();
    }
  }
  function enemyAttack() {
    var a = state.adventure, z = D.ZONES[a.zone];
    var red = 1 - Math.min(0.6, skillLvl("wardcraft") * 0.002);
    var dmg = z.enemyDmg * (0.8 + Math.random() * 0.4) * red;
    state.player.hp -= dmg;
    if (state.player.hp <= 0) {
      state.player.hp = maxHp();
      a.enemyHp = a.enemyMax;
      log("💀 Your adventurer retreats to camp (no penalty). Eat cooked food & craft gear, then return.");
    }
  }
  /* Adventure has its OWN slot — it never uses a Tri/Deca-Stream slot. */
  function startAdventure() {
    var z = D.ZONES[state.adventure.zone];
    if (playerLvl() < z.reqLvl) { log("🔒 " + z.name + " needs player level " + z.reqLvl + "."); return false; }
    ensureAdventure();
    spawnEnemy();
    state.adventureActive = true;
    state.adventure.paused = false;
    log("⚔️ Adventuring in " + z.name + " (own slot — your other slots keep working). Kills eat your cooked food for +25% rewards.");
    return true;
  }
  function stopAdventure() { state.adventureActive = false; log("🏕️ Adventurer returned to camp."); }
  function normalizeAdventure() {
    // migrate old saves: adventure used to occupy a numbered slot
    if (!state.slots) return;
    var found = false;
    state.slots = state.slots.map(function (s) { if (s && s.kind === "adv") { found = true; return null; } return s; });
    if (found) state.adventureActive = true;
    if (typeof state.adventureActive !== "boolean") state.adventureActive = false;
    if (!state.adventure) state.adventure = { zone: 0, killsInZone: 0, enemyName: "", enemyHp: 1, enemyMax: 1, boss: false, atkT: 0, enemyT: 0, paused: false };
  }
  function setZone(idx) {
    var z = D.ZONES[idx];
    if (playerLvl() < z.reqLvl) { log("🔒 " + z.name + " needs player level " + z.reqLvl + "."); return false; }
    state.adventure.zone = idx; state.adventure.killsInZone = 0; spawnEnemy();
    return true;
  }

  /* ---------- farming ---------- */
  function plant(plotIdx, cropId) {
    var cr = D.CROP_BY_ID[cropId], plot = state.plots[plotIdx];
    if (!cr || !plot || plot.crop) return false;
    if (skillLvl("farming") < cr.farmingLvl) { log("🔒 " + cr.name + " needs Farming level " + cr.farmingLvl + "."); return false; }
    var growMs = cr.growSec * 1000 * (1 - Math.min(0.4, skillLvl("botany") * 0.002)) / speedMult() * (hasHelper("fertilizerRig") ? 0.75 : 1);
    plot.crop = cropId; plot.plantedAt = Date.now(); plot.readyAt = Date.now() + growMs; plot.growMs = growMs;
    state.farmCrop = cropId;
    return true;
  }
  function harvest(plotIdx, silent) {
    var plot = state.plots[plotIdx];
    if (!plot || !plot.crop || Date.now() < plot.readyAt) return false;
    var cr = D.CROP_BY_ID[plot.crop];
    var qty = cr.yieldQty + (skillLvl("farming") >= 100 ? 1 : 0) + (skillLvl("botany") >= 100 ? 1 : 0);
    if (hasHelper("farmAutomaton")) qty = Math.ceil(qty * 1.5);
    addRes(cr.id, qty);
    if (skillLvl("beekeeping") >= 50 && Math.random() < 0.2) addRes("beekeeping_0", 1);
    addSkillXp("farming", Math.round(cr.growSec * 0.5 * levelXpMult("farming")), silent);
    state.stats.harvests++;
    if (!silent) log("🌾 Harvested " + qty + "× " + cr.name + ".");
    plot.crop = null; plot.plantedAt = 0; plot.readyAt = 0; plot.growMs = 0;
    return true;
  }
  function farmTick() {
    ensurePlots();
    var autoH = hasHelper("autoHarvest") || skillLvl("computing") >= 30;
    var autoP = hasHelper("autoPlant");
    if (!autoH && !autoP) return;
    state.plots.forEach(function (p, idx) {
      if (p.crop && Date.now() >= p.readyAt) { if (autoH) harvest(idx, true); }
      else if (!p.crop && autoP && state.farmCrop) {
        var cr = D.CROP_BY_ID[state.farmCrop];
        if (cr && skillLvl("farming") >= cr.farmingLvl) plant(idx, state.farmCrop);
      }
    });
  }

  /* ---------- quests ---------- */
  function questDone(q) {
    var c = q.check;
    if (c[0] === "playerLvl") return playerLvl() >= c[1];
    if (c[0] === "skillLvl") return skillLvl(c[1]) >= c[2];
    if (c[0] === "anySkillLvl") return D.SKILLS.some(function (s) { return skillLvl(s.id) >= c[1]; });
    if (c[0] === "skillsAtLvl") return D.SKILLS.filter(function (s) { return skillLvl(s.id) >= c[1]; }).length >= c[2];
    if (c[0] === "stat") return (state.stats[c[1]] || 0) >= c[2];
    if (c[0] === "gold") return state.player.gold >= c[1];
    if (c[0] === "zoneKills") return state.adventure.zone >= c[1] || (state.adventure.zone === c[1] && state.adventure.killsInZone >= c[2]);
    if (c[0] === "shopTier") return ((state.shop && state.shop.speedTier) || 0) >= c[1];
    if (c[0] === "shopHelper") return hasHelper(c[1]);
    if (c[0] === "shopHelperCount") { normalizeShop();
      normalizeAdventure(); return state.shop.helpers.length >= c[1]; }
    return false;
  }
  function checkQuests() {
    D.QUESTS.forEach(function (q) {
      if (!state.questsDone[q.id] && questDone(q)) {
        state.questsDone[q.id] = true;
        state.player.gold += q.gold;
        log("🏆 Quest complete: " + q.name + " (+ " + fmt(q.gold) + " gold)");
      }
    });
  }

  /* ---------- presets, queues, paradox nodes ---------- */
  function savePreset(name) {
    normalizeShop();
    var slotsCopy = state.slots.map(function (s) { return s && s.kind === "action" ? { skillId: s.skillId, tier: s.tier } : null; });
    state.presets.unshift({ name: name || ("Loadout " + (state.presets.length + 1)), slots: slotsCopy });
    if (state.presets.length > 8) state.presets.length = 8;
    log("📌 Preset saved: " + state.presets[0].name);
    return true;
  }
  function deletePreset(idx) { normalizeShop(); if (state.presets[idx]) { log("Deleted preset " + state.presets[idx].name); state.presets.splice(idx, 1); } }
  function applyPreset(idx) {
    normalizeShop();
    var p = state.presets[idx];
    if (!p) return false;
    var applied = 0, skipped = 0;
    p.slots.forEach(function (cfg, i) {
      if (i >= MAX_SLOTS) return;
      if (!cfg) { state.slots[i] = null; return; }
      if (slotUnlocked(i) && tierUnlocked(cfg.skillId, cfg.tier)) { state.slots[i] = { kind: "action", skillId: cfg.skillId, tier: cfg.tier, progress: 0 }; applied++; }
      else { state.slots[i] = null; skipped++; }
    });
    log("📌 Applied preset '" + p.name + "' (" + applied + " slots" + (skipped ? ", " + skipped + " skipped — locked" : "") + ").");
    return true;
  }
  function addQueue(slotIdx, skillId, tier) {
    normalizeShop();
    if (!state.queues[slotIdx]) state.queues[slotIdx] = [];
    state.queues[slotIdx].push({ skillId: skillId, tier: tier });
    log("📋 Queued " + D.SKILL_BY_ID[skillId].name + " T" + (tier + 1) + " for slot " + (slotIdx + 1) + " (" + state.queues[slotIdx].length + " waiting).");
    return true;
  }
  function advanceQueue(slotIdx) {
    normalizeShop();
    var q = state.queues[slotIdx];
    if (!q || !q.length) return false;
    var guard = 0;
    while (q.length && guard++ < 25) {
      var item = q.shift();
      if (slotUnlocked(slotIdx) && tierUnlocked(item.skillId, item.tier)) {
        state.slots[slotIdx] = { kind: "action", skillId: item.skillId, tier: item.tier, progress: 0 };
        log("📋 Slot " + (slotIdx + 1) + " queue → " + D.SKILL_BY_ID[item.skillId].name + " (" + D.SKILL_BY_ID[item.skillId].verb + " " + resName(item.skillId + "_" + item.tier) + ")");
        return true;
      }
    }
    log("📋 Slot " + (slotIdx + 1) + " queue items were locked — skipped.");
    return false;
  }
  function claimNode() {
    if (!state.node || Date.now() > state.node.expiresAt) { state.node = null; return false; }
    state.node = null;
    var gold = Math.round((200 + playerLvl() * 40) * (1 + ageLvl("goldenAge") * 0.25));
    state.player.gold += gold;
    var seen = {}, granted = [];
    state.slots.forEach(function (s) { if (s && s.kind === "action" && !seen[s.skillId]) { seen[s.skillId] = 1; granted.push(s.skillId); } });
    if (!granted.length) granted = ["mining"];
    granted.forEach(function (id) { addSkillXp(id, Math.round(400 * levelXpMult(id)), true); });
    log("🌀 Paradox Node claimed! +" + fmt(gold) + " gold, burst XP to " + granted.map(function (id) { return D.SKILL_BY_ID[id].name; }).join(", ") + ".");
    checkQuests();
    return true;
  }
  function gearSetTier() {
    var best = -1;
    for (var t = 0; t < 30; t++) if (invCount("blacksmithing_" + t) >= 3) best = t;
    return best;
  }

  /* ---------- main tick ---------- */
  function tick(dtSec) {
    if (!state || dtSec <= 0) return;
    state.stats.playSeconds += dtSec;
    var now = Date.now();
    // passive HP regen + cooked food top-up in danger
    state.player.hp = Math.min(maxHp(), state.player.hp + maxHp() * 0.004 * dtSec);
    normalizeShop();
    if (state.node && Date.now() > state.node.expiresAt) state.node = null;
    else if (!state.node && Math.random() < dtSec / 180) { state.node = { expiresAt: Date.now() + 30000, id: Date.now() }; log("🌀 A Paradox Node appeared in the Tri-Stream panel — click it before it fades!"); }
    state.slots.forEach(function (sl, idx) {
      if (!sl) return;
      if (sl.kind === "action") {
        if (sl.paused) return;
        sl.progress += dtSec;
        var dur = effDur(sl.skillId, sl.tier);
        var guard = 0;
        while (sl.progress >= dur && guard++ < 200) {
          if (completeCycle(idx, false)) { sl.progress -= dur; sl.stalled = false; }
          else { sl.progress = dur; if (!sl.stalled) { sl.stalled = true;
            var miss = canAfford(inputsFor(sl.skillId, sl.tier));
            log("⏸ Slot " + (idx + 1) + " (" + D.SKILL_BY_ID[sl.skillId].name + ") stalled — needs " + (miss ? resName(miss.id) : "inputs") + ".");
            advanceQueue(idx);
          } break; }
        }
        if (state.autoTier !== false && state.slots[idx] && state.slots[idx].kind === "action" && !state.slots[idx].paused) {
          var curSlot = state.slots[idx];
          if (curSlot.tier < 29 && skillLvl(curSlot.skillId) >= D.TIER_LEVELS[curSlot.tier + 1]) {
            curSlot.tier++; curSlot.progress = 0;
            log("⬆️ Slot " + (idx + 1) + " auto-upgraded: " + D.SKILL_BY_ID[curSlot.skillId].name + " → " + resName(curSlot.skillId + "_" + curSlot.tier));
          }
        }
      }
    });
    // Adventure runs on its OWN slot, independent of the numbered slots
    if (state.adventureActive && !state.adventure.paused) {
      var a = state.adventure;
      ensureAdventure();
      a.atkT += dtSec; a.enemyT += dtSec;
      var guard2 = 0;
      while (a.atkT >= attackInterval() && guard2++ < 200) { a.atkT -= attackInterval(); adventureAttack(); }
      guard2 = 0;
      while (a.enemyT >= 3 && guard2++ < 200) { a.enemyT -= 3; enemyAttack(); }
      if (state.player.hp < maxHp() * 0.3) {
        var f = bestFood();
        if (f) { removeRes(f, 1); state.player.hp = Math.min(maxHp(), state.player.hp + maxHp() * 0.35); log("🍳 Ate " + resName(f) + " to keep fighting."); }
      }
    }
    farmTick();
    checkQuests();
    ensurePlots();
  }

  function feast() {
    var f = bestFood();
    if (!f) { log("No cooked food to feast on. Cook something first (Cooking skill)."); return false; }
    removeRes(f, 1);
    state.buffs.feastUntil = Date.now() + 5 * 60 * 1000;
    log("🍽 Feasted on " + resName(f) + " — +25% XP for 5 minutes.");
    return true;
  }

  /* ---------- offline simulation ---------- */
  function offlineCapMs() {
    var extraH = Math.min(24, Math.floor(skillLvl("dreamwalking") / 4)) + Math.min(24, Math.floor(skillLvl("chronomancy") / 8));
    return Math.min(72, 24 + extraH + (hasHelper("dreamPillow") ? 12 : 0) + ageLvl("timeBlessing") * 6) * 3600 * 1000;
  }
  function simulateOffline(elapsedMs) {
    var summary = [];
    if (!state || elapsedMs < 120000) return summary;
    var cappedMs = Math.min(elapsedMs, offlineCapMs());
    var stanceFactor = state.stance === "tended" ? 0.85 : 1.0;
    var puppetFactor = 0.9 + Math.min(0.1, skillLvl("puppeteering") * 0.0005);
    var factor = stanceFactor * puppetFactor;
    var totalSec = (cappedMs / 1000) * factor;
    var cappedNote = elapsedMs > cappedMs ? " (capped at " + Math.round(offlineCapMs() / 3600000) + "h — Dreamwalking & Chronomancy raise the cap)" : "";
    summary.push("While you were away (" + fmtDuration(totalSec) + " simulated" + cappedNote + ", stance: " + state.stance + "):");
    var anyActive = false;
    state.slots.forEach(function (sl, idx) {
      if (!sl || sl.paused) return;
      if (sl.kind === "action") {
        anyActive = true;
        var sk = D.SKILL_BY_ID[sl.skillId];
        var xpBefore = state.skills[sl.skillId].xp;
        var remaining = totalSec + (sl.progress || 0);
        var cyclesTotal = 0, guard = 0;
        while (remaining >= effDur(sl.skillId, sl.tier) && guard++ < 4000) {
          var dur = effDur(sl.skillId, sl.tier);
          var xpPer = effXp(sl.skillId, sl.tier, idx);
          var byTime = Math.floor(remaining / dur);
          var lvl = skillLvl(sl.skillId);
          var byLevel = lvl >= MAX_SKILL_LVL ? byTime : Math.max(1, Math.ceil((SKILL_CUM[lvl] - state.skills[sl.skillId].xp) / Math.max(1, xpPer)));
          var cycles = Math.min(byTime, byLevel);
          var inputs = inputsFor(sl.skillId, sl.tier);
          if (inputs.length) {
            var byInput = Infinity;
            inputs.forEach(function (inp) { byInput = Math.min(byInput, Math.floor(invCount(inp.id) / inp.qty)); });
            cycles = Math.min(cycles, byInput);
          }
          if (cycles <= 0) break;
          inputs.forEach(function (inp) { removeRes(inp.id, inp.qty * cycles); });
          produce(sl.skillId, sl.tier, cycles, true);
          addSkillXp(sl.skillId, Math.round(xpPer * cycles), true);
          normalizeShop();
          var mk2 = sl.skillId + "_" + sl.tier;
          state.mastery[mk2] = (state.mastery[mk2] || 0) + xpPer * cycles;
          state.skills[sl.skillId].actions += cycles;
          state.stats.actions += cycles;
          cyclesTotal += cycles;
          remaining -= cycles * dur;
        }
        sl.progress = Math.min(remaining, effDur(sl.skillId, sl.tier));
        var xpGain = state.skills[sl.skillId].xp - xpBefore;
        summary.push("Slot " + (idx + 1) + " " + sk.icon + " " + sk.name + ": " + fmt(cyclesTotal) + " cycles, +" + fmt(xpGain) + " XP" + (cyclesTotal === 0 ? " (stalled — ran out of inputs)" : ""));
      }
    });
    // Adventure (own slot) offline — unless Stockpile stance keeps them home
    if (state.adventureActive && !state.adventure.paused && state.stance !== "stockpile") {
      anyActive = true;
      ensureAdventure();
      var dps = attackDamage() / attackInterval();
      var secPerKill = Math.max(1, state.adventure.enemyMax / Math.max(1, dps));
      var kills = Math.floor((totalSec * 0.85) / secPerKill);
      if (kills > 0) {
        var z = D.ZONES[state.adventure.zone];
        var gold = Math.round(z.gold * kills * 0.9);
        state.player.gold += gold;
        addPlayerXp(Math.round(z.xp * kills * 0.9));
        ["swordsmanship","archery","spellweaving","wardcraft","vitality","agility","stealth"].forEach(function (id) {
          addSkillXp(id, Math.round(z.xp * 0.55 * kills * 0.9), true);
        });
        addRes(z.lootSkill + "_" + z.lootTier, kills);
        state.stats.kills += kills; state.adventure.killsInZone += kills;
        spawnEnemy();
        summary.push("Adventure (own slot) ⚔️: " + fmt(kills) + " kills, +" + fmt(gold) + " gold");
      }
    }
    // farm: plots simply finish by wall-clock; auto-harvest counts reporting
    var ready = 0;
    state.plots.forEach(function (p) { if (p.crop && Date.now() >= p.readyAt) ready++; });
    if (ready) summary.push("Farm: " + ready + " plot(s) ripe and waiting.");
    if (!anyActive && ready === 0) summary.push("Nothing was running — start actions in your slots before closing the game.");
    if (state.stance === "stockpile") summary.push("(Stockpile stance: your adventurer stayed in camp.)");
    normalizeShop();
    if (summary.length > 1) {
      state.offlineHistory.unshift(new Date().toLocaleString() + " — " + summary.slice(1).join(" · "));
      if (state.offlineHistory.length > 8) state.offlineHistory.length = 8;
    }
    checkQuests();
    return summary;
  }

  /* ---------- save / load ---------- */
  function save() {
    if (!state) return;
    state.lastSeen = Date.now();
    try {
      var copy = JSON.parse(JSON.stringify(state));
      copy.events = [];
      global.localStorage.setItem(SAVE_KEY, JSON.stringify(copy));
    } catch (e) { /* storage unavailable: game still runs in-memory */ }
  }
  function load() {
    try {
      var raw = global.localStorage.getItem(SAVE_KEY);
      if (!raw) { state = newGame(Date.now()); ensurePlots(); return { fresh: true, elapsedMs: 0 }; }
      var parsed = JSON.parse(raw);
      state = newGame(parsed.createdAt || Date.now());
      // merge over defaults so older saves gain new fields safely
      Object.keys(parsed).forEach(function (k) { if (k !== "skills") state[k] = parsed[k]; });
      if (parsed.skills) Object.keys(parsed.skills).forEach(function (id) { if (state.skills[id]) state.skills[id] = parsed.skills[id]; });
      if (!state.events) state.events = [];
      normalizeSlots();
      normalizeShop();
      normalizeAdventure();
      ensurePlots();
      var elapsed = Date.now() - (parsed.lastSeen || Date.now());
      return { fresh: false, elapsedMs: Math.max(0, elapsed) };
    } catch (e) {
      state = newGame(Date.now()); ensurePlots();
      return { fresh: true, elapsedMs: 0 };
    }
  }
  function resetAll() {
    try { global.localStorage.removeItem(SAVE_KEY); } catch (e) {}
    state = newGame(Date.now()); ensurePlots();
    log("A new life begins. Level 1, slot 1, big dreams.");
  }
  function exportSave() { return JSON.stringify(state); }
  function importSave(json) {
    try {
      var parsed = JSON.parse(json);
      if (!parsed || !parsed.skills || !parsed.player) return false;
      var keepEvents = state ? state.events : [];
      state = newGame(parsed.createdAt || Date.now());
      Object.keys(parsed).forEach(function (k) { if (k !== "skills") state[k] = parsed[k]; });
      Object.keys(parsed.skills).forEach(function (id) { if (state.skills[id]) state.skills[id] = parsed.skills[id]; });
      state.events = keepEvents || [];
      normalizeSlots();
      normalizeShop();
      normalizeAdventure();
      ensurePlots();
      return true;
    } catch (e) { return false; }
  }

  /* ---------- formatters ---------- */
  function fmt(n) {
    n = Math.floor(n);
    if (!isFinite(n)) return "∞";
    if (n < 1000) return String(n);
    var units = ["K","M","B","T","Qa","Qi"], u = -1;
    while (n >= 1000 && u < units.length - 1) { n /= 1000; u++; }
    return (n >= 100 ? Math.round(n) : n.toFixed(n >= 10 ? 1 : 2).replace(/\.?0+$/, "")) + units[u];
  }
  function fmtDuration(sec) {
    sec = Math.floor(sec);
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    if (h > 0) return h + "h " + m + "m";
    if (m > 0) return m + "m " + s + "s";
    return s + "s";
  }

  global.NE = {
    state: function () { return state; },
    newGame: newGame, load: load, save: save, resetAll: resetAll,
    exportSave: exportSave, importSave: importSave,
    skillLvl: skillLvl, playerLvl: playerLvl, slotUnlocked: slotUnlocked, SLOT_LEVELS: SLOT_LEVELS, MAX_SLOTS: MAX_SLOTS,
    MIN_PLOTS: MIN_PLOTS, MAX_PLOTS: MAX_PLOTS, plotCost: plotCost, buyPlot: buyPlot, normalizeSlots: normalizeSlots,
    speedMult: speedMult, buySpeed: buySpeed, hasHelper: hasHelper, buyHelper: buyHelper, normalizeShop: normalizeShop, critChance: critChance,
    masteryLevel: masteryLevel, mutCount: mutCount, setMutation: setMutation, ageLvl: ageLvl,
    isConsumable: isConsumable, useConsumable: useConsumable, consumableActive: consumableActive,
    prestigeGain: prestigeGain, doPrestige: doPrestige, buyAgeUpgrade: buyAgeUpgrade,
    savePreset: savePreset, deletePreset: deletePreset, applyPreset: applyPreset,
    addQueue: addQueue, advanceQueue: advanceQueue, claimNode: claimNode, gearSetTier: gearSetTier,
    skillXpNext: skillXpNext, playerXpNext: playerXpNext, SKILL_CUM: SKILL_CUM, PLAYER_CUM: PLAYER_CUM,
    levelFromXp: levelFromXp, xpInto: xpInto, xpNeededForNext: xpNeededForNext,
    invCount: invCount, addRes: addRes, removeRes: removeRes, resName: resName, sellRes: sellRes,
    addSkillXp: addSkillXp, addPlayerXp: addPlayerXp,
    inputsFor: inputsFor, canAfford: canAfford, tierUnlocked: tierUnlocked,
    effXp: effXp, effDur: effDur, yieldQty: yieldQty, startAction: startAction, stopSlot: stopSlot,
    season: season, seasonIdx: seasonIdx, paradoxActive: paradoxActive, feastActive: feastActive,
    feast: feast, activeSynergies: activeSynergies, activePairs: activePairs,
    gearScore: gearScore, maxHp: maxHp, attackDamage: attackDamage, attackInterval: attackInterval,
    startAdventure: startAdventure, stopAdventure: stopAdventure, normalizeAdventure: normalizeAdventure, setZone: setZone, ensureAdventure: ensureAdventure,
    plant: plant, harvest: harvest, farmTick: farmTick, ensurePlots: ensurePlots,
    tick: tick, simulateOffline: simulateOffline, offlineCapMs: offlineCapMs,
    checkQuests: questDone, runQuestCheck: checkQuests,
    fmt: fmt, fmtDuration: fmtDuration, log: log,
    MAX_SKILL_LVL: MAX_SKILL_LVL, MAX_PLAYER_LVL: MAX_PLAYER_LVL,
    _setState: function (s) { state = s; }
  };
})(typeof window !== "undefined" ? window : globalThis);