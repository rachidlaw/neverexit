/* NEVEREXIT — ui.js : rendering + input. Updates at 2-4 Hz max; the game
   logic itself is tick-based, so the tab costs almost nothing.          */
(function () {
  "use strict";
  var D = window.NE_DATA, NE = window.NE;
  var $ = function (id) { return document.getElementById(id); };
  var fmt = NE.fmt;

  var loaded = NE.load();
  var state = NE.state();
  var selSkill = "mining";
  var catFilter = "all";
  var saveTimer = 0, lastNow = Date.now();
  var prevPlayerLvl = NE.playerLvl(), prevNodeId = null, actx = null;
  function beep(freq) {
    if (!state.soundOn) return;
    try {
      if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
      if (actx.state === "suspended") actx.resume();
      var o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = freq;
      g.gain.setValueAtTime(0.06, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.18);
      o.connect(g); g.connect(actx.destination);
      o.start(); o.stop(actx.currentTime + 0.2);
    } catch (e) { /* audio unavailable — silence is fine */ }
  }
  function titleFor(lvl) {
    for (var i = 0; i < D.TITLES.length; i++) if (lvl >= D.TITLES[i][0]) return D.TITLES[i][1];
    return "New Arrival";
  }
  NE.ensurePlots();
  NE.normalizeSlots();

  /* ---------- helpers ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function mmss(ms) { var s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
  function skillXpBar(id) {
    var lvl = NE.skillLvl(id);
    if (lvl >= NE.MAX_SKILL_LVL) return 100;
    var into = NE.xpInto(state.skills[id].xp, NE.SKILL_CUM, lvl);
    var need = NE.xpNeededForNext(NE.SKILL_CUM, lvl);
    return Math.min(100, (into / need) * 100);
  }
  function playerXpBar() {
    var lvl = NE.playerLvl();
    if (lvl >= NE.MAX_PLAYER_LVL) return 100;
    var into = NE.xpInto(state.player.xp, NE.PLAYER_CUM, lvl);
    var need = NE.xpNeededForNext(NE.PLAYER_CUM, lvl);
    return Math.min(100, (into / need) * 100);
  }
  function isRunning(skillId, tier) {
    for (var i = 0; i < state.slots.length; i++) { var s = state.slots[i]; if (s && s.kind === "action" && s.skillId === skillId && s.tier === tier) return i; }
    return -1;
  }
  function runningSkill(id) {
    return state.slots.some(function (s) { return s && s.kind === "action" && s.skillId === id; });
  }

  /* ---------- build: category chips ---------- */
  var chipBox = $("catFilters");
  [["all", "All"]].concat(Object.keys(D.CATS).map(function (k) { return [k, D.CATS[k].name]; })).forEach(function (c) {
    var b = document.createElement("button");
    b.className = "chip" + (c[0] === "all" ? " active" : "");
    b.textContent = c[1];
    b.dataset.cat = c[0];
    b.onclick = function () {
      catFilter = c[0];
      chipBox.querySelectorAll(".chip").forEach(function (x) { x.classList.toggle("active", x === b); });
      applySkillFilter();
    };
    chipBox.appendChild(b);
  });

  /* ---------- build: skill list ---------- */
  var skillRefs = {};
  var skillListEl = $("skillList");
  ["gather", "craft", "mind", "combat", "world", "living"].forEach(function (cat) {
    D.SKILLS.filter(function (s) { return s.cat === cat; }).forEach(function (s) {
      var b = document.createElement("button");
      b.className = "skill-row" + (s.id === selSkill ? " selected" : "");
      b.dataset.skill = s.id; b.dataset.cat = cat; b.dataset.name = s.name.toLowerCase();
      b.innerHTML = '<span class="s-icon">' + s.icon + '</span>' +
        '<span class="s-main"><span class="s-name">' + esc(s.name) + '</span>' +
        '<span class="bar" style="display:block"><span class="bar-fill" style="display:block;background:' + D.CATS[cat].color + '"></span></span></span>' +
        '<span class="dot hidden"></span><span class="s-lvl">1</span>';
      b.onclick = function () { selectSkill(s.id); };
      skillListEl.appendChild(b);
      skillRefs[s.id] = { row: b, lvl: b.querySelector(".s-lvl"), fill: b.querySelector(".bar-fill"), dot: b.querySelector(".dot") };
    });
  });
  $("skillCount").textContent = D.SKILLS.length + " skills";
  function applySkillFilter() {
    var q = ($("skillSearch").value || "").toLowerCase();
    Object.keys(skillRefs).forEach(function (id) {
      var r = skillRefs[id].row, sk = D.SKILL_BY_ID[id];
      var show = (catFilter === "all" || sk.cat === catFilter) && (!q || sk.name.toLowerCase().indexOf(q) >= 0);
      r.classList.toggle("hidden", !show);
    });
  }
  $("skillSearch").addEventListener("input", applySkillFilter);

  function selectSkill(id) {
    selSkill = id;
    Object.keys(skillRefs).forEach(function (k) { skillRefs[k].row.classList.toggle("selected", k === id); });
    renderSkillDetail(true);
  }

  /* ---------- skill detail + actions ---------- */
  var lastActionSig = "", lastHeroSig = "";
  function actionSig() {
    var parts = [selSkill, NE.skillLvl(selSkill), state.slots.map(function (s) { return s ? (s.kind + ":" + (s.skillId || "") + ":" + s.tier) : "-"; }).join(",")];
    NE.inputsFor(selSkill, 8).forEach(function (inp) { parts.push(inp.id + "=" + NE.invCount(inp.id)); });
    for (var t = 0; t < D.TIER_LEVELS.length; t++) NE.inputsFor(selSkill, t).forEach(function (inp) { parts.push(inp.id + "=" + NE.invCount(inp.id)); });
    return parts.join("|");
  }
  function renderSkillDetail(force) {
    var sk = D.SKILL_BY_ID[selSkill], lvl = NE.skillLvl(selSkill);
    var heroSig = selSkill + "|" + lvl + "|" + Math.floor(skillXpBar(selSkill)) + "|" + JSON.stringify(state.mutations || {}) + "|" + (state.buffs ? 1 : 0);
    if (!force && heroSig === lastHeroSig) {
      var sNow = actionSig();
      if (sNow !== lastActionSig) { lastActionSig = sNow; renderActions(); }
      return;
    }
    lastHeroSig = heroSig;
    var next = lvl >= NE.MAX_SKILL_LVL ? "MAX" : fmt(NE.xpInto(state.skills[selSkill].xp, NE.SKILL_CUM, lvl)) + " / " + fmt(NE.xpNeededForNext(NE.SKILL_CUM, lvl)) + " XP";
    var total = fmt(state.skills[selSkill].xp);
    $("skillDetail").innerHTML =
      '<div class="skill-hero"><div class="big-icon">' + sk.icon + '</div><div style="flex:1">' +
      '<div><h2 style="font-size:19px;display:inline">' + esc(sk.name) + '</h2> <span class="req-pill">' + D.CATS[sk.cat].name + '</span> ' +
      '<span class="req-pill">Lv ' + lvl + ' / 300</span></div>' +
      '<p class="skill-desc">' + esc(sk.desc) + (sk.proc ? ' <b style="color:var(--accent)">Processing skill:</b> consumes other skills\' outputs every cycle.' : '') + '</p>' +
      '<div class="xp-line"><span>' + next + '</span><span>total ' + total + ' XP · ' + fmt(state.skills[selSkill].actions) + ' actions done</span></div>' +
      '<div class="bar"><div class="bar-fill" style="width:' + skillXpBar(selSkill) + '%;background:' + D.CATS[sk.cat].color + '"></div></div>' +
      '</div></div>';
    // skill mutations at milestones
    var mutHtml = "";
    D.MUTATION_MILESTONES.forEach(function (ms) {
      var chosen = state.mutations[selSkill + "_" + ms];
      if (lvl >= ms) {
        mutHtml += '<div class="mut-row"><span class="req-pill">🧬 Lv ' + ms + ' mutation</span>' + D.MUT_CHOICES.map(function (c, ci) {
          return '<button class="btn small' + (chosen === ci ? ' active' : '') + '" data-mut="' + ms + ':' + ci + '" title="' + esc(c.desc) + '">' + esc(c.name) + '</button>';
        }).join("") + '</div>';
      } else if (chosen === undefined && mutHtml.indexOf('data-mut') < 0) {
        mutHtml += '<div class="mut-row dim">🧬 Next mutation at Lv ' + ms + ' — pick Swift Hands (speed), Deep Yield (+1 output) or Sharp Mind (+20% XP).</div>';
      }
    });
    if (mutHtml) $("skillDetail").insertAdjacentHTML("beforeend", mutHtml);
    $("skillDetail").querySelectorAll("[data-mut]").forEach(function (b) {
      b.onclick = function () { var p = b.dataset.mut.split(":"); if (NE.setMutation(selSkill, parseInt(p[0], 10), parseInt(p[1], 10))) { beep(740); renderSkillDetail(true); } };
    });
    var sig = actionSig();
    if (force || sig !== lastActionSig) { lastActionSig = sig; renderActions(); }
  }
  function renderActions() {
    var sk = D.SKILL_BY_ID[selSkill], lvl = NE.skillLvl(selSkill);
    var html = "";
    for (var t = 0; t < D.TIER_LEVELS.length; t++) {
      var locked = lvl < D.TIER_LEVELS[t];
      var inputs = NE.inputsFor(selSkill, t);
      var missing = NE.canAfford(inputs);
      var runSlot = isRunning(selSkill, t);
      var outId = selSkill + "_" + t;
      html += '<div class="action-card' + (locked ? " locked" : "") + (runSlot >= 0 ? " running" : "") + '">' +
        '<div class="action-name">' + sk.verb + " " + esc(NE.resName(outId)) + '</div>' +
        '<div class="action-meta">Lv ' + D.TIER_LEVELS[t] + ' · ' + NE.effDur(selSkill, t).toFixed(1) + 's/cycle · ~' + fmt(NE.effXp(selSkill, t, null)) + ' XP' +
        (NE.season().skill === selSkill ? ' · <span style="color:var(--teal)">Season bonus!</span>' : '') + '</div>' +
        '<div class="action-io">→ ' + (1 + Math.floor(t / 3)) + '× ' + esc(NE.resName(outId)) + (selSkill === "mining" ? ' + coal chance' : '') + '</div>';
      if (inputs.length) {
        html += '<div class="action-io dim">needs: ' + inputs.map(function (inp) {
          var have = NE.invCount(inp.id), ok = have >= inp.qty;
          return '<span class="' + (ok ? "have-ok" : "have-bad") + '">' + inp.qty + '× ' + esc(NE.resName(inp.id)) + ' (' + fmt(have) + ')</span>';
        }).join(" · ") + '</div>';
      }
      html += '<div class="action-costs">';
      if (locked) {
        html += '<span class="req-pill">🔒 needs Lv ' + D.TIER_LEVELS[t] + '</span>';
      } else if (runSlot >= 0) {
        html += '<button class="btn small slot-pick running" data-stop="' + runSlot + '">Running in slot ' + (runSlot + 1) + ' — stop</button>';
      } else {
        for (var si = 0; si < NE.MAX_SLOTS; si++) {
          var un = NE.slotUnlocked(si);
          var dis = !un || !!missing;
          html += '<button class="btn small slot-pick" data-start="' + si + ':' + selSkill + ':' + t + '"' + (dis ? " disabled" : "") +
            ' title="' + (!un ? "Slot " + (si + 1) + " unlocks at player level " + NE.SLOT_LEVELS[si] : missing ? "Missing " + esc(NE.resName(missing.id)) : "Start in slot " + (si + 1)) + '">' + (si + 1) + '</button>';
        }
        if (missing) html += '<div class="small" style="color:#e88a92;width:100%">Missing ' + esc(NE.resName(missing.id)) + ' — run its producer in another slot.</div>';
      }
      html += '</div></div>';
    }
    $("actionsList").innerHTML = html;
    $("actionsList").querySelectorAll("[data-start]").forEach(function (btn) {
      btn.onclick = function () {
        var p = btn.dataset.start.split(":");
        if (NE.startAction(parseInt(p[0], 10), p[1], parseInt(p[2], 10))) { renderSlots(true); renderSkillDetail(true); }
      };
    });
    $("actionsList").querySelectorAll("[data-stop]").forEach(function (btn) {
      btn.onclick = function () { NE.stopSlot(parseInt(btn.dataset.stop, 10)); renderSlots(true); renderSkillDetail(true); NE.log("Slot stopped."); };
    });
  }

  /* ---------- slots panel ---------- */
  var lastSlotSig = "";
  function renderSlots(force) {
    var sig = state.slots.map(function (s) { return s ? s.kind + ":" + (s.skillId || "") + ":" + (s.tier === undefined ? -1 : s.tier) + ":" + (s.paused ? 1 : 0) : "-"; }).join(",") + NE.playerLvl() + "|" + Object.keys(state.queues || {}).map(function (k) { return k + ":" + (state.queues[k] || []).length; }).join(",");
    if (!force && sig !== lastSlotSig) { /* fallthrough rebuild */ }
    if (force || sig !== lastSlotSig) {
      lastSlotSig = sig;
      var html = "";
      for (var i = 0; i < state.slots.length; i++) {
        var s = state.slots[i];
        if (!NE.slotUnlocked(i)) {
          html += '<div class="slot-card locked"><div class="slot-head"><span class="slot-title">SLOT ' + (i + 1) + '</span><span>🔒</span></div>' +
            '<div class="slot-sub">Unlocks at player level ' + NE.SLOT_LEVELS[i] + ' (now ' + NE.playerLvl() + ').<br>Train anything — every skill feeds your player level.</div></div>';
        } else if (!s) {
          html += '<div class="slot-card"><div class="slot-head"><span class="slot-title">SLOT ' + (i + 1) + '</span></div>' +
            '<div class="slot-sub">Empty hand. Pick a skill on the left and start an action here.</div></div>';
        } else if (s.kind === "action") {
          var sk = D.SKILL_BY_ID[s.skillId];
          html += '<div class="slot-card' + (s.stalled ? " stalled" : "") + '" data-slotcard="' + i + '">' +
            '<div class="slot-head"><span class="slot-title">SLOT ' + (i + 1) + '</span>' + (s.stalled ? '<span style="color:#e8a34b;font-size:12px;font-weight:800">STALLED</span>' : '') + '</div>' +
            '<div class="slot-skill">' + sk.icon + ' ' + sk.name + ' <span class="dim small">Lv ' + NE.skillLvl(s.skillId) + '</span></div>' +
            '<div class="slot-sub">' + (s.paused ? "Paused. " : "") + sk.verb + ' ' + esc(NE.resName(s.skillId + "_" + s.tier)) + ((state.queues && state.queues[i] && state.queues[i].length) ? ' · 📋 ' + state.queues[i].length + ' queued' : '') + '</div>' +
            '<div class="bar slot-bar"><div class="bar-fill" data-slotfill="' + i + '" style="width:0%;background:' + D.CATS[sk.cat].color + '"></div></div>' +
            '<div class="slot-btns"><button class="btn small" data-nextq="' + i + '"' + ((state.queues && state.queues[i] && state.queues[i].length) ? '' : ' disabled') + ' title="Start next queued action">⏭ Queue</button><button class="btn small" data-pause="' + i + '">' + (s.paused ? "Resume" : "Pause") + '</button>' +
            '<button class="btn small" data-stopslot="' + i + '">Stop</button></div></div>';
        } else {
          var z = D.ZONES[state.adventure.zone];
          html += '<div class="slot-card" data-slotcard="' + i + '">' +
            '<div class="slot-head"><span class="slot-title">SLOT ' + (i + 1) + '</span></div>' +
            '<div class="slot-skill">⚔️ Adventure</div><div class="slot-sub">' + esc(z.name) + ' · ' + fmt(state.adventure.killsInZone) + ' kills here</div>' +
            '<div class="bar slot-bar"><div class="bar-fill red" data-slotfill="' + i + '" style="width:0%"></div></div>' +
            '<div class="slot-btns"><button class="btn small" data-pauseadv="' + i + '">' + (s.paused ? "Resume" : "Pause") + '</button>' +
            '<button class="btn small" data-stopslot="' + i + '">Stop</button></div></div>';
        }
      }
      $("slots").innerHTML = html;
      $("slots").querySelectorAll("[data-pause]").forEach(function (b) { b.onclick = function () { var s2 = state.slots[+b.dataset.pause]; if (s2) s2.paused = !s2.paused; renderSlots(true); }; });
      $("slots").querySelectorAll("[data-nextq]").forEach(function (b) { b.onclick = function () { if (NE.advanceQueue(+b.dataset.nextq)) beep(660); renderSlots(true); }; });
      $("slots").querySelectorAll("[data-pauseadv]").forEach(function (b) { b.onclick = function () { var s2 = state.slots[+b.dataset.pauseadv]; if (s2) s2.paused = !s2.paused; renderSlots(true); }; });
      $("slots").querySelectorAll("[data-stopslot]").forEach(function (b) { b.onclick = function () { NE.stopSlot(+b.dataset.stopslot); renderSlots(true); renderSkillDetail(true); }; });
    }
    // progress widths (cheap, runs every refresh)
    state.slots.forEach(function (s, idx) {
      var fill = document.querySelector('[data-slotfill="' + idx + '"]');
      if (!fill || !s) return;
      var pct = 0;
      if (s.kind === "action") pct = Math.min(100, (s.progress / NE.effDur(s.skillId, s.tier)) * 100);
      else pct = (state.adventure.atkT / NE.attackInterval()) * 100;
      fill.style.width = pct.toFixed(1) + "%";
    });
    // synergy line
    var syn = NE.activeSynergies(), pairs = NE.activePairs();
    var line = "";
    if (syn.length) line += syn.map(function (x) { return "✨ <b>" + esc(x.name) + "</b> +" + Math.round(x.bonus * 100) + "% XP"; }).join(" &nbsp;·&nbsp; ");
    else if (pairs.length) line += "🔗 " + esc(pairs[0][2]) + " (+15%)";
    var acts = state.slots.filter(function (s) { return s && s.kind === "action"; });
    var uniq2 = {}; acts.forEach(function (s) { uniq2[s.skillId] = 1; });
    var nUniq = Object.keys(uniq2).length;
    if (nUniq >= 3) line += (line ? " &nbsp;·&nbsp; " : "") + "🌈 Omni Stream +" + Math.round(Math.min(0.45, 0.15 + 0.03 * (nUniq - 3)) * 100) + "% (" + nUniq + " different skills)";
    $("synergyLine").innerHTML = line || '<span class="none">No resonance yet. Try Mining + Smelting side by side — or any three different skills for Omni Stream.</span>';
  }

  /* ---------- paradox node + compass ---------- */
  function renderNode() {
    var el = $("paradoxNode");
    if (!el) return;
    var n = state.node;
    if (n && Date.now() <= n.expiresAt) {
      if (n.id !== prevNodeId) { prevNodeId = n.id; beep(1174); }
      el.innerHTML = '<button class="paradox-node" data-claimnode="1">🌀 PARADOX NODE — click to claim! (' + mmss(n.expiresAt - Date.now()) + ')</button>';
      el.querySelector("[data-claimnode]").onclick = function () { if (NE.claimNode()) { beep(1320); renderHeader(); renderNode(); } };
    } else { el.innerHTML = ""; }
  }
  function renderCompass() {
    var el = $("compassLine");
    if (!el) return;
    var parts = [];
    var nextSlot = -1;
    for (var i = 0; i < NE.MAX_SLOTS; i++) if (!NE.slotUnlocked(i)) { nextSlot = i; break; }
    parts.push(nextSlot >= 0 ? ("🔓 Next slot " + (nextSlot + 1) + " at player Lv " + NE.SLOT_LEVELS[nextSlot] + " (" + Math.max(0, NE.SLOT_LEVELS[nextSlot] - NE.playerLvl()) + " to go)") : "🔓 All 20 slots unlocked");
    var lvl = NE.skillLvl(selSkill), t = 0;
    while (t < 29 && lvl >= D.TIER_LEVELS[t + 1]) t++;
    parts.push(t < 29 ? (D.SKILL_BY_ID[selSkill].icon + " " + D.SKILL_BY_ID[selSkill].name + " next tier at Lv " + D.TIER_LEVELS[t + 1] + " (" + Math.max(0, D.TIER_LEVELS[t + 1] - lvl) + " to go) · mastery Lv " + NE.masteryLevel(selSkill, t)) : "✨ " + D.SKILL_BY_ID[selSkill].name + " all 30 tiers unlocked");
    for (var q = 0; q < D.QUESTS.length; q++) if (!state.questsDone[D.QUESTS[q].id]) { parts.push("🏆 Next quest: " + esc(D.QUESTS[q].name)); break; }
    var xph = 0;
    state.slots.forEach(function (s) { if (s && s.kind === "action") xph += NE.effXp(s.skillId, s.tier, null) / NE.effDur(s.skillId, s.tier) * 3600; });
    parts.push("📈 ~" + fmt(xph) + " XP/hr from running slots · offline cap " + Math.round(NE.offlineCapMs() / 3600000) + "h · speed ×" + NE.speedMult());
    el.innerHTML = "🧭 " + parts.join(" &nbsp;·&nbsp; ");
  }

  /* ---------- header ---------- */
  function renderHeader() {
    $("hdrPlayerLvl").textContent = "Lv " + NE.playerLvl() + " / 300 · " + titleFor(NE.playerLvl());
    $("hdrPlayerXp").textContent = NE.playerLvl() >= 200 ? "MAX" : fmt(NE.xpInto(state.player.xp, NE.PLAYER_CUM, NE.playerLvl())) + " / " + fmt(NE.xpNeededForNext(NE.PLAYER_CUM, NE.playerLvl()));
    $("hdrPlayerBar").style.width = playerXpBar() + "%";
    $("hdrGold").textContent = "◆ " + fmt(state.player.gold);
    var sn = NE.season();
    $("hdrSeason").textContent = sn.icon + " " + sn.name + " — " + sn.label + " · changes hourly";
    var buffs = [];
    if (NE.paradoxActive()) buffs.push("🌀 PARADOX ×3 " + mmss(state.buffs.paradoxUntil - Date.now()));
    if (NE.feastActive()) buffs.push("🍽 Feast " + mmss(state.buffs.feastUntil - Date.now()));
    var cbNow = NE.consumableActive && NE.consumableActive();
    if (cbNow) buffs.push("🧪 " + cbNow.label + " ×" + cbNow.mult + " " + cbNow.type + " " + mmss(cbNow.until - Date.now()));
    var sOn = state.soundOn !== false;
    var sb = $("btnSound"); if (sb) sb.textContent = sOn ? "🔊" : "🔇";
    $("hdrBuffs").textContent = buffs.join("  ");
    var sm = NE.speedMult();
    $("hdrSpeed").textContent = sm > 1 ? ("⏩ Game speed ×" + sm) : "";
  }

  /* ---------- skill rows refresh ---------- */
  function refreshSkillRows() {
    Object.keys(skillRefs).forEach(function (id) {
      var r = skillRefs[id];
      r.lvl.textContent = NE.skillLvl(id);
      r.fill.style.width = skillXpBar(id) + "%";
      r.dot.classList.toggle("hidden", !runningSkill(id));
    });
  }

  /* ---------- adventure panel ---------- */
  var zoneSel = $("zoneSel");
  D.ZONES.forEach(function (z) {
    var o = document.createElement("option");
    o.value = z.idx;
    o.textContent = z.name + " (Lv " + z.reqLvl + "+)";
    zoneSel.appendChild(o);
  });
  zoneSel.onchange = function () {
    if (NE.setZone(parseInt(zoneSel.value, 10))) renderAdvButtons();
    else zoneSel.value = state.adventure.zone;
  };
  function renderAdvButtons() {
    var html = "";
    if (state.adventureActive) {
      var paused = state.adventure.paused;
      html = '<button class="btn small running" disabled>⚔️ Fighting on own slot' + (paused ? ' (paused)' : '') + '</button> ' +
        '<button class="btn small" id="advPause">' + (paused ? 'Resume' : 'Pause') + '</button> ' +
        '<button class="btn small" id="advStop">Return to camp</button>';
    } else {
      html = '<button class="btn small primary" id="advStart">⚔️ Send adventurer — own slot, always available</button>';
    }
    $("advButtons").innerHTML = html;
    var st = $("advStop"), sa = $("advStart"), pz = $("advPause");
    if (st) st.onclick = function () { NE.stopAdventure(); renderAdvButtons(); };
    if (pz) pz.onclick = function () { state.adventure.paused = !state.adventure.paused; renderAdvButtons(); };
    if (sa) sa.onclick = function () { if (NE.startAdventure()) { renderAdvButtons(); } };
  }
  function refreshAdventure() {
    NE.ensureAdventure();
    var a = state.adventure, z = D.ZONES[a.zone];
    if (document.activeElement !== zoneSel) zoneSel.value = a.zone;
    $("advEnemy").textContent = (a.boss ? "👑 BOSS " : "") + a.enemyName + " — " + z.name;
    $("advEnemyBar").style.width = Math.max(0, Math.min(100, (a.enemyHp / Math.max(1, a.enemyMax)) * 100)) + "%";
    $("advKills").textContent = fmt(a.killsInZone) + " kills · next boss at " + (((Math.floor(a.killsInZone / 25) + 1) * 25)) + " · loot: " + NE.resName(z.lootSkill + "_" + z.lootTier);
    var hp = Math.max(0, Math.min(NE.maxHp(), Math.round(state.player.hp))), mh = NE.maxHp();
    $("advPlayerHp").textContent = hp + " / " + mh + " HP";
    $("advPlayerBar").style.width = Math.max(0, (hp / mh) * 100) + "%";
    $("advStats").innerHTML =
      "Damage/attack <b style='color:var(--text)'>" + fmt(NE.attackDamage()) + "</b> every " + NE.attackInterval().toFixed(2) + "s · crit " + Math.round(NE.critChance() * 100) + "%<br>" +
      "Gear score <b style='color:var(--text)'>" + fmt(NE.gearScore()) + "</b> (craft Blacksmithing/Tailoring/Leatherworking gear — damage scales with it)<br>" +
      "Enemy: " + fmt(z.enemyHp) + " HP · hits for ~" + fmt(z.enemyDmg) + " · " + fmt(z.gold) + " gold/kill";
  }

  /* ---------- farm ---------- */
  var farmSel = $("farmCropSel");
  D.CROPS.forEach(function (cr) {
    var o = document.createElement("option");
    o.value = cr.id;
    o.textContent = cr.name + " · " + NE.fmtDuration(cr.growSec) + " · ×" + cr.yieldQty + (cr.farmingLvl > 1 ? " · Farming " + cr.farmingLvl : "");
    farmSel.appendChild(o);
  });
  farmSel.value = state.farmCrop || "crop_potato";
  farmSel.onchange = function () { state.farmCrop = farmSel.value; };
  function refreshBuyButton() {
    var btn = $("btnBuyPlot");
    if (!btn) return;
    var cost = NE.plotCost();
    if (cost === null) { btn.textContent = "🌾 Farm maxed (" + NE.MAX_PLOTS + ")"; btn.disabled = true; }
    else { btn.textContent = "🌾 Buy plot ◆ " + fmt(cost) + " (" + state.plots.length + "/" + NE.MAX_PLOTS + ")"; btn.disabled = state.player.gold < cost; btn.title = "A new plot costs ◆ " + fmt(cost) + " gold"; }
    var hint = $("farmHint");
    if (hint) hint.textContent = "Automation: " + (NE.hasHelper("autoHarvest") || NE.skillLvl("computing") >= 30 ? "🤖 auto-harvest ON · " : "auto-harvest off (shop) · ") + (NE.hasHelper("autoPlant") ? "🤖 auto-plant ON · " : "auto-plant off (shop) · ") + (NE.hasHelper("farmAutomaton") ? "🏭 Automaton Mk II · " : "") + "Buy more automation in the 🛒 Shop tab.";
  }
  $("btnBuyPlot").onclick = function () { if (NE.buyPlot()) { lastFarmSig = ""; renderFarm(); renderHeader(); refreshBuyButton(); } };
  var CROPS_ICONS = "🥔🥕🧅🧄🥬🥬🍠🫛🫘🥒🍅🌶️🌾🌾🫘🌽🎃🍈🍓🍇🫜🟠🍠🥒🍆🥦🌼🌿🍃🧅";
  function cropIcon(id) {
    var idx = D.CROPS.findIndex(function (c) { return c.id === id; });
    var em = CROPS_ICONS.match(/(\p{Extended_Pictographic})(️)?/gu) || [];
    return em[idx] || "🌱";
  }
  var lastFarmSig = "";
  function renderFarm() {
    NE.ensurePlots();
    var sig = state.plots.map(function (p) { return p.crop + "@" + p.readyAt; }).join(",");
    if (sig !== lastFarmSig) {
      lastFarmSig = sig;
      $("farmPlots").innerHTML = state.plots.map(function (p, idx) {
        if (!p.crop) return '<div class="plot empty" data-plot="' + idx + '"><div class="p-icon">➕</div><div class="small">Empty plot</div></div>';
        var cr = D.CROP_BY_ID[p.crop];
        return '<div class="plot" data-plot="' + idx + '"><div class="p-icon">' + cropIcon(p.crop) + '</div><div class="p-name">' + esc(cr.name) + '</div>' +
          '<div class="bar"><div class="bar-fill green" data-growfill="' + idx + '" style="width:0%"></div></div><div class="small dim" data-growtxt="' + idx + '"></div></div>';
      }).join("");
      $("farmPlots").querySelectorAll("[data-plot]").forEach(function (el) {
        el.onclick = function () {
          var idx = +el.dataset.plot, p = state.plots[idx];
          if (!p.crop) { if (NE.plant(idx, farmSel.value)) { lastFarmSig = ""; renderFarm(); } }
          else if (Date.now() >= p.readyAt) { if (NE.harvest(idx, false)) { lastFarmSig = ""; renderFarm(); renderSkillDetail(true); } }
          else NE.log(D.CROP_BY_ID[p.crop].name + " is still growing…");
        };
      });
    }
    // progress
    var now = Date.now();
    state.plots.forEach(function (p, idx) {
      var fill = document.querySelector('[data-growfill="' + idx + '"]');
      var txt = document.querySelector('[data-growtxt="' + idx + '"]');
      var card = document.querySelector('[data-plot="' + idx + '"]');
      if (!p.crop || !fill) return;
      var pct = Math.min(100, ((now - p.plantedAt) / Math.max(1, p.growMs)) * 100);
      fill.style.width = pct + "%";
      if (txt) txt.textContent = now >= p.readyAt ? "RIPE — click to harvest!" : NE.fmtDuration((p.readyAt - now) / 1000) + " left";
      if (card) card.classList.toggle("ripe", now >= p.readyAt);
    });
  }

  /* ---------- inventory ---------- */
  var lastInvSig = "";
  function renderInventory() {
    var q = ($("invSearch").value || "").toLowerCase();
    var keys = Object.keys(state.inv).filter(function (id) { return NE.invCount(id) > 0; });
    keys.sort(function (a, b) { return (D.RESOURCES[b].value - D.RESOURCES[a].value) || D.RESOURCES[a].name.localeCompare(D.RESOURCES[b].name); });
    var sig = keys.map(function (id) { return id + "=" + NE.invCount(id); }).join(",") + "|" + q;
    if (sig === lastInvSig) return;
    lastInvSig = sig;
    var shown = q ? keys.filter(function (id) { return D.RESOURCES[id].name.toLowerCase().indexOf(q) >= 0; }) : keys;
    var totalVal = keys.reduce(function (acc, id) { return acc + NE.invCount(id) * D.RESOURCES[id].value; }, 0);
    $("invSummary").textContent = keys.length + " item types · worth ◆ " + fmt(totalVal) + " if sold";
    $("invList").innerHTML = shown.length ? shown.map(function (id) {
      var r = D.RESOURCES[id];
      return '<div class="inv-row"><div class="i-main"><div class="i-name">' + esc(r.name) + '</div>' +
        '<div class="i-sub">' + (r.skill ? D.SKILL_BY_ID[r.skill].name : "Farm") + (r.tier >= 0 ? " · tier " + (r.tier + 1) : "") + ' · ◆ ' + fmt(r.value) + " ea</div></div>" +
        '<div class="i-count">× ' + fmt(NE.invCount(id)) + '</div>' +
        (NE.isConsumable(id) ? '<button class="btn small" data-use="' + id + '" title="Use for a timed buff">Use</button>' : '') +
        '<button class="btn small" data-sell1="' + id + '">Sell 1</button><button class="btn small" data-sellall="' + id + '">All</button></div>';
    }).join("") : '<div class="dim small">Nothing yet. Your first minute of Mining fixes that.</div>';
    $("invList").querySelectorAll("[data-use]").forEach(function (b) { b.onclick = function () { if (NE.useConsumable(b.dataset.use)) { beep(990); lastInvSig = ""; renderInventory(); renderHeader(); } }; });
    $("invList").querySelectorAll("[data-sell1]").forEach(function (b) { b.onclick = function () { NE.sellRes(b.dataset.sell1, false); lastInvSig = ""; renderInventory(); renderHeader(); }; });
    $("invList").querySelectorAll("[data-sellall]").forEach(function (b) { b.onclick = function () { NE.sellRes(b.dataset.sellall, true); lastInvSig = ""; renderInventory(); renderHeader(); }; });
  }
  $("invSearch").addEventListener("input", function () { lastInvSig = ""; renderInventory(); });

  /* ---------- quests tab ---------- */
  function renderQuests() {
    var doneN = Object.keys(state.questsDone).length;
    $("questList").innerHTML = '<div class="quest-row" style="border-color:#8a6d1d"><div class="q-name">🏆 Trophy Room — ' + doneN + ' / ' + D.QUESTS.length + ' trophies</div><div class="q-desc">Title earned: <b style="color:var(--accent)">' + esc(titleFor(NE.playerLvl())) + '</b> · next title at the next milestone level.</div></div>' + D.QUESTS.map(function (qq) {
      var done = !!state.questsDone[qq.id];
      return '<div class="quest-row' + (done ? " done" : "") + '"><div class="q-name">' + (done ? "✅ " : "⬜ ") + esc(qq.name) + '</div>' +
        '<div class="q-desc">' + esc(qq.desc) + ' · reward ◆ ' + fmt(qq.gold) + '</div></div>';
    }).join("");
  }

  /* ---------- combos + stats tab ---------- */
  function renderCombos() {
    var syn = NE.activeSynergies(), pairs = NE.activePairs();
    var h = '<h3 class="subhead" style="border:0;padding:0;margin-top:0">Slot synergies (run all three together)</h3>';
    D.SYNERGIES.forEach(function (sy) {
      var on = syn.indexOf(sy) >= 0;
      h += '<div class="combo-row' + (on ? " active" : "") + '"><span class="c-name">' + esc(sy.name) + '</span> +' + Math.round(sy.bonus * 100) + '% XP<br>' +
        sy.skills.map(function (id) { return D.SKILL_BY_ID[id].icon + " " + D.SKILL_BY_ID[id].name; }).join(" + ") +
        '<div class="dim">' + esc(sy.desc) + (on ? '<br><b style="color:var(--green)">ACTIVE</b>' : '') + '</div></div>';
    });
    h += '<h3 class="subhead">Resonances (pairs, +15% XP to the second skill)</h3>';
    [["mining","smelting"],["fishing","cooking"],["woodcutting","smelting"],["farming","cooking"],["hunting","leatherworking"],["fishing","farming"],["mining","woodcutting"]].forEach(function (pr) {
      var on = pairs.some(function (p) { return p[0] === pr[0] && p[1] === pr[1]; });
      h += '<div class="pair-row">' + (on ? "🔗 " : "· ") + D.SKILL_BY_ID[pr[0]].name + " + " + D.SKILL_BY_ID[pr[1]].name + '</div>';
    });
    h += '<h3 class="subhead">Offline</h3><div class="pair-row">Cap: <b style="color:var(--text)">' + Math.round(NE.offlineCapMs() / 3600000) + 'h</b> (24h base + Dreamwalking/Chronomancy). Stance: <b style="color:var(--text)">' + esc(state.stance) + '</b>. Puppeteering Lv ' + NE.skillLvl("puppeteering") + ' sharpens your offline selves.</div>';
    $("comboList").innerHTML = h;
    var st = state.stats;
    var maxed = D.SKILLS.filter(function (s) { return NE.skillLvl(s.id) >= 300; }).length;
    var n99 = D.SKILLS.filter(function (s) { return NE.skillLvl(s.id) >= 99; }).length;
    $("lifeStats").innerHTML =
      "Player level <b>" + NE.playerLvl() + "</b><br>" +
      "Actions completed <b>" + fmt(st.actions) + "</b><br>" +
      "Enemies defeated <b>" + fmt(st.kills) + "</b><br>" +
      "Plots harvested <b>" + fmt(st.harvests) + "</b><br>" +
      "Skills at Lv 99+ <b>" + n99 + " / 60</b><br>" +
      "Skills at Lv 300 <b>" + maxed + " / 60</b><br>" +
      "Paradox surges <b>" + fmt(st.paradoxes) + "</b><br>" +
      "Time in this life <b>" + NE.fmtDuration(st.playSeconds) + "</b>" +
      (state.offlineHistory && state.offlineHistory.length ? "<br><br><b>Recent returns</b><br><span class='small'>" + state.offlineHistory.slice(0, 3).map(function (x) { return esc(x); }).join("<br>") + "</span>" : "");
  }

  /* ---------- shop tab ---------- */
  function renderShop() {
    var tier = (state.shop && state.shop.speedTier) || 0;
    var cur = NE.speedMult();
    var h = '<div class="combo-row shop-card"><span class="c-name">Current game speed: ×' + cur + '</span><div class="dim">Gold ◆ ' + fmt(state.player.gold) + ' · engines are permanent and bought in order</div></div>';
    D.SHOP_ITEMS.forEach(function (item, i) {
      var myTier = i + 1;
      var owned = tier >= myTier, isCurrent = tier === myTier, isNext = tier === i;
      h += '<div class="combo-row shop-card"' + (isCurrent ? ' style="border-color:var(--accent)"' : '') + '>' +
        '<div class="shop-head"><span class="c-name">' + item.icon + ' ' + esc(item.name) + '</span><span class="shop-price">×' + item.mult + '</span></div>' +
        '<div class="dim">' + esc(item.desc) + '</div>';
      if (isCurrent) h += '<button class="btn small running" disabled>ACTIVE — running at ×' + cur + '</button>';
      else if (owned) h += '<button class="btn small" disabled>Owned (superseded by ×' + cur + ')</button>';
      else if (isNext) h += '<button class="btn small primary" data-buyspeed="' + myTier + '"' + (state.player.gold < item.price ? ' disabled' : '') + '>Buy for ◆ ' + fmt(item.price) + ' gold</button>';
      else h += '<button class="btn small" disabled>🔒 Buy the ×' + D.SHOP_ITEMS[i - 1].mult + ' engine first</button>';
      h += '</div>';
    });
    h += '<div class="combo-row shop-card"><span class="c-name">🛠️ Helpers & Automation</span><div class="dim">Permanent upgrades — farm automation, XP, gold, combat and offline.</div></div>';
    D.SHOP_HELPERS.forEach(function (item) {
      var owned = NE.hasHelper(item.id);
      var reqMissing = item.req ? item.req.filter(function (r) { return !NE.hasHelper(r); }) : [];
      h += '<div class="combo-row shop-card">' +
        '<div class="shop-head"><span class="c-name">' + item.icon + ' ' + esc(item.name) + '</span><span class="shop-price">◆ ' + fmt(item.price) + '</span></div>' +
        '<div class="dim">' + esc(item.desc) + '</div>';
      if (owned) h += '<button class="btn small running" disabled>Owned ✓</button>';
      else if (reqMissing.length) h += '<button class="btn small" disabled>🔒 Needs ' + reqMissing.map(function (r) { var n = r; D.SHOP_HELPERS.forEach(function (x) { if (x.id === r) n = x.name; }); return n; }).join(" + ") + '</button>';
      else h += '<button class="btn small primary" data-buyhelper="' + item.id + '"' + (state.player.gold < item.price ? ' disabled' : '') + '>Buy for ◆ ' + fmt(item.price) + ' gold</button>';
      h += '</div>';
    });
    NE.normalizeShop();
    var gain = NE.prestigeGain();
    h += '<div class="combo-row shop-card"><span class="c-name">🌟 World Ages (Prestige)</span>' +
      '<div class="dim">Ages completed: <b>' + (state.prestige.ages || 0) + '</b> · Age Shards: <b>' + fmt(state.prestige.shards || 0) + '</b>. Prestige at player Lv50+: resets player/skills/inventory/plots/zones, but KEEPS shop purchases, mastery, mutations, presets and compendium. Next prestige: +' + gain + ' shards.</div>' +
      '<button class="btn small primary" data-prestige="1"' + (gain <= 0 ? ' disabled' : '') + '>' + (gain > 0 ? '🌟 Prestige now (gain +' + gain + ' shards)' : '🔒 Reach player Lv 50 to prestige') + '</button></div>';
    D.AGE_UPGRADES.forEach(function (u) {
      var lvl = NE.ageLvl(u.id), cost = u.baseCost * (lvl + 1), maxed = lvl >= u.max;
      h += '<div class="combo-row shop-card"><div class="shop-head"><span class="c-name">' + u.icon + ' ' + esc(u.name) + ' Lv ' + lvl + '/' + u.max + '</span><span class="shop-price">◆ ' + fmt(cost) + ' shards</span></div>' +
        '<div class="dim">' + esc(u.desc) + '</div>' +
        '<button class="btn small primary" data-buyage="' + u.id + '"' + (maxed || (state.prestige.shards || 0) < cost ? ' disabled' : '') + '>' + (maxed ? 'MAXED ✓' : 'Buy Lv ' + (lvl + 1) + ' — ◆ ' + fmt(cost) + ' shards') + '</button></div>';
    });
    $("shopList").innerHTML = h;
    $("shopList").querySelectorAll("[data-buyspeed]").forEach(function (b) {
      b.onclick = function () { if (NE.buySpeed(parseInt(b.dataset.buyspeed, 10))) { renderShop(); renderHeader(); } };
    });
    $("shopList").querySelectorAll("[data-buyhelper]").forEach(function (b) {
      b.onclick = function () { if (NE.buyHelper(b.dataset.buyhelper)) { beep(880); renderShop(); renderHeader(); } };
    });
    $("shopList").querySelectorAll("[data-buyage]").forEach(function (b) {
      b.onclick = function () { if (NE.buyAgeUpgrade(b.dataset.buyage)) { beep(1174); renderShop(); renderHeader(); renderCompass(); } };
    });
    $("shopList").querySelectorAll("[data-prestige]").forEach(function (b) {
      b.onclick = function () {
        if (confirm("Prestige? Player level, skills, inventory, gold, plots and zones reset. Shop, mastery, mutations, presets and compendium are kept.")) {
          if (NE.doPrestige()) { NE.save(); location.reload(); }
        }
      };
    });
  }

  /* ---------- log ---------- */
  function renderLog() {
    $("logList").innerHTML = state.events.slice(0, 14).map(function (e) { return '<div class="le">' + esc(e) + '</div>'; }).join("");
  }

  /* ---------- tabs ---------- */
  document.querySelectorAll(".tab").forEach(function (t) {
    t.onclick = function () {
      document.querySelectorAll(".tab").forEach(function (x) { x.classList.toggle("active", x === t); });
      ["inv", "quests", "combos", "shop"].forEach(function (k) { $("tab-" + k).classList.toggle("hidden", k !== t.dataset.tab); });
      if (t.dataset.tab === "quests") renderQuests();
      if (t.dataset.tab === "combos") renderCombos();
      if (t.dataset.tab === "shop") renderShop();
    };
  });

  /* ---------- header buttons ---------- */
  $("btnFeast").onclick = function () { NE.feast(); beep(880); renderHeader(); };
  $("btnSound").onclick = function () { state.soundOn = state.soundOn === false ? true : false; if (state.soundOn) beep(880); renderHeader(); };
  $("btnHelp").onclick = function () { $("helpModal").classList.remove("hidden"); };
  $("btnCloseHelp").onclick = function () { $("helpModal").classList.add("hidden"); };
  $("btnCloseOffline").onclick = function () { $("offlineModal").classList.add("hidden"); };
  $("btnExport").onclick = function () {
    var blob = new Blob([NE.exportSave()], { type: "application/json" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "neverexit-save.json";
    a.click();
    URL.revokeObjectURL(a.href);
  };
  $("btnImport").onclick = function () { $("importFile").click(); };
  $("importFile").onchange = function () {
    var f = $("importFile").files[0];
    if (!f) return;
    f.text().then(function (txt) {
      if (NE.importSave(txt)) { state = NE.state(); NE.log("Save imported. Welcome back, traveller."); location.reload(); }
      else alert("That file doesn't look like a NEVEREXIT save.");
    });
  };
  $("btnReset").onclick = function () {
    if (confirm("Abandon this life and start over at level 1? This cannot be undone.") && confirm("Really sure? Export first if you want a backup.")) {
      NE.resetAll(); location.reload();
    }
  };
  $("stanceSel").value = state.stance || "tended";
  $("stanceSel").onchange = function () {
    state.stance = $("stanceSel").value;
    NE.log("Offline stance: " + state.stance + ". Your camp will behave accordingly while you're away.");
  };

  /* ---------- presets + queue controls ---------- */
  function renderPresets() {
    NE.normalizeShop();
    var box = $("presetChips");
    if (!box) return;
    box.innerHTML = state.presets.map(function (p, i) {
      return '<span class="preset-chip">📌 ' + esc(p.name) + '<button class="btn small" data-applypreset="' + i + '">Apply</button><button class="btn small ghost" data-delpreset="' + i + '" title="Delete">×</button></span>';
    }).join(" ");
    box.querySelectorAll("[data-applypreset]").forEach(function (b) { b.onclick = function () { if (NE.applyPreset(+b.dataset.applypreset)) { beep(660); renderSlots(true); renderSkillDetail(true); } }; });
    box.querySelectorAll("[data-delpreset]").forEach(function (b) { b.onclick = function () { NE.deletePreset(+b.dataset.delpreset); renderPresets(); }; });
  }
  (function buildQueueControls() {
    var ss = $("queueSlotSel"), sks = $("queueSkillSel"), ts = $("queueTierSel");
    if (!ss) return;
    for (var i = 0; i < NE.MAX_SLOTS; i++) { var o = document.createElement("option"); o.value = i; o.textContent = "Slot " + (i + 1) + " (Lv " + NE.SLOT_LEVELS[i] + "+)"; ss.appendChild(o); }
    D.SKILLS.forEach(function (s) { var o2 = document.createElement("option"); o2.value = s.id; o2.textContent = s.icon + " " + s.name; sks.appendChild(o2); });
    function fillTiers() {
      ts.innerHTML = "";
      for (var t = 0; t < 30; t++) { var ot = document.createElement("option"); ot.value = t; ot.textContent = "T" + (t + 1) + " " + NE.resName(sks.value + "_" + t) + " (Lv " + D.TIER_LEVELS[t] + ")"; ts.appendChild(ot); }
    }
    sks.onchange = fillTiers; fillTiers();
    $("btnAddQueue").onclick = function () { NE.addQueue(+ss.value, sks.value, +ts.value); renderSlots(true); };
    $("btnSavePreset").onclick = function () { var nm = $("presetName").value.trim(); NE.savePreset(nm || undefined); $("presetName").value = ""; renderPresets(); beep(660); };
    var at = $("autoTierChk");
    at.checked = state.autoTier !== false;
    at.onchange = function () { state.autoTier = at.checked; NE.log("Auto-upgrade tiers " + (at.checked ? "ON — slots jump to your newest tier.": "OFF.")); };
  })();

  /* ---------- boot offline ---------- */
  function bootOffline() {
    if (loaded.fresh) {
      NE.log("🌱 A new life. Start slot 1: pick Mining on the left, then Slot 1 on Copper Ore.");
      NE.log("Woodcutting, Fishing, Farming and Foraging are all level-1 friendly too.");
      return;
    }
    var summary = NE.simulateOffline(loaded.elapsedMs);
    if (summary.length) {
      $("offlineBody").textContent = summary.join("\n");
      $("offlineModal").classList.remove("hidden");
    }
    NE.save();
  }

  /* ---------- main loop (250ms tick: low CPU by design) ---------- */
  var slowTick = 0;
  function loop() {
    var now = Date.now();
    var dt = Math.min(10, (now - lastNow) / 1000);
    lastNow = now;
    NE.tick(dt);
    var plNow = NE.playerLvl();
    if (plNow > prevPlayerLvl) { prevPlayerLvl = plNow; beep(880); }
    renderNode();
    renderHeader();
    renderSlots(false);
    refreshSkillRows();
    renderSkillDetail(false);
    refreshAdventure();
    renderFarm();
    refreshBuyButton();
    renderLog();
    slowTick++;
    if (slowTick % 2 === 0) renderInventory();
    if (slowTick % 4 === 0) { renderCompass(); if (!$("tab-quests").classList.contains("hidden")) renderQuests(); if (!$("tab-combos").classList.contains("hidden")) renderCombos(); if (!$("tab-shop").classList.contains("hidden")) renderShop(); }
    saveTimer += dt;
    if (saveTimer >= 5) { saveTimer = 0; NE.save(); $("saveState").textContent = "saved " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); }
  }
  function fullRender() {
    renderHeader(); renderSlots(true); refreshSkillRows(); renderSkillDetail(true);
    renderAdvButtons(); refreshAdventure(); renderFarm(); renderInventory(); renderLog();
    $("stanceSel").value = state.stance || "tended";
    zoneSel.value = state.adventure.zone;
    farmSel.value = state.farmCrop || "crop_potato";
    renderPresets(); renderCompass(); renderNode();
  }

  fullRender();
  bootOffline();
  if (!loaded.fresh) fullRender();
  window.addEventListener("beforeunload", function () { NE.save(); });
  setInterval(loop, 250);
})();