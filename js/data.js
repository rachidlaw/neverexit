/* NEVEREXIT — data.js : 60 skills, 30 tiers each, 20 zones, 30 crops, quests.
   Pure data + derived tables. No DOM. Loaded before engine.js.          */
(function (global) {
  "use strict";

  /* 30 tiers per skill: unlock every 10 levels (last at 288). XP/duration are
     generated curves, tuned so Lv99 ~= 26h and Lv300 ~= 115h focused (raw). */
  var TIER_LEVELS = [], TIER_DUR = [], TIER_XP = [], TI;
  for (TI = 0; TI < 30; TI++) {
    TIER_LEVELS.push(TI === 0 ? 1 : (TI === 29 ? 288 : 1 + TI * 10));
    TIER_DUR.push(Math.round((2.4 + TI * 0.22) * 10) / 10);
    TIER_XP.push(Math.max(1, Math.round(6 * Math.pow(1 + TI, 1.25))));
  }
  var TIER_ADJ = ["Eternal ", "Infinite ", "Astral ", "Celestial ", "Abyssal ", "Primal ", "Ethereal ", "Temporal ", "Quantum ", "Solar ", "Lunar ", "Stellar ", "Voidtouched ", "Dragonscale ", "Worldforged ", "Sunforged ", "Moonforged ", "Starforged ", "Ancient ", "Genesis ", "Omega "];

  var CATS = {
    gather:  { name: "Gathering",  color: "#7bc47f" },
    craft:   { name: "Crafting",   color: "#e0a458" },
    mind:    { name: "Mind & Magic", color: "#9a8ce0" },
    combat:  { name: "Body & Combat", color: "#e06c75" },
    world:   { name: "World & Tech", color: "#56b6c2" },
    living:  { name: "Living Arts", color: "#d7b24a" }
  };

  // proc: processing skill. from = input skill ids consumed per cycle (see engine recipes).
  // verb: flavour verb used in generated action names.
  function S(id, name, icon, cat, desc, res, verb, proc, from) {
    return { id: id, name: name, icon: icon, cat: cat, desc: desc,
             res: res.split("|"), verb: verb || "Train", proc: !!proc, from: from || null };
  }

  var SKILLS = [
    /* ---- GATHERING (8) ---- */
    S("mining","Mining","⛏️","gather","Dig ore and stone from the deep places.","Copper Ore|Tin Ore|Iron Ore|Silver Ore|Gold Ore|Platinum Ore|Cobalt Ore|Nickel Ore|Zinc Ore|Lead Ore|Tungsten Ore|Titanium Ore|Chromium Ore|Manganese Ore|Vanadium Ore|Bauxite Ore|Palladium Ore|Osmium Ore|Iridium Ore|Rhodium Ore|Uranium Ore|Thorium Ore|Antimony Ore|Bismuth Ore|Mithril Ore|Adamant Ore|Orichalcum Ore|Starmetal Ore|Dragonbone Ore|Genesis Ore","Mine"),
    S("woodcutting","Woodcutting","🪓","gather","Fell trees. Every forest has a deeper forest.","Pine Wood|Oak Wood|Birch Wood|Cedar Wood|Maple Wood|Walnut Wood|Cherry Wood|Ash Wood|Beech Wood|Hickory Wood|Willow Wood|Bamboo|Mahogany Wood|Sandalwood|Teak Wood|Rosewood|Ebony Wood|Ironwood|Redwood|Balsa Wood|Worldwood|Sunwood|Moonwood|Starwood|Dragonwood|Phoenixwood|Voidwood|Godwood|Genesiswood|Omniwood","Chop"),
    S("fishing","Fishing","🎣","gather","Catch what the water is hiding today.","Raw Shrimp|Raw Trout|Raw Bass|Raw Salmon|Raw Tuna|Raw Eel|Raw Koi|Raw Catfish|Raw Pike|Raw Perch|Raw Herring|Raw Sardine|Raw Mackerel|Raw Cod|Raw Haddock|Raw Halibut|Raw Snapper|Raw Grouper|Raw Mahi-Mahi|Raw Swordfish|Raw Marlin|Raw Sturgeon|Raw Anglerfish|Raw Octopus|Raw Squid|Raw Lobster|Raw Crab|Raw Oyster|Leviathan Spawn|Golden Carp","Fish"),
    S("farming","Farming","🌾","gather","Grow food in the soil plots below. Also works from the field.","Wheat|Barley|Rice|Oats|Rye|Sorghum|Millet|Quinoa|Corn|Soybean|Potato|Sweet Potato|Carrot|Onion|Garlic|Tomato|Pumpkin|Melon|Grape|Strawberry|Apple|Pear|Peach|Plum|Cherry|Blueberry|Raspberry|Starfruit|Moonmelon|Ambrosia Fruit","Harvest"),
    S("foraging","Foraging","🍄","gather","Wild things, gathered wild.","Wild Berries|Mushrooms|Wild Herbs|Honeycomb|Truffle|Hazelnut|Acorn|Chestnut|Walnut|Wild Garlic|Nettle|Dandelion|Chamomile|Lavender|Sage|Thyme|Mint|Ginger Root|Turmeric Root|Elderberry|Blackberry|Gooseberry|Moonpetal|Embercap|Frostberry|Glowcap|Starlily|Phoenix Bloom|Worldroot Flower|Ambrosia","Forage"),
    S("hunting","Hunting","🐗","gather","Track, fell, and use every part.","Raw Venison|Boar Hide|Deer Pelt|Rabbit Pelt|Fox Pelt|Wolf Pelt|Bear Hide|Boar Tusk|Elk Antler|Moose Antler|Bison Hide|Rhino Horn|Ivory Tusk|Tiger Pelt|Lion Skin|Crocodile Hide|Shark Fin|Whalebone|Mammoth Tusk|Sabertooth Fang|Bone|Chitin|Antlers|Dragon Scale|Phoenix Feather|Kraken Ink Sac|Beholder Eyeball|Griffin Feather|World Beast Hide|First Trophy","Hunt"),
    S("prospecting","Prospecting","🔎","gather","Sand, clay, and the gems asleep inside them.","Sand|Clay|Gravel|Flint|Obsidian|Quartz|Amethyst|Topaz|Garnet|Opal|Jade|Onyx|Sapphire|Ruby|Emerald|Diamond|Aquamarine|Turquoise|Moonstone|Sunstone|Bloodstone|Citrine|Peridot|Spinel|Zircon|Void Gem|Genesis Gem|Star Gem|World Gem|First Gem","Prospect"),
    S("archaeology","Archaeology","🏺","gather","Dig up what the world forgot to bury properly.","Fossil Shard|Ancient Coin|Relic Fragment|Sun Disc|Stone Tablet|Golden Mask|Star Map|Worldseed Shard|First Artifact","Excavate"),

    /* ---- CRAFTING (12) ---- */
    S("smelting","Smelting","🔥","craft","Ore in, ingots out. Runs happily beside your miners.","Copper Ingot|Tin Ingot|Iron Ingot|Silver Ingot|Gold Ingot|Platinum Ingot|Mithril Ingot|Adamant Ingot|Starmetal Ingot","Smelt",true,["mining"]),
    S("cooking","Cooking","🍳","craft","Raw catches become meals. Meals become XP and healing.","Cooked Shrimp|Roast Trout|Seared Bass|Feast Salmon|Royal Tuna|Spiced Eel|Koi Soup|Leviathan Steak|Golden Feast","Cook",true,["fishing","farming"]),
    S("blacksmithing","Blacksmithing","⚒️","craft","Ingots and timber become gear. Gear feeds combat.","Bronze Gear|Iron Gear|Silver Gear|Gold Gear|Platinum Gear|Mithril Gear|Adamant Gear|Starmetal Gear|Genesis Gear","Forge",true,["smelting","woodcutting"]),
    S("crafting","Crafting","🧰","craft","Small useful things, made from whatever is at hand.","Trinket|Travel Pouch|Trap Kit|Grappling Hook|Explosive Satchel|Clockwork Charm|Sky Kit|Void Satchel|Omni Trinket","Craft",true,["woodcutting","foraging"]),
    S("carpentry","Carpentry","🔨","craft","Wood becomes furniture, frames, and futures.","Plank Stack|Oak Crate|Birch Chair|Cedar Table|Redwood Cabinet|Ebony Throne|Worldwood Gate|Sunwood Altar|Voidwood Monolith","Build",true,["woodcutting"]),
    S("masonry","Masonry","🧱","craft","Stone, brick, and things meant to outlive empires.","Stone Block|Brick|Roof Tile|Pillar|Vault Block|Temple Block|Obsidian Block|Moonstone Block|World Block", "Mason",true,["prospecting"]),
    S("tailoring","Tailoring","🧵","craft","Field fibre becomes clothing worth wearing.","Cloth|Padded Garb|Linen Robe|Silk Garb|Velvet Robe|Starweave Garb|Dragonhide Garb|Celestial Robe|Omni Garb","Tailor",true,["farming"]),
    S("leatherworking","Leatherworking","🥾","craft","Pelts and hides, cured into armour and goods.","Leather Strap|Pelt Armor|Hide Boots|Scale Armor|Chitin Gear|Dragon Leather|Phoenix Leather|Void Leather|Genesis Leather","Cure",true,["hunting"]),
    S("alchemy","Alchemy","⚗️","craft","Wild reagents become potent elixirs.","Minor Elixir|Ember Tonic|Stoneblood Draught|Tidewater Elixir|Storm Essence|Moon Draught|Sun Elixir|Void Philter|Elixir of Ages","Brew elixir",true,["foraging","herbalism"]),
    S("brewing","Brewing","🍺","craft","Grain and fruit, patiently turned into drink.","Ale|Mead|Wine|Spiced Wine|Moonwine|Ember Ale|Star Cider|Ambrosia|Elixir of Ages","Ferment",true,["farming","foraging"]),
    S("engineering","Engineering","⚙️","craft","Machines that make the idle hands unnecessary.","Spring|Gear Mechanism|Steam Engine|Clockwork Engine|Automaton Part|Sky Engine|Void Engine|Chrono Engine|Omni Engine","Engineer",true,["smelting","carpentry"]),
    S("jewelcrafting","Jewelcrafting","💎","craft","Gems in metal settings: wearable wealth.","Copper Ring|Silver Ring|Ruby Amulet|Sapphire Circlet|Emerald Pendant|Diamond Tiara|Void Gem Ring|Genesis Crown|Omni Sigil","Set jewels",true,["prospecting","smelting"]),

    /* ---- MIND & MAGIC (10) ---- */
    S("runecrafting","Runecrafting","🔮","mind","Carve power into shards that hum when lies pass by.","Rune Shard|Ember Rune|Stone Rune|Tide Rune|Storm Rune|Moon Rune|Sun Rune|Void Rune|Rune of Everything","Carve runes"),
    S("enchanting","Enchanting","✨","mind","Pour rune-power into ordinary things.","Enchanted Shard|Glowing Charm|Warded Trinket|Blazing Charm|Storm Sigil|Moonlit Charm|Solar Sigil|Void Ward|Omni Enchantment","Enchant",true,["runecrafting","prospecting"]),
    S("astrology","Astrology","⭐","mind","Read the sky. The sky, obligingly, reads back.","Starlight|Star Chart|Constellation Map|Comet Tail|Meteor Shard|Zodiac Wheel|Nebula Thread|Dark Star|First Star","Chart stars"),
    S("divination","Divination","🔯","mind","Ask the future questions it enjoys answering.","Omen|Cast Bones|Scrying Image|Prophecy Fragment|Fate Thread|Doom Omen|Golden Prophecy|World Omen|Final Answer","Divine"),
    S("summoning","Summoning","👁️","mind","Things answer when called correctly. And sometimes otherwise.","Spirit Bond|Echo Servant|Bound Sprite|Storm Servant|Moon Servant|Sun Servant|Void Servant|World Servant|First Servant","Summon",true,["hunting","astrology"]),
    S("necromancy","Necromancy","💀","mind","Have a professional relationship with the dead.","Bone Charm|Soul Ember|Grave Wrap|Wraith Thread|Death Shroud|Soul Lantern|Eternal Shard|World-Eater Bone|First Death","Raise"),
    S("chronomancy","Chronomancy","⏳","mind","Borrow time. Everyone lends. No one audits.","Time Shard|Second Echo|Minute Echo|Hour Echo|Frozen Moment|Stolen Day|Eternity Shard|Paradox Core|First Second","Bend time"),
    S("dreamwalking","Dreamwalking","🌙","mind","Your offline self trains harder. Raises your offline cap.","Dream Thread|Lucid Shard|Sleeping Draft|Dream Gate|Night Key|Dream Archive|Oneiric Crown|Shared Dream|World Dream","Dreamwalk"),
    S("linguistics","Linguistics","📜","mind","Translate the tablets. Some sentences translate you back.","Phrasebook|Deciphered Tablet|Old Tongue Primer|Dead Language Scroll|Star Script|World Script|First Language|Unholy Grammar|True Name","Translate"),
    S("glitchcraft","Glitchcraft","🌀","mind","The world has seams. You have fingers.","Glitch Fragment|Bug Shard|Syntax Error|Broken Reflection|Static Bloom|Null Object|Corrupted Star|Paradox Seed|Source Code","Glitch"),

    /* ---- BODY & COMBAT (9) ---- */
    S("swordsmanship","Swordsmanship","⚔️","combat","The honest argument, swung. Trains fast in combat.","Sword Insight|Blade Form|Cutting Exercise|Duel Form|Sword Saint Form|Myrmidon Form|World-Cleaving Form|Starfall Form|Final Form","Drill blade"),
    S("archery","Archery","🏹","combat","Distance is just closeness with better manners.","Arrowhead|Bow Form|Draw Exercise|Longshot Form|Sky Form|Starshot Form|Worldshot Form|Comet Form|Final Arrow","Drill bow"),
    S("spellweaving","Spellweaving","🪄","combat","Words that do damage when pronounced correctly.","Spell Fragment|Cast Form|Weaving Exercise|Battle Chant|Storm Form|Moon Form|Sun Form|Void Form|Final Word","Weave spells"),
    S("wardcraft","Wardcraft","🛡️","combat","The art of not being hit. Or hit less, later.","Ward Shard|Shield Form|Guard Exercise|Aegis Form|Bastion Form|Worldward Form|Starward Form|Eternal Ward|Final Bulwark","Drill wards"),
    S("vitality","Vitality","❤️","combat","Raises your max HP. Trains on every kill.","Vitality Draught|Deep Breath|Iron Body Drill|Giant Heart Form|Titan Form|Worldheart Form|Phoenix Form|Eternal Body|Final Heart","Train body"),
    S("agility","Agility","👟","combat","Speed up everything: attacks a little, actions a little.","Swift Tonic|Footwork Drill|Wind Form|Shadow Step Form|Comet Form|Worldstrider Form|Blink Form|Timeless Step|Final Dash","Train agility"),
    S("thieving","Thieving","🗝️","combat","Gold finds its way to you. It always did.","Lockpick|Pilfered Coin|Lifted Gem|Pocketed Purse|Guild Token|Shadow Cache|Vault Key|Dragon Hoard|World's Purse","Thieve"),
    S("stealth","Stealth","🥷","combat","Crits, ambushes, and being politely unnoticed.","Shadowcut Guide|Silent Step|Ambush Form|Night Form|Assassin Form|Worldshadow Form|Null Step|Eclipse Form|Final Shadow","Train stealth"),
    S("beastcalling","Beastcalling","🐺","combat","Your companion fights beside you. It has opinions.","Beast Bond|Call Whistle|Pack Form|Alpha Bond|Dire Companion|Worldbeast Bond|Starbeast Bond|Ancient Companion|First Friend","Call beasts"),

    /* ---- WORLD & TECH (11) ---- */
    S("sailing","Sailing","⛵","world","Horizons, harvested one at a time.","Knotwork|Sail Cloth|Chart Roll|Tidecoal|Storm Sail|Sky Sail|Void Sail|World Sail|Final Horizon","Sail"),
    S("cartography","Cartography","🗺️","world","Maps so good the territory gets nervous.","Sketch Map|Field Map|Regional Chart|Coastal Chart|Kingdom Chart|World Chart|Star Chart|Void Chart|Map of Everything","Map"),
    S("husbandry","Husbandry","🐄","world","Animals, kept, fed, and productively unbothered.","Egg|Milk Pail|Wool Bundle|Cheese Wheel|Honey Pot|Beeswax|Silk Cocoon|Golden Egg|Ambrosia Cream","Tend animals"),
    S("beekeeping","Beekeeping","🐝","world","Bees do the work. You take the credit and the honey.","Honeycomb|Beeswax|Royal Jelly|Hive Frame|Mead Barrel|Propolis|Golden Hive|Star Honey|World Hive","Tend bees"),
    S("botany","Botany","🌷","world","Crops grow faster near someone who understands them.","Seed Sample|Root Cutting|Flower Pressing|Specimen Jar|Rare Bulb|Living Fossil|Star Blossom|World Tree Seed|First Seed","Study plants"),
    S("geology","Geology","⛰️","world","You can hear where the ore is. Literally.","Stone Sample|Strata Map|Fault Line|Deep Core|Magma Sample|World Vein|Star Core|Mantle Heart|Planet's Heart","Survey geology"),
    S("meteorology","Meteorology","🌦️","world","Seasons obey you slightly more each year.","Barometer Reading|Cloud Seed|Rain Charm|Storm Chart|Season Wheel|Sky Engine Part|World Weather|Eternal Spring|Final Forecast","Read weather"),
    S("computing","Computing","💻","world","Automate. At 50 crops harvest themselves. At 100 machines help everywhere.","Punched Card|Script Scroll|Logic Gate|Relay Array|Automation Kit|Thinking Engine|Oracle Machine|World Computer|Omniscient Core","Compute"),
    S("diplomacy","Diplomacy","🤝","world","Better prices, better quests, better endings.","Letter of Introduction|Treaty Draft|Seal of Office|Embassy Gift|Royal Decree|World Treaty|Star Accord|Eternal Peace|Final Signature","Negotiate"),
    S("music","Music","🎵","world","Every synergy sings a little louder with this.","Tuning Fork|Wooden Flute|Silver Lyre|Golden Horn|Celestial Choir Part|World Hymn|Star Symphony|Silence Between Notes|Final Chord","Perform"),
    S("storytelling","Storytelling","📖","world","Every level-up is a chapter. You are the chapter too.","Tale Fragment|Campfire Story|Ballad Verse|Epic Chapter|Saga Scroll|World Chronicle|Star Legend|Living Myth|The Real Story","Tell stories"),

    /* ---- LIVING ARTS (10) ---- */
    S("herbalism","Herbalism","🌿","living","Plants, prepared properly, become medicine and money.","Herb Bundle|Healing Paste|Tincture|Poultice|Elixir Base|Worldroot|Phoenix Herb|Starleaf|First Medicine","Prepare herbs",true,["foraging"]),
    S("glassblowing","Glassblowing","🔍","living","Sand, fire, breath: lenses, vessels, wonders.","Glass Bead|Glass Vial|Lens|Prism|Crystal Orb|Sky Glass|Void Lens|Star Crystal|World Window","Blow glass",true,["prospecting"]),
    S("scribing","Scribing","✒️","living","Paper and ink, before computing made it nostalgic.","Paper Sheet|Ink Pot|Copied Scroll|Illuminated Page|Bound Tome|Star Ledger|World Archive|Living Book|Book of Everything","Scribe",true,["woodcutting","foraging"]),
    S("lockpicking","Lockpicking","🔐","living","Doors are suggestions. Chests are invitations.","Lockpick Set|Skeleton Key|Hairpin Kit|Master Keys|Guild Picks|Vault Opener|Dragonlock Key|Star Key|Key to Everything","Pick locks",true,["smelting"]),
    S("treasurehunting","Treasure Hunting","🧭","living","Old maps, older ground, newer gold.","Buried Clue|Rusty Cache|Sunken Chest|Pirate Strongbox|Temple Hoard|Dragon Cache|Void Vault|Star Treasury|World's Treasure","Hunt treasure",true,["cartography","sailing"]),
    S("falconry","Falconry","🦅","living","A hunting partner with excellent eyesight.","Falcon Glove|Training Hood|Hunting Bird|Swift Falcon|Sky Hunter|Storm Falcon|Star Falcon|World Falcon|First Falcon","Train falcons",true,["hunting","beastcalling"]),
    S("viticulture","Viticulture","🍇","living","Vines, patiently persuaded toward greatness.","Vine Cutting|Grape Cluster|Vintage Press|Oak Barrel|Vineyard Deed|Celestial Vintage|Star Vintage|World Vineyard|First Vintage","Tend vines",true,["farming"]),
    S("pottery","Pottery","🏺","living","Clay remembers every hand that shaped it.","Clay Pot|Fired Jar|Glazed Vase|Storage Urn|Temple Vessel|Moon Pottery|Star Porcelain|World Amphora|First Vessel","Throw pottery",true,["prospecting"]),
    S("perfumery","Perfumery","🌸","living","Scents worth money, bottled from fields.","Petal Sachet|Flower Oil|Perfume Vial|Royal Essence|Moon Musk|Sun Amber|Void Scent|Star Fragrance|First Scent","Blend perfumes",true,["foraging","botany"]),
    S("puppeteering","Puppeteering","🎭","living","Puppets have hands too. Your offline selves get better.","String Bundle|Wooden Puppet|Shadow Puppet|Clockwork Puppet|Star Marionette|Void Puppet|World Puppet|Soul Puppet|Puppet of You","Work puppets")
  ];

  var SKILL_BY_ID = {};
  SKILLS.forEach(function (s) { SKILL_BY_ID[s.id] = s; });

  /* ---- resources (every skill tier output + coal + crops) ---- */
  var RESOURCES = {};
  function addRes(id, name, value, skillId, tier, kind) {
    RESOURCES[id] = { id: id, name: name, value: value, skill: skillId || null,
                      tier: (tier === undefined ? -1 : tier), kind: kind || "mat" };
  }
  SKILLS.forEach(function (s) {
    for (var t = 0; t < 30; t++) {
      var nm = s.res[t] || (TIER_ADJ[t - 9] + s.res[(t - 9) % s.res.length]);
      addRes(s.id + "_" + t, nm, Math.max(1, Math.round(Math.pow(2.05, t) * (t + 1) * (s.proc ? 2 : 1))), s.id, t, s.id === "cooking" ? "food" : "mat");
    }
  });
  addRes("coal", "Coal", 4, "mining", 0, "mat");

  /* ---- crops: 20 real vegetables / fruits for the farm plots ---- */
  var CROPS = [
    ["crop_potato","Potato",20,3,1],["crop_carrot","Carrot",25,3,1],["crop_onion","Onion",40,4,5],
    ["crop_garlic","Garlic",60,3,10],["crop_lettuce","Lettuce",45,4,10],["crop_cabbage","Cabbage",80,3,15],
    ["crop_beetroot","Beetroot",90,4,15],["crop_pea","Pea",50,6,20],["crop_bean","Bean",70,6,20],
    ["crop_cucumber","Cucumber",75,5,25],["crop_tomato","Tomato",120,4,30],["crop_pepper","Pepper",130,4,35],
    ["crop_wheat","Wheat",180,6,40],["crop_barley","Barley",200,6,45],["crop_soy","Soybean",240,5,50],
    ["crop_corn","Corn",300,4,60],["crop_pumpkin","Pumpkin",600,3,75],["crop_melon","Melon",900,3,90],
    ["crop_strawberry","Strawberry",1200,5,110],["crop_grape","Grape",1800,4,130],
    ["crop_radish","Radish",270,5,140],["crop_turnip","Turnip",330,4,150],["crop_sweetpotato","Sweet Potato",480,4,165],
    ["crop_zucchini","Zucchini",540,5,180],["crop_eggplant","Eggplant",720,4,195],["crop_broccoli","Broccoli",900,4,210],
    ["crop_cauliflower","Cauliflower",1200,3,225],["crop_spinach","Spinach",1500,6,240],["crop_kale","Kale",1800,5,255],
    ["crop_leek","Leek",2400,5,270]
  ].map(function (c) {
    return { id: c[0], name: c[1], growSec: c[2], yieldQty: c[3], farmingLvl: c[4] };
  });
  CROPS.forEach(function (cr) {
    addRes(cr.id, cr.name, Math.round(cr.growSec * 0.06) + 2, "farming", -1, "crop");
  });
  var CROP_BY_ID = {};
  CROPS.forEach(function (cr) { CROP_BY_ID[cr.id] = cr; });

  /* ---- adventure zones: 20, player level gates every 10 ---- */
  var ZONE_NAMES = [
    ["Verdant Vale","Slime","Forest Wolf"],["Copperdeep Mines","Cave Bat","Goblin Foreman"],
    ["Sunken Shore","Mud Crab","Drowned Captain"],["Ember Wastes","Ash Imp","Magma Brute"],
    ["Thornwood","Thornling","Elder Treant"],["Frozen Hollow","Ice Wisp","Frost Giant"],
    ["Glass Desert","Glass Scorpion","Mirage King"],["Drowned Cathedral","Bell Ghost","Choir of the Deep"],
    ["Starfall Fields","Falling Star","Comet Horror"],["Abyssal Rift","Rift Horror","Void Maw"],
    ["Obsidian Throne","Obsidian Knight","Throne Warden"],["Garden of Teeth","Tooth Vine","The Gardener"],
    ["Clockwork City","Wind-Up Golem","The Mayor"],["Dreaming Deep","Lucid Horror","The Sleeper"],
    ["Paradox Flats","Glitch Hound","Syntax Error"],["First Battlefield","Echo Soldier","The Firstgeneral"],
    ["World's End","Endling","The Last Thing"],["Genesis Vault","Vault Guardian","The Lock Itself"],
    ["Outside Map","Unmapped Horror","Here Be Dragons"],["The Final Room","∫omething Missing","You, Repeatedly"]
  ];
  var ZONES = ZONE_NAMES.map(function (z, i) {
    return {
      idx: i, name: z[0], normal: z[1], boss: z[2],
      reqLvl: i * 10 + 1,
      enemyHp: Math.round(16 * Math.pow(2.55, i)),
      enemyDmg: Math.round(3 * Math.pow(2.15, i)) + 2,
      gold: Math.round(6 * Math.pow(2.5, i)),
      xp: Math.round(22 * Math.pow(1.62, i)),
      lootSkill: ["mining","woodcutting","fishing","foraging","hunting","prospecting"][i % 6],
      lootTier: Math.min(29, Math.floor(i * 1.4))
    };
  });

  /* ---- synergies: named combos when these skills occupy slots together ---- */
  var SYNERGIES = [
    { skills: ["mining","smelting","blacksmithing"], name: "Forge Line",    bonus: 0.50, desc: "+50% XP — ore to gear without ever stopping." },
    { skills: ["fishing","cooking","farming"],       name: "Harvest Table", bonus: 0.40, desc: "+40% XP — catch it, grow it, cook it." },
    { skills: ["woodcutting","carpentry","engineering"], name: "Workshop Flow", bonus: 0.45, desc: "+45% XP — timber becomes machines." },
    { skills: ["farming","herbalism","brewing"],     name: "Garden Alchemy",bonus: 0.40, desc: "+40% XP — the garden is a laboratory." },
    { skills: ["hunting","cooking","leatherworking"],name: "Full Use",      bonus: 0.40, desc: "+40% XP — nothing runs, nothing is wasted." },
    { skills: ["dreamwalking","chronomancy","puppeteering"], name: "The Long Sleep", bonus: 0.60, desc: "+60% XP — your other selves are busy." },
    { skills: ["swordsmanship","archery","spellweaving"], name: "War Council", bonus: 0.45, desc: "+45% XP — three disciplines argue productively." },
    { skills: ["glitchcraft","chronomancy","computing"], name: "Paradox Engine", bonus: 0.75, desc: "+75% XP — the rules file an incident report." }
  ];

  /* ---- quests / goals ladder (drives the 100+ hour direction) ---- */
  function Q(id, name, desc, check, gold) { return { id: id, name: name, desc: desc, check: check, gold: gold }; }
  var QUESTS = [
    Q("q_first_steps","First Steps","Reach player level 2 (unlocks slot 2)",["playerLvl",2],50),
    Q("q_triple","Three Lives at Once","Reach player level 5 (unlocks slot 3)",["playerLvl",5],250),
    Q("q_mine99","Heart of the Mountain","Get Mining to level 99",["skillLvl","mining",99],5000),
    Q("q_chop99","Forest, Felled Politely","Get Woodcutting to level 99",["skillLvl","woodcutting",99],5000),
    Q("q_fish99","The One That Got Away, Caught","Get Fishing to level 99",["skillLvl","fishing",99],5000),
    Q("q_farm99","Lord of the Plots","Get Farming to level 99",["skillLvl","farming",99],5000),
    Q("q_forge99","Forge Line Complete","Get Blacksmithing to level 99",["skillLvl","blacksmithing",99],8000),
    Q("q_chef99","Table for the World","Get Cooking to level 99",["skillLvl","cooking",99],8000),
    Q("q_any300","Beyond 99","Get any skill to level 300",["anySkillLvl",300],50000),
    Q("q_all99","The Full Omniverse","Get 10 different skills to level 99",["skillsAtLvl",99,10],100000),
    Q("q_all300","300 Club","Get 3 different skills to level 300",["skillsAtLvl",300,3],500000),
    Q("q_player100","Centurion","Reach player level 100",["playerLvl",100],250000),
    Q("q_player200","The Level After Last","Reach player level 200",["playerLvl",200],10000000),
    Q("q_player250","Beyond the Map's Edge","Reach player level 250",["playerLvl",250],50000000),
    Q("q_player300","Omniverse Incarnate","Reach player level 300 — every slot unlocked",["playerLvl",300],250000000),
    Q("q_kills10k","Ten Thousand, Personally","Defeat 10,000 adventure enemies",["stat","kills",10000],20000),
    Q("q_harvest1k","Feeding Yourself","Harvest 1,000 farm plots",["stat","harvests",1000],20000),
    Q("q_actions1m","A Million Tiny Motions","Complete 1,000,000 idle actions",["stat","actions",1000000],500000),
    Q("q_zone10","Past the Throne","Clear 250 kills in Obsidian Throne (zone 11)",["zoneKills",10,250],100000),
    Q("q_gold1b","Billionaire, Slowly","Hold 1 billion gold at once",["gold",1000000000],1000000),
    Q("q_dream150","Professional Sleeper","Get Dreamwalking to level 150",["skillLvl","dreamwalking",150],75000),
    Q("q_glitch150","Certified Glitch","Get Glitchcraft to level 150",["skillLvl","glitchcraft",150],75000),
    Q("q_tenslots","Ten Lives at Once","Reach player level 150 — the tenth slot",["playerLvl",150],5000000),
    Q("q_helper1","First Purchase","Buy any helper from the shop",["shopHelperCount",1],10000),
    Q("q_autofarm","Hands-Free Farming","Buy the Farm Automaton Mk II",["shopHelper","farmAutomaton"],250000),
    Q("q_bigfarm","Estate Farmer","Buy 10 extra farm plots (20 total)",["stat","plotsBought",10],100000),
    Q("q_any150","Past the Known Map","Get any skill to level 150",["anySkillLvl",150],25000),
    Q("q_speed2","Buy the Future","Buy any Overclock Engine in the shop",["shopTier",1],5000),
    Q("q_speed5","Fivefold Singularity","Buy the ×5 Overclock Engine",["shopTier",4],5000000)
  ];

  /* ---- shop: permanent game-speed engines, bought in order with gold ---- */
  var SHOP_ITEMS = [
    { id: "overclock2", name: "Overclock Engine Mk II", icon: "⏩", mult: 2, price: 1000,
      desc: "Everything runs twice as fast: action cycles, adventure attacks, crop growth and offline gains." },
    { id: "overclock3", name: "Overclock Engine Mk III", icon: "⏩", mult: 3, price: 25000,
      desc: "Triple speed. Your camp starts to blur." },
    { id: "overclock4", name: "Overclock Engine Mk IV", icon: "🚀", mult: 4, price: 500000,
      desc: "Fourfold speed. Calendars file complaints." },
    { id: "overclock5", name: "Overclock Engine Mk V — Singularity", icon: "🌌", mult: 5, price: 10000000,
      desc: "Fivefold speed. Time asks you to slow down. Time loses." }
  ];

  /* ---- shop helpers: permanent quality-of-life / power purchases ---- */
  var SHOP_HELPERS = [
    { id: "autoHarvest", name: "Auto-Harvest Arm", icon: "🤖", price: 5000, req: null,
      desc: "Ripe plots harvest themselves the moment they're ready (Farming XP included)." },
    { id: "autoPlant", name: "Auto-Planter", icon: "🌱", price: 25000, req: null,
      desc: "Empty plots automatically plant your selected crop. Set the crop in the Farm panel." },
    { id: "fertilizerRig", name: "Auto-Fertilizer Rig", icon: "💧", price: 75000, req: null,
      desc: "All future crops grow 25% faster." },
    { id: "merchantsSeal", name: "Merchant's Seal", icon: "🪙", price: 150000, req: null,
      desc: "Everything you sell pays +50% gold." },
    { id: "scholarsSatchel", name: "Scholar's Satchel", icon: "🎒", price: 400000, req: null,
      desc: "+25% XP from every action, every skill." },
    { id: "warSaddle", name: "War Saddle", icon: "🐎", price: 750000, req: null,
      desc: "Your adventurer deals +50% damage." },
    { id: "heartCharm", name: "Heart Charm", icon: "❤️", price: 750000, req: null,
      desc: "+50% max HP, permanently." },
    { id: "dreamPillow", name: "Dream Pillow", icon: "🌙", price: 1500000, req: null,
      desc: "+12 hours to your offline gains cap (with Dreamwalking, up to the 72h ceiling)." },
    { id: "luckyHorseshoe", name: "Lucky Horseshoe", icon: "🧲", price: 2500000, req: null,
      desc: "+10% critical chance in adventure." },
    { id: "farmAutomaton", name: "Farm Automaton Mk II", icon: "🏭", price: 5000000, req: ["autoHarvest", "autoPlant"],
      desc: "Requires Auto-Harvest + Auto-Planter. The full loop runs itself, and harvests yield +50%." }
  ];

  /* ---- consumables: use a produced item for a timed buff ---- */
  var CONSUMABLE_DEFS = {
    alchemy:    { buff: "xp",    mult: 1.5, label: "Alchemist Insight" },
    brewing:    { buff: "speed", mult: 1.5, label: "Brewed Haste" },
    perfumery:  { buff: "yield", mult: 1.5, label: "Golden Scent" },
    enchanting: { buff: "xp",    mult: 2.0, label: "Radiant Enchantment" },
    herbalism:  { buff: "gold",  mult: 2.0, label: "Herbal Fortune" }
  };

  /* ---- skill mutations: pick 1 at each milestone ---- */
  var MUTATION_MILESTONES = [25, 50, 100, 150, 200, 250];
  var MUT_CHOICES = [
    { name: "Swift Hands", desc: "-15% cycle time for this skill (stacks per milestone)" },
    { name: "Deep Yield", desc: "+1 output per cycle for this skill (stacks)" },
    { name: "Sharp Mind", desc: "+20% XP for this skill (stacks)" }
  ];

  /* ---- prestige: World Ages ---- */
  var AGE_UPGRADES = [
    { id: "wisdom",       name: "Eternal Wisdom",     icon: "📚", max: 10, baseCost: 20,  desc: "+10% XP per level, forever." },
    { id: "goldenAge",    name: "Golden Age",         icon: "👑", max: 10, baseCost: 20,  desc: "+25% gold from selling & kills per level." },
    { id: "timeBlessing", name: "Time Blessing",      icon: "⏳", max: 3,  baseCost: 40,  desc: "+6h offline cap per level (72h ceiling)." },
    { id: "omniMastery",  name: "Omni Mastery",       icon: "🌈", max: 3,  baseCost: 60,  desc: "Omni Stream bonus +50% per level." },
    { id: "secondHarvest",name: "Second Harvest",     icon: "🌾", max: 3,  baseCost: 60,  desc: "+1 output per cycle on every action, per level." }
  ];

  /* ---- titles by player level ---- */
  var TITLES = [
    [300, "Omniverse Incarnate"], [250, "Living Legend"], [200, "The Level After Last"],
    [150, "Deca-Streamer"], [100, "Centurion"], [75, "Camp Legend"], [50, "Old Hand"],
    [25, "Trusted Camper"], [10, "Triple-Lifer"], [1, "New Arrival"]
  ];

  var SEASONS = [
    { name: "Spring", icon: "🌱", skill: "farming",   cat: "farming",     label: "Farming +30%" },
    { name: "Summer", icon: "☀️", skill: "fishing",   cat: "fishing",     label: "Fishing +30%" },
    { name: "Autumn", icon: "🍂", skill: "foraging",  cat: "foraging",    label: "Foraging +30%" },
    { name: "Winter", icon: "❄️", skill: "mining",    cat: "mining",      label: "Mining +30% (deep ore season)" }
  ];

  global.NE_DATA = {
    TIER_LEVELS: TIER_LEVELS, TIER_DUR: TIER_DUR, TIER_XP: TIER_XP,
    CATS: CATS, SKILLS: SKILLS, SKILL_BY_ID: SKILL_BY_ID,
    RESOURCES: RESOURCES, CROPS: CROPS, CROP_BY_ID: CROP_BY_ID,
    ZONES: ZONES, SYNERGIES: SYNERGIES, QUESTS: QUESTS, SEASONS: SEASONS, SHOP_ITEMS: SHOP_ITEMS, SHOP_HELPERS: SHOP_HELPERS,
    CONSUMABLE_DEFS: CONSUMABLE_DEFS, MUTATION_MILESTONES: MUTATION_MILESTONES, MUT_CHOICES: MUT_CHOICES,
    AGE_UPGRADES: AGE_UPGRADES, TITLES: TITLES
  };
})(typeof window !== "undefined" ? window : globalThis);