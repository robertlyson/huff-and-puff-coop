import {
  canAfford,
  HOUSE_RADIUS,
  HOUSE_TIERS,
  ITEMS,
  PIG_ORDER,
  PIG_PROFILES,
  PIG_ORDER_QUIPS,
  spendResources,
  STRUCTURES,
  TECH_TREE,
  WAVE_CONFIGS,
  WOLF_DECOY_QUIPS,
  WOLF_HUFF_QUIPS,
  WOLF_MUD_QUIPS,
  WOLF_SNEEZE_QUIPS,
  WORLD_RADIUS,
  type WaveConfig,
} from "./config";
import type {
  ClientCommand,
  FxPuff,
  GameState,
  ItemType,
  LobbyPlayer,
  PigEntity,
  PigId,
  ResourceNode,
  ResourceType,
  SfxEvent,
  StructureType,
  TechId,
  WolfEntity,
} from "./types";

let nextUid = 1;
function uid(prefix: string): string {
  return `${prefix}_${nextUid++}`;
}

function pickRandom<T>(arr: readonly T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function getWaveConfig(wave: number): WaveConfig {
  if (wave <= WAVE_CONFIGS.length) {
    return WAVE_CONFIGS[wave - 1];
  }
  const extra = wave - WAVE_CONFIGS.length;
  return {
    wave,
    title: `Endless Wave ${wave}: Hyper-Wolf Mk.${extra + 1}`,
    prepSeconds: 26,
    assaultSeconds: 52 + extra * 4,
    wolfHp: 950 + extra * 280,
    wolfSpeed: Math.min(72, 56 + extra * 2.5),
    huffDamage: 72 + extra * 14,
    pupCount: Math.min(6, 3 + extra),
    wolfIntroQuip: "“Endless mode?! I brought a SECOND leaf blower!!”",
    wolfDefeatQuip: "“Okay my lungs officially need a union break!”",
  };
}

function hasTech(state: GameState, techId: TechId): boolean {
  return state.unlockedTech.includes(techId);
}

function pushSfx(state: GameState, ev: SfxEvent): void {
  if (state.sfxQueue.length < 16) {
    state.sfxQueue.push(ev);
  }
}

function addFloatText(
  state: GameState,
  x: number,
  y: number,
  z: number,
  text: string,
  color: string,
): void {
  if (state.floatingTexts.length > 42) {
    state.floatingTexts.shift();
  }
  state.floatingTexts.push({
    id: uid("ft"),
    x,
    y,
    z,
    text,
    color,
    age: 0,
    life: 1.25,
  });
}

function addPuff(
  state: GameState,
  x: number,
  y: number,
  z: number,
  kind: FxPuff["kind"],
  size = 4,
  vx = 0,
  vy = 0,
  vz = 10,
  life = 0.65,
): void {
  if (state.puffs.length >= 110) {
    state.puffs.shift();
  }
  state.puffs.push({ x, y, z, vx, vy, vz, age: 0, life, size, kind });
}

function showBanner(state: GameState, text: string, subtext: string, duration = 4.2): void {
  state.bannerText = text;
  state.bannerSubtext = subtext;
  state.bannerTimer = duration;
}

function buildInitialNodes(): ResourceNode[] {
  const nodes: ResourceNode[] = [];
  const layout: Array<{ type: ResourceType; angleDeg: number; r: number }> = [
    // Inner-mid Straw haystacks (South / SW / SE)
    { type: "straw", angleDeg: 55, r: 92 },
    { type: "straw", angleDeg: 78, r: 122 },
    { type: "straw", angleDeg: 102, r: 104 },
    { type: "straw", angleDeg: 128, r: 132 },
    { type: "straw", angleDeg: 152, r: 98 },
    { type: "straw", angleDeg: 88, r: 162 },
    // Pine trees (West / NW / North)
    { type: "wood", angleDeg: 184, r: 106 },
    { type: "wood", angleDeg: 205, r: 142 },
    { type: "wood", angleDeg: 225, r: 100 },
    { type: "wood", angleDeg: 248, r: 134 },
    { type: "wood", angleDeg: 270, r: 108 },
    { type: "wood", angleDeg: 292, r: 152 },
    { type: "wood", angleDeg: 232, r: 175 },
    // Clay / Brick Quarries (NE / East)
    { type: "brick", angleDeg: 318, r: 105 },
    { type: "brick", angleDeg: 342, r: 138 },
    { type: "brick", angleDeg: 8, r: 102 },
    { type: "brick", angleDeg: 32, r: 142 },
    { type: "brick", angleDeg: 356, r: 172 },
    // Outer Iron Ore Boulders
    { type: "iron", angleDeg: 25, r: 186 },
    { type: "iron", angleDeg: 142, r: 182 },
    { type: "iron", angleDeg: 208, r: 188 },
    { type: "iron", angleDeg: 310, r: 184 },
  ];

  for (let i = 0; i < layout.length; i++) {
    const item = layout[i];
    const rad = (item.angleDeg * Math.PI) / 180;
    const maxAmt = item.type === "iron" ? 18 : item.type === "brick" ? 22 : 24;
    nodes.push({
      id: `node_${i}`,
      type: item.type,
      x: Math.round(Math.cos(rad) * item.r),
      y: Math.round(Math.sin(rad) * item.r),
      yaw: (i * 1.1) % (Math.PI * 2),
      amount: maxAmt,
      maxAmount: maxAmt,
      respawnTimer: 0,
      hitFlash: 0,
    });
  }
  return nodes;
}

export function createInitialGameState(lobbyPlayers: LobbyPlayer[]): GameState {
  const pigs: PigEntity[] = [];
  const usedPigIds = new Set<PigId>();

  // Spawn human players first
  lobbyPlayers.forEach((lp, idx) => {
    let chosen: PigId = lp.pigId;
    if (usedPigIds.has(chosen)) {
      chosen = PIG_ORDER.find((id) => !usedPigIds.has(id)) ?? "bacon";
    }
    usedPigIds.add(chosen);
    const angle = (idx / Math.max(3, lobbyPlayers.length)) * Math.PI * 2 + 0.6;
    pigs.push({
      id: `pig_${chosen}`,
      pigId: chosen,
      name: lp.name || PIG_PROFILES[chosen].name,
      ownerPeerId: lp.peerId,
      isBot: false,
      x: Math.cos(angle) * 44,
      y: Math.sin(angle) * 44,
      z: 0,
      vx: 0,
      vy: 0,
      yaw: 0,
      hp: 100,
      maxHp: 100,
      stunTimer: 0,
      gatherTimer: 0,
      wobblePhase: idx * 1.5,
      task: { kind: "idle" },
      speech: "Let’s build before the Wolf shows up!",
      speechTimer: 3.4,
      inputX: 0,
      inputY: 0,
    });
  });

  // Ensure the iconic 3 Little Pigs are always present (bots fill remaining slots)
  const coreThree: PigId[] = ["strawington", "timber", "vonbrick"];
  for (const pid of coreThree) {
    if (!usedPigIds.has(pid) && pigs.length < 3) {
      usedPigIds.add(pid);
      const idx = pigs.length;
      const angle = (idx / 3) * Math.PI * 2 + 0.6;
      pigs.push({
        id: `pig_${pid}`,
        pigId: pid,
        name: `${PIG_PROFILES[pid].name} (AI)`,
        ownerPeerId: null,
        isBot: true,
        x: Math.cos(angle) * 44,
        y: Math.sin(angle) * 44,
        z: 0,
        vx: 0,
        vy: 0,
        yaw: 0,
        hp: 100,
        maxHp: 100,
        stunTimer: 0,
        gatherTimer: 0,
        wobblePhase: idx * 2.1,
        task: { kind: "idle" },
        speech: PIG_PROFILES[pid].motto,
        speechTimer: 3.8,
        inputX: 0,
        inputY: 0,
      });
    }
  }

  const wave1 = getWaveConfig(1);
  return {
    tick: 0,
    elapsed: 0,
    wave: 1,
    maxWaves: 5,
    endlessMode: false,
    phase: "prep",
    phaseTimer: wave1.prepSeconds,
    timeOfDay: 0,
    house: {
      tier: 1,
      hp: HOUSE_TIERS[0].maxHp,
      maxHp: HOUSE_TIERS[0].maxHp,
      shakeTimer: 0,
      chimneyCooldown: 0,
    },
    resources: {
      straw: 14,
      wood: 10,
      brick: 4,
      iron: 0,
      oink: 8,
    },
    unlockedTech: [],
    teamInventory: ["espresso_slop"],
    speedBoostTimer: 0,
    squadOrder: "auto",
    pigs,
    wolves: [],
    nodes: buildInitialNodes(),
    structures: [],
    items: [
      {
        id: uid("item"),
        type: "golden_truffle",
        x: 74,
        y: -58,
        bobPhase: 0,
        ttl: 90,
      },
    ],
    projectiles: [],
    puffs: [],
    floatingTexts: [],
    bannerText: wave1.title,
    bannerSubtext: "Gather resources, upgrade the house, and place traps before sunset!",
    bannerTimer: 4.8,
    screenShake: 0,
    stats: {
      resourcesGathered: 0,
      structuresBuilt: 0,
      wolfSneezes: 0,
      itemsCollected: 0,
      repairsDone: 0,
      wavesCleared: 0,
    },
    sfxQueue: [],
  };
}

export function setPeerDisconnected(state: GameState, peerId: string): void {
  const pig = state.pigs.find((p) => p.ownerPeerId === peerId);
  if (pig) {
    pig.ownerPeerId = null;
    pig.isBot = true;
    pig.inputX = 0;
    pig.inputY = 0;
    pig.name = `${PIG_PROFILES[pig.pigId].name} (AI)`;
    pig.speech = "Auto-pig engaged!";
    pig.speechTimer = 2.5;
  }
}

export function getHouseMaxHp(state: GameState): number {
  const tierCfg = HOUSE_TIERS[clamp(state.house.tier - 1, 0, HOUSE_TIERS.length - 1)];
  return tierCfg.maxHp + (hasTech(state, "flex_seal_mortar") ? 80 : 0);
}

export function canPlaceStructure(
  state: GameState,
  type: StructureType,
  x: number,
  y: number,
): { ok: boolean; reason?: string } {
  const cfg = STRUCTURES[type];
  if (!canAfford(state.resources, cfg.cost)) {
    return { ok: false, reason: "Not enough resources!" };
  }
  const dHouse = Math.hypot(x, y);
  if (dHouse < HOUSE_RADIUS + cfg.radius + 6) {
    return { ok: false, reason: "Too close to the House!" };
  }
  if (dHouse > WORLD_RADIUS - 24) {
    return { ok: false, reason: "Outside the meadow!" };
  }
  for (const s of state.structures) {
    if (dist(x, y, s.x, s.y) < cfg.radius + STRUCTURES[s.type].radius + 4) {
      return { ok: false, reason: "Overlaps another structure!" };
    }
  }
  for (const n of state.nodes) {
    if (n.amount > 0 && dist(x, y, n.x, n.y) < cfg.radius + 14) {
      return { ok: false, reason: "Too close to a resource node!" };
    }
  }
  return { ok: true };
}

export function applyClientCommand(
  state: GameState,
  peerId: string,
  cmd: ClientCommand,
  lobbyPlayers?: LobbyPlayer[],
): void {
  const pig = state.pigs.find((p) => p.ownerPeerId === peerId);

  switch (cmd.type) {
    case "move_input": {
      if (!pig) return;
      pig.inputX = clamp(cmd.dx, -1, 1);
      pig.inputY = clamp(cmd.dy, -1, 1);
      if (Math.abs(pig.inputX) > 0.1 || Math.abs(pig.inputY) > 0.1) {
        pig.task = { kind: "idle" };
      }
      return;
    }
    case "click_ground": {
      if (!pig) return;
      const r = Math.hypot(cmd.x, cmd.y);
      const scale = r > WORLD_RADIUS - 14 ? (WORLD_RADIUS - 14) / r : 1;
      pig.task = { kind: "move", x: cmd.x * scale, y: cmd.y * scale };
      return;
    }
    case "click_node": {
      if (!pig) return;
      const node = state.nodes.find((n) => n.id === cmd.nodeId && n.amount > 0);
      if (node) {
        pig.task = { kind: "gather", nodeId: node.id };
      }
      return;
    }
    case "click_house": {
      if (!pig) return;
      pig.task = { kind: "repair" };
      pig.speech = "Patching the walls!";
      pig.speechTimer = 1.8;
      return;
    }
    case "click_item": {
      if (!pig) return;
      const item = state.items.find((it) => it.id === cmd.itemId);
      if (item) {
        pig.task = { kind: "pickup", itemId: item.id };
      }
      return;
    }
    case "build_structure": {
      if (state.phase === "victory" || state.phase === "defeat") return;
      const check = canPlaceStructure(state, cmd.structureType, cmd.x, cmd.y);
      if (!check.ok) {
        if (pig) {
          pig.speech = check.reason ?? "Can’t build there!";
          pig.speechTimer = 1.8;
        }
        return;
      }
      const cfg = STRUCTURES[cmd.structureType];
      spendResources(state.resources, cfg.cost);
      const hpMult = hasTech(state, "industrial_mud") ? 2 : 1;
      const maxHp = Math.round(cfg.maxHp * hpMult);
      state.structures.push({
        id: uid("st"),
        type: cmd.structureType,
        x: cmd.x,
        y: cmd.y,
        yaw: Math.atan2(cmd.x, -cmd.y),
        hp: maxHp,
        maxHp,
        cooldown: 0.2,
        builtBy: pig?.name ?? "Pig",
      });
      state.stats.structuresBuilt += 1;
      state.resources.oink += 2;
      pushSfx(state, "build");
      addFloatText(state, cmd.x, cmd.y, 16, `Built ${cfg.name}!`, "#fde047");
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        addPuff(state, cmd.x + Math.cos(a) * 6, cmd.y + Math.sin(a) * 6, 4, 2, 4, Math.cos(a) * 14, Math.sin(a) * 14, 14, 0.55);
      }
      return;
    }
    case "upgrade_house": {
      if (state.phase === "victory" || state.phase === "defeat") return;
      const curCfg = HOUSE_TIERS[state.house.tier - 1];
      if (!curCfg?.upgradeCost || state.house.tier >= HOUSE_TIERS.length) return;
      if (!canAfford(state.resources, curCfg.upgradeCost)) return;
      spendResources(state.resources, curCfg.upgradeCost);
      state.house.tier += 1;
      const newMax = getHouseMaxHp(state);
      const hpGain = newMax - state.house.maxHp + 60;
      state.house.maxHp = newMax;
      state.house.hp = Math.min(newMax, state.house.hp + hpGain);
      state.resources.oink += 8;
      const nextCfg = HOUSE_TIERS[state.house.tier - 1];
      showBanner(state, `HOUSE UPGRADED: ${nextCfg.name}!`, nextCfg.tagline, 4.0);
      addFloatText(state, 0, 0, 32, `TIER ${state.house.tier}!`, "#facc15");
      pushSfx(state, "upgrade");
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        addPuff(state, Math.cos(a) * 18, Math.sin(a) * 18, 12, 5, 5.5, Math.cos(a) * 22, Math.sin(a) * 22, 24, 0.9);
      }
      return;
    }
    case "unlock_tech": {
      if (state.unlockedTech.includes(cmd.techId)) return;
      const tech = TECH_TREE.find((t) => t.id === cmd.techId);
      if (!tech) return;
      if (tech.requires && !state.unlockedTech.includes(tech.requires)) return;
      if (!canAfford(state.resources, tech.cost)) return;
      spendResources(state.resources, tech.cost);
      state.unlockedTech.push(tech.id);
      if (tech.id === "flex_seal_mortar") {
        const newMax = getHouseMaxHp(state);
        state.house.maxHp = newMax;
        state.house.hp = Math.min(newMax, state.house.hp + 80);
      }
      if (tech.id === "industrial_mud") {
        for (const s of state.structures) {
          s.maxHp = Math.round(STRUCTURES[s.type].maxHp * 2);
          s.hp = Math.min(s.maxHp, s.hp + STRUCTURES[s.type].maxHp);
        }
      }
      showBanner(state, `TECH UNLOCKED: ${tech.name}!`, tech.flavor, 3.6);
      pushSfx(state, "tech");
      return;
    }
    case "use_item": {
      if (cmd.slotIndex < 0 || cmd.slotIndex >= state.teamInventory.length) return;
      const itemType = state.teamInventory[cmd.slotIndex];
      state.teamInventory.splice(cmd.slotIndex, 1);
      triggerActiveItem(state, itemType, pig);
      return;
    }
    case "squad_order": {
      state.squadOrder = cmd.order;
      const bucket =
        cmd.order === "repair"
          ? "repair"
          : cmd.order === "distract"
            ? "distract"
            : "gather";
      for (const p of state.pigs) {
        if (p.isBot) {
          p.task = { kind: "idle" };
          p.speech = pickRandom(PIG_ORDER_QUIPS[bucket]);
          p.speechTimer = 2.2;
        }
      }
      pushSfx(state, "oink");
      return;
    }
    case "emote": {
      if (!pig) return;
      pig.speech = cmd.text.slice(0, 32);
      pig.speechTimer = 3.0;
      pushSfx(state, "oink");
      return;
    }
    case "skip_prep": {
      if (state.phase === "prep" && state.phaseTimer > 5.5) {
        state.phaseTimer = 5.2;
        showBanner(state, "PIGS CALLED THE WOLF EARLY!", "Bold strategy, little pigs...", 2.8);
      }
      return;
    }
    case "start_endless": {
      if (state.phase === "victory") {
        state.endlessMode = true;
        state.wave += 1;
        const nextCfg = getWaveConfig(state.wave);
        state.phase = "prep";
        state.phaseTimer = nextCfg.prepSeconds;
        showBanner(state, nextCfg.title, "Endless survival unlocked! How long can the pigs last?", 4.2);
      }
      return;
    }
    case "restart_game": {
      const players: LobbyPlayer[] =
        lobbyPlayers && lobbyPlayers.length > 0
          ? lobbyPlayers
          : state.pigs
              .filter((p) => !p.isBot && p.ownerPeerId)
              .map((p, idx) => ({
                peerId: p.ownerPeerId!,
                name: p.name,
                pigId: p.pigId,
                ready: true,
                isHost: idx === 0,
              }));
      const fresh = createInitialGameState(players);
      Object.assign(state, fresh);
      return;
    }
    default: {
      const _exhaustive: never = cmd;
      return _exhaustive;
    }
  }
}

function triggerActiveItem(state: GameState, itemType: ItemType, user?: PigEntity): void {
  const ux = user?.x ?? 0;
  const uy = user?.y ?? 0;

  switch (itemType) {
    case "espresso_slop": {
      state.speedBoostTimer = 12;
      pushSfx(state, "pickup");
      showBanner(state, "ESPRESSO SLOP CONSUMED!", "Pigs are vibrating at 300 BPM! (+55% Speed & Gather)", 3.2);
      for (const p of state.pigs) {
        p.speech = "ZOOMIES!! ☕";
        p.speechTimer = 2.4;
      }
      break;
    }
    case "chili_pepper": {
      pushSfx(state, "sneeze");
      if (state.wolves.length === 0) {
        addFloatText(state, ux, uy, 18, "No wolf yet! Spicy snack!", "#f97316");
        state.speedBoostTimer = Math.max(state.speedBoostTimer, 4);
      } else {
        for (const w of state.wolves) {
          w.hp = Math.max(0, w.hp - 55);
          makeWolfSneeze(state, w, 4.0);
        }
        showBanner(state, "MEGA CHILI PEPPER!", "The Wolf’s sinuses have left the chat!", 3.0);
      }
      break;
    }
    case "duct_tape": {
      const heal = 65;
      state.house.hp = Math.min(state.house.maxHp, state.house.hp + heal);
      pushSfx(state, "repair");
      addFloatText(state, 0, 0, 28, `+${heal} HP (Duct Tape!)`, "#4ade80");
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        addPuff(state, Math.cos(a) * 16, Math.sin(a) * 16, 10, 4, 4.5, Math.cos(a) * 12, Math.sin(a) * 12, 16, 0.7);
      }
      break;
    }
    case "whoopee_cushion": {
      pushSfx(state, "fart");
      state.screenShake = Math.max(state.screenShake, 4.5);
      addFloatText(state, ux, uy, 22, "PFFFRRRRRRT!! 💨", "#f472b6");
      for (const w of state.wolves) {
        const ang = Math.atan2(w.y, w.x);
        w.x = clamp(w.x + Math.cos(ang) * 58, -WORLD_RADIUS + 18, WORLD_RADIUS - 18);
        w.y = clamp(w.y + Math.sin(ang) * 58, -WORLD_RADIUS + 18, WORLD_RADIUS - 18);
        w.stunTimer = Math.max(w.stunTimer, 2.5);
        w.state = "sneezing";
        w.stateTimer = 2.5;
        w.speech = "WHAT WAS THAT NOISE?! MY PRIDE!";
        w.speechTimer = 2.8;
      }
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        addPuff(state, ux, uy, 6, 4, 5, Math.cos(a) * 34, Math.sin(a) * 34, 10, 0.75);
      }
      break;
    }
    case "golden_truffle": {
      state.resources.oink += 28;
      state.resources.straw += 6;
      state.resources.wood += 6;
      state.resources.brick += 4;
      pushSfx(state, "pickup");
      addFloatText(state, ux, uy, 20, "+28 Oink Science!", "#facc15");
      break;
    }
    default: {
      const _exhaustive: never = itemType;
      return _exhaustive;
    }
  }
}

function makeWolfSneeze(state: GameState, wolf: WolfEntity, duration = 2.7): void {
  wolf.state = "sneezing";
  wolf.stateTimer = Math.max(wolf.stateTimer, duration);
  wolf.stunTimer = Math.max(wolf.stunTimer, duration);
  wolf.speech = pickRandom(WOLF_SNEEZE_QUIPS);
  wolf.speechTimer = 2.6;
  state.stats.wolfSneezes += 1;
  // Knock wolf slightly away from house
  const ang = Math.atan2(wolf.y, wolf.x);
  wolf.x = clamp(wolf.x + Math.cos(ang) * 20, -WORLD_RADIUS + 16, WORLD_RADIUS - 16);
  wolf.y = clamp(wolf.y + Math.sin(ang) * 20, -WORLD_RADIUS + 16, WORLD_RADIUS - 16);
  pushSfx(state, "sneeze");
  for (let i = 0; i < 7; i++) {
    const a = Math.random() * Math.PI * 2;
    addPuff(state, wolf.x, wolf.y, 12, 3, 4.5, Math.cos(a) * 24, Math.sin(a) * 24, 14, 0.65);
  }
}

function spawnWaveWolves(state: GameState): void {
  const cfg = getWaveConfig(state.wave);
  const entryAngle = Math.random() * Math.PI * 2;
  const boss: WolfEntity = {
    id: uid("wolf"),
    isBoss: true,
    isPup: false,
    x: Math.cos(entryAngle) * (WORLD_RADIUS - 6),
    y: Math.sin(entryAngle) * (WORLD_RADIUS - 6),
    z: 0,
    yaw: Math.atan2(-Math.cos(entryAngle), Math.sin(entryAngle)),
    hp: cfg.wolfHp,
    maxHp: cfg.wolfHp,
    state: "approaching",
    stateTimer: 0,
    targetX: 0,
    targetY: 0,
    targetId: "house",
    slowTimer: 0,
    stunTimer: 0,
    huffAngle: entryAngle + Math.PI,
    scale: state.wave >= 5 ? 1.15 : 1,
    speech: cfg.wolfIntroQuip,
    speechTimer: 4.5,
  };
  state.wolves.push(boss);

  for (let i = 0; i < cfg.pupCount; i++) {
    const pa = entryAngle + (i - (cfg.pupCount - 1) / 2) * 0.45;
    const pupHp = Math.round(cfg.wolfHp * 0.28);
    state.wolves.push({
      id: uid("pup"),
      isBoss: false,
      isPup: true,
      x: Math.cos(pa) * (WORLD_RADIUS - 8),
      y: Math.sin(pa) * (WORLD_RADIUS - 8),
      z: 0,
      yaw: 0,
      hp: pupHp,
      maxHp: pupHp,
      state: "approaching",
      stateTimer: 0,
      targetX: 0,
      targetY: 0,
      targetId: "house",
      slowTimer: 0,
      stunTimer: 0,
      huffAngle: pa + Math.PI,
      scale: 1,
      speech: i === 0 ? "Yip! Snacks!" : null,
      speechTimer: 2.5,
    });
  }

  pushSfx(state, "howl");
  showBanner(state, `${cfg.title} — WOLF ATTACK!`, cfg.wolfIntroQuip, 4.6);
}

function spawnRandomWorldItem(state: GameState): void {
  if (state.items.length >= 4) return;
  const pool: ItemType[] = [
    "espresso_slop",
    "chili_pepper",
    "duct_tape",
    "golden_truffle",
    "golden_truffle",
    "whoopee_cushion",
  ];
  const type = pickRandom(pool);
  const angle = Math.random() * Math.PI * 2;
  const radius = 64 + Math.random() * 118;
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius;
  state.items.push({
    id: uid("item"),
    type,
    x,
    y,
    bobPhase: Math.random() * Math.PI * 2,
    ttl: 70,
  });
  addFloatText(
    state,
    x,
    y,
    16,
    type === "golden_truffle" ? "✨ Golden Truffle!" : "📦 Mystery Crate!",
    "#facc15",
  );
}

function pickBotTask(state: GameState, pig: PigEntity): void {
  // 1. If an item is very close, grab it!
  for (const it of state.items) {
    if (dist(pig.x, pig.y, it.x, it.y) < 75) {
      pig.task = { kind: "pickup", itemId: it.id };
      return;
    }
  }

  // 2. Respect explicit RTS Squad Orders!
  if (state.squadOrder === "repair") {
    pig.task = { kind: "repair" };
    return;
  }
  if (state.squadOrder === "distract" && state.wolves.length > 0) {
    pig.task = { kind: "distract" };
    return;
  }

  let wantedRes: ResourceType | null = null;
  if (state.squadOrder === "gather_straw") wantedRes = "straw";
  else if (state.squadOrder === "gather_wood") wantedRes = "wood";
  else if (state.squadOrder === "gather_brick") wantedRes = "brick";
  else if (state.squadOrder === "gather_iron") wantedRes = "iron";

  // 3. Auto-balance logic
  if (!wantedRes) {
    // If house is hurting during assault, Timmy (or any bot if < 55%) rushes to repair!
    const hpRatio = state.house.hp / state.house.maxHp;
    if ((pig.pigId === "timber" && hpRatio < 0.85) || hpRatio < 0.55) {
      pig.task = { kind: "repair" };
      return;
    }
    // Check what the next house upgrade needs most
    const nextCost = HOUSE_TIERS[state.house.tier - 1]?.upgradeCost;
    if (nextCost) {
      const allDeficits: Array<{ res: ResourceType; need: number }> = [
        { res: "straw", need: (nextCost.straw ?? 0) - state.resources.straw },
        { res: "wood", need: (nextCost.wood ?? 0) - state.resources.wood },
        { res: "brick", need: (nextCost.brick ?? 0) - state.resources.brick },
        { res: "iron", need: (nextCost.iron ?? 0) - state.resources.iron },
      ];
      const deficits = allDeficits.filter((d) => d.need > 0);
      if (deficits.length > 0) {
        deficits.sort((a, b) => b.need - a.need);
        wantedRes = deficits[0].res;
      }
    }
    // Fallback by pig specialty
    if (!wantedRes) {
      if (pig.pigId === "strawington") wantedRes = state.resources.straw < state.resources.wood ? "straw" : "wood";
      else if (pig.pigId === "vonbrick") wantedRes = state.resources.brick < state.resources.iron + 8 ? "brick" : "iron";
      else wantedRes = "wood";
    }
  }

  // Pick nearest available node of wantedRes (or any available node)
  const candidates = state.nodes.filter((n) => n.amount > 0 && n.type === wantedRes);
  const pool = candidates.length > 0 ? candidates : state.nodes.filter((n) => n.amount > 0);
  if (pool.length > 0) {
    pool.sort((a, b) => dist(pig.x, pig.y, a.x, a.y) - dist(pig.x, pig.y, b.x, b.y));
    pig.task = { kind: "gather", nodeId: pool[0].id };
  }
}

export function stepGame(state: GameState, dt: number): void {
  state.sfxQueue.length = 0;
  if (state.phase === "victory" || state.phase === "defeat") {
    // Keep puffs & floating text gently animating
    stepVisualEffects(state, dt);
    return;
  }

  state.tick += 1;
  state.elapsed += dt;
  if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 11);
  if (state.speedBoostTimer > 0) state.speedBoostTimer = Math.max(0, state.speedBoostTimer - dt);
  if (state.house.shakeTimer > 0) state.house.shakeTimer = Math.max(0, state.house.shakeTimer - dt);

  // Passive Unionized Piglets income every 4s
  if (hasTech(state, "union_piglets") && state.tick % 240 === 0) {
    state.resources.straw += 2;
    state.resources.wood += 2;
    state.resources.brick += 2;
    state.resources.iron += 1;
    addFloatText(state, 0, -10, 26, "+2 Straw/Wood/Brick +1 Iron (Union!)", "#a3e635");
  }

  // Periodic Mystery Crates / Golden Truffles spawning
  const itemIntervalTicks = hasTech(state, "truffle_snouts") ? 600 : 1140;
  if (state.tick > 180 && state.tick % itemIntervalTicks === 0) {
    spawnRandomWorldItem(state);
  }

  // Chimney smoke on Tier 3+ houses!
  if (state.house.tier >= 3 && state.tick % 20 === 0) {
    addPuff(state, 6, 4, 28, 2, 3.2, 4, -2, 13, 1.15);
  }

  // Phase & Wave progression + Time of Day lighting
  stepWavePhase(state, dt);

  // Resource node respawn & flash decay
  for (const node of state.nodes) {
    if (node.hitFlash > 0) node.hitFlash = Math.max(0, node.hitFlash - dt * 4);
    if (node.amount <= 0) {
      node.respawnTimer -= dt;
      if (node.respawnTimer <= 0) {
        node.amount = node.maxAmount;
        addPuff(state, node.x, node.y, 6, 4, 5, 0, 0, 12, 0.6);
      }
    }
  }

  // Update Pigs (humans + AI bots)
  stepPigs(state, dt);

  // Update World Items (bobbing + pickup)
  stepItems(state, dt);

  // Update Structures & House Chimney Cannon
  stepStructures(state, dt);

  // Update Wolves
  stepWolves(state, dt);

  // Update Projectiles
  stepProjectiles(state, dt);

  // Update Puffs & Floating Text
  stepVisualEffects(state, dt);

  // Check defeat
  if (state.house.hp <= 0) {
    state.house.hp = 0;
    state.phase = "defeat";
    pushSfx(state, "defeat");
    showBanner(
      state,
      "THE HOUSE WAS BLOWN DOWN!",
      "“Not by the hair of your chinny-chin-chins!” — Wolf (OSHA Inspector)",
      99,
    );
  }
}

function stepWavePhase(state: GameState, dt: number): void {
  const cfg = getWaveConfig(state.wave);
  state.phaseTimer -= dt;

  if (state.phase === "prep") {
    const progress = 1 - clamp(state.phaseTimer / cfg.prepSeconds, 0, 1);
    state.timeOfDay = progress * 0.48; // Morning -> warm golden afternoon
    if (state.phaseTimer <= 5.0) {
      state.phase = "warning";
      pushSfx(state, "howl");
      showBanner(state, "SUNSET WARNING — WOLF INBOUND!", "5 seconds! Finish repairs & brace traps!", 4.8);
    }
  } else if (state.phase === "warning") {
    const u = 1 - clamp(state.phaseTimer / 5.0, 0, 1);
    state.timeOfDay = 0.48 + u * 0.44; // Sunset -> twilight!
    if (state.phaseTimer <= 0) {
      state.phase = "assault";
      state.phaseTimer = cfg.assaultSeconds;
      spawnWaveWolves(state);
    }
  } else if (state.phase === "assault") {
    state.timeOfDay = 0.92;
    const allWolvesDead = state.wolves.length === 0;
    if (allWolvesDead || state.phaseTimer <= 0) {
      // Wave cleared!
      const earlyClear = allWolvesDead;
      state.wolves = [];
      state.stats.wavesCleared += 1;
      const bonusOink = earlyClear ? 22 : 14;
      state.resources.oink += bonusOink;
      addFloatText(state, 0, 0, 30, `WAVE ${state.wave} CLEARED! +${bonusOink} Oink`, "#facc15");

      if (!state.endlessMode && state.wave >= state.maxWaves) {
        state.phase = "victory";
        state.timeOfDay = 0.1;
        pushSfx(state, "victory");
        showBanner(state, "VICTORY! THE WOLF WENT VEGAN!", cfg.wolfDefeatQuip, 99);
      } else {
        state.wave += 1;
        const nextCfg = getWaveConfig(state.wave);
        state.phase = "prep";
        state.phaseTimer = nextCfg.prepSeconds;
        state.timeOfDay = 0;
        pushSfx(state, "upgrade");
        showBanner(
          state,
          `WAVE ${state.wave - 1} SURVIVED!`,
          `${cfg.wolfDefeatQuip}  —  Prep for ${nextCfg.title}`,
          5.0,
        );
      }
    }
  }
}

function stepPigs(state: GameState, dt: number): void {
  const turboMult = hasTech(state, "turbo_wheelbarrows") ? 1.18 : 1.0;
  const espressoMult = state.speedBoostTimer > 0 ? 1.55 : 1.0;
  const baseSpeed = 68 * turboMult * espressoMult;

  for (const pig of state.pigs) {
    if (pig.speechTimer > 0) {
      pig.speechTimer = Math.max(0, pig.speechTimer - dt);
      if (pig.speechTimer === 0) pig.speech = null;
    }

    if (pig.stunTimer > 0) {
      pig.stunTimer = Math.max(0, pig.stunTimer - dt);
      pig.x += pig.vx * dt;
      pig.y += pig.vy * dt;
      pig.vx *= Math.exp(-5 * dt);
      pig.vy *= Math.exp(-5 * dt);
      pig.yaw += 11 * dt; // comical tumble spin!
      pig.z = Math.max(0, Math.sin((pig.stunTimer / 0.7) * Math.PI) * 8);
      clampToWorld(pig);
      continue;
    }

    const profile = PIG_PROFILES[pig.pigId];
    const moveSpeed = baseSpeed * profile.speedMult;

    if (pig.isBot && pig.task.kind === "idle") {
      pickBotTask(state, pig);
    }

    let dirX = 0;
    let dirY = 0;

    if (!pig.isBot && (Math.abs(pig.inputX) > 0.05 || Math.abs(pig.inputY) > 0.05)) {
      dirX = pig.inputX;
      dirY = pig.inputY;
    } else {
      // Execute RTS task
      const task = pig.task;
      switch (task.kind) {
        case "idle":
          break;
        case "move": {
          const dx = task.x - pig.x;
          const dy = task.y - pig.y;
          const d = Math.hypot(dx, dy);
          if (d < 5) {
            pig.task = { kind: "idle" };
          } else {
            dirX = dx / d;
            dirY = dy / d;
          }
          break;
        }
        case "gather": {
          const targetNodeId = task.nodeId;
          const node = state.nodes.find((n) => n.id === targetNodeId);
          if (!node || node.amount <= 0) {
            pig.task = { kind: "idle" };
          } else {
            const dx = node.x - pig.x;
            const dy = node.y - pig.y;
            const d = Math.hypot(dx, dy);
            if (d > 20) {
              dirX = dx / d;
              dirY = dy / d;
            } else {
              pig.yaw = Math.atan2(dx, -dy);
              performGather(state, pig, node, dt);
            }
          }
          break;
        }
        case "repair": {
          const d = Math.hypot(pig.x, pig.y);
          if (d > HOUSE_RADIUS + 14) {
            dirX = -pig.x / d;
            dirY = -pig.y / d;
          } else {
            pig.yaw = Math.atan2(-pig.x, pig.y);
            if (state.house.hp < state.house.maxHp) {
              performRepair(state, pig, dt);
            } else if (pig.isBot && state.squadOrder !== "repair") {
              pig.task = { kind: "idle" };
            }
          }
          break;
        }
        case "pickup": {
          const targetItemId = task.itemId;
          const it = state.items.find((item) => item.id === targetItemId);
          if (!it) {
            pig.task = { kind: "idle" };
          } else {
            const dx = it.x - pig.x;
            const dy = it.y - pig.y;
            const d = Math.hypot(dx, dy);
            if (d > 6) {
              dirX = dx / d;
              dirY = dy / d;
            }
          }
          break;
        }
        case "distract": {
          const wolf = state.wolves[0];
          if (!wolf) {
            pig.task = { kind: "idle" };
          } else {
            // Orbit around wolf at safe taunting radius!
            const desiredAngle = Math.atan2(pig.y - wolf.y, pig.x - wolf.x) + dt * 1.4;
            const tx = wolf.x + Math.cos(desiredAngle) * 44;
            const ty = wolf.y + Math.sin(desiredAngle) * 44;
            const dx = tx - pig.x;
            const dy = ty - pig.y;
            const d = Math.hypot(dx, dy) || 1;
            dirX = dx / d;
            dirY = dy / d;
          }
          break;
        }
        default: {
          const _exhaustive: never = task;
          return _exhaustive;
        }
      }
    }

    const mag = Math.hypot(dirX, dirY);
    if (mag > 0.01) {
      const nx = dirX / mag;
      const ny = dirY / mag;
      pig.vx = nx * moveSpeed;
      pig.vy = ny * moveSpeed;
      pig.x += pig.vx * dt;
      pig.y += pig.vy * dt;
      pig.yaw = Math.atan2(nx, -ny);
      pig.wobblePhase += dt * 14;
      pig.z = Math.abs(Math.sin(pig.wobblePhase)) * 2.2;
      if (state.tick % 9 === 0) {
        addPuff(state, pig.x, pig.y, 1, 2, 2.2, -nx * 6, -ny * 6, 5, 0.35);
      }
    } else {
      pig.vx = 0;
      pig.vy = 0;
      pig.z *= Math.exp(-12 * dt);

      // Even when moved manually via WASD, auto-gather if standing right next to a resource node,
      // or auto-repair if standing right next to a damaged house!
      if (!pig.isBot && pig.task.kind === "idle") {
        let acted = false;
        if (state.house.hp < state.house.maxHp && Math.hypot(pig.x, pig.y) < HOUSE_RADIUS + 16) {
          performRepair(state, pig, dt);
          acted = true;
        }
        if (!acted) {
          const nearNode = state.nodes.find(
            (n) => n.amount > 0 && dist(pig.x, pig.y, n.x, n.y) < 22,
          );
          if (nearNode) {
            performGather(state, pig, nearNode, dt);
          }
        }
      }
    }

    // Keep outside house collision radius
    const dHouse = Math.hypot(pig.x, pig.y);
    const minHouseDist = HOUSE_RADIUS + 7;
    if (dHouse < minHouseDist && dHouse > 0.001) {
      pig.x = (pig.x / dHouse) * minHouseDist;
      pig.y = (pig.y / dHouse) * minHouseDist;
    }
    clampToWorld(pig);
  }
}

function clampToWorld(ent: { x: number; y: number }): void {
  const r = Math.hypot(ent.x, ent.y);
  const maxR = WORLD_RADIUS - 12;
  if (r > maxR && r > 0.001) {
    ent.x = (ent.x / r) * maxR;
    ent.y = (ent.y / r) * maxR;
  }
}

function performGather(state: GameState, pig: PigEntity, node: ResourceNode, dt: number): void {
  const speedBonus = state.speedBoostTimer > 0 ? 1.45 : 1.0;
  pig.gatherTimer += dt * speedBonus;
  pig.z = Math.abs(Math.sin(pig.gatherTimer * 14)) * 2.0;

  if (pig.gatherTimer >= 0.62) {
    pig.gatherTimer = 0;
    const profile = PIG_PROFILES[pig.pigId];
    let mult = 1.0;
    if (pig.pigId === "strawington" && (node.type === "straw" || node.type === "wood")) {
      mult *= profile.gatherMult;
    } else if (pig.pigId === "vonbrick" && (node.type === "brick" || node.type === "iron")) {
      mult *= profile.gatherMult;
    } else {
      mult *= profile.gatherMult;
    }
    if (hasTech(state, "turbo_wheelbarrows")) mult *= 1.35;

    const yieldAmt = Math.min(node.amount, Math.max(1, Math.round(2 * mult)));
    node.amount -= yieldAmt;
    node.hitFlash = 1.0;
    if (node.amount <= 0) {
      node.respawnTimer = 20;
    }

    state.resources[node.type] += yieldAmt;
    const oinkGain = pig.pigId === "bacon" ? 2 : 1;
    state.resources.oink += oinkGain;
    state.stats.resourcesGathered += yieldAmt;

    const colMap: Record<ResourceType, string> = {
      straw: "#fde047",
      wood: "#86efac",
      brick: "#fca5a5",
      iron: "#cbd5e1",
    };
    addFloatText(
      state,
      node.x,
      node.y,
      16,
      `+${yieldAmt} ${node.type.toUpperCase()}`,
      colMap[node.type],
    );
    addPuff(state, node.x, node.y, 8, 2, 3.5, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, 14, 0.45);
    pushSfx(state, "gather");
  }
}

function performRepair(state: GameState, pig: PigEntity, dt: number): void {
  pig.gatherTimer += dt;
  pig.z = Math.abs(Math.sin(pig.gatherTimer * 16)) * 2.4;
  if (pig.gatherTimer >= 0.55) {
    pig.gatherTimer = 0;
    const profile = PIG_PROFILES[pig.pigId];
    const techMult = hasTech(state, "flex_seal_mortar") ? 1.6 : 1.0;
    const amount = Math.round(12 * profile.repairMult * techMult);
    state.house.hp = Math.min(state.house.maxHp, state.house.hp + amount);
    state.stats.repairsDone += amount;
    addFloatText(state, pig.x * 0.5, pig.y * 0.5, 22, `+${amount} HP`, "#4ade80");
    addPuff(state, pig.x * 0.7, pig.y * 0.7, 10, 4, 3.2, 0, 0, 14, 0.45);
    pushSfx(state, "repair");
  }
}

function stepItems(state: GameState, dt: number): void {
  for (let i = state.items.length - 1; i >= 0; i--) {
    const it = state.items[i];
    it.bobPhase += dt * 3.5;
    it.ttl -= dt;
    if (it.ttl <= 0) {
      state.items.splice(i, 1);
      continue;
    }
    const picker = state.pigs.find((p) => dist(p.x, p.y, it.x, it.y) < 16);
    if (picker) {
      state.items.splice(i, 1);
      state.stats.itemsCollected += 1;
      const cfg = ITEMS[it.type];
      if (cfg.autoConsume) {
        triggerActiveItem(state, it.type, picker);
      } else if (state.teamInventory.length < 4) {
        state.teamInventory.push(it.type);
        pushSfx(state, "pickup");
        addFloatText(state, it.x, it.y, 18, `Got ${cfg.name}!`, "#fde047");
        picker.speech = `Snagged ${cfg.name}!`;
        picker.speechTimer = 2.2;
      } else {
        // Inventory full: auto-activate immediately!
        triggerActiveItem(state, it.type, picker);
      }
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        addPuff(state, it.x, it.y, 6, 5, 3.5, Math.cos(a) * 18, Math.sin(a) * 18, 16, 0.6);
      }
    }
  }
}

function stepStructures(state: GameState, dt: number): void {
  const spicyMult = hasTech(state, "extra_spicy") ? 1.6 : 1.0;

  // House Roof Chimney Cannon (Tech Tier 3!)
  if (hasTech(state, "chimney_cannon")) {
    state.house.chimneyCooldown = Math.max(0, state.house.chimneyCooldown - dt);
    if (state.house.chimneyCooldown <= 0 && state.wolves.length > 0) {
      const target = findNearestWolf(state, 0, 0, 118);
      if (target) {
        state.house.chimneyCooldown = 1.65;
        spawnProjectile(state, "soup", 4, 2, 26, target.x, target.y, Math.round(28 * spicyMult), 0.4);
        pushSfx(state, "turret");
      }
    }
  }

  for (let i = state.structures.length - 1; i >= 0; i--) {
    const s = state.structures[i];
    if (s.hp <= 0) {
      state.structures.splice(i, 1);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        addPuff(state, s.x, s.y, 8, 2, 4.5, Math.cos(a) * 20, Math.sin(a) * 20, 16, 0.6);
      }
      continue;
    }

    const cfg = STRUCTURES[s.type];
    s.cooldown = Math.max(0, s.cooldown - dt);

    if (s.type === "mud_trap") {
      for (const w of state.wolves) {
        if (dist(s.x, s.y, w.x, w.y) < cfg.range) {
          if (w.slowTimer <= 0.1) {
            w.speech = pickRandom(WOLF_MUD_QUIPS);
            w.speechTimer = 2.0;
          }
          w.slowTimer = 1.4;
          s.hp -= 5 * dt;
        }
      }
    } else if (s.type === "acorn_catapult" && s.cooldown <= 0) {
      const target = findNearestWolf(state, s.x, s.y, cfg.range);
      if (target) {
        s.cooldown = cfg.cooldown;
        s.yaw = Math.atan2(target.x - s.x, -(target.y - s.y));
        spawnProjectile(state, "acorn", s.x, s.y, 12, target.x, target.y, Math.round(22 * spicyMult), 0);
        pushSfx(state, "turret");
      }
    } else if (s.type === "pepper_cannon" && s.cooldown <= 0) {
      const target = findNearestWolf(state, s.x, s.y, cfg.range);
      if (target) {
        s.cooldown = cfg.cooldown;
        s.yaw = Math.atan2(target.x - s.x, -(target.y - s.y));
        const stunDur = hasTech(state, "extra_spicy") ? 2.6 : 1.7;
        spawnProjectile(state, "pepper", s.x, s.y, 11, target.x, target.y, Math.round(18 * spicyMult), stunDur);
        pushSfx(state, "turret");
      }
    } else if (s.type === "soup_cauldron" && s.cooldown <= 0) {
      s.cooldown = cfg.cooldown;
      // Bubble steam
      addPuff(state, s.x, s.y, 12, 4, 3.4, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, 12, 0.7);
      // Heal nearby pigs + scald close wolves!
      for (const p of state.pigs) {
        if (p.hp < p.maxHp && dist(s.x, s.y, p.x, p.y) < cfg.range) {
          p.hp = Math.min(p.maxHp, p.hp + 15);
        }
      }
      for (const w of state.wolves) {
        if (dist(s.x, s.y, w.x, w.y) < cfg.range) {
          const dmg = Math.round(16 * spicyMult);
          w.hp -= dmg;
          addFloatText(state, w.x, w.y, 20, `-${dmg} Scalded!`, "#4ade80");
        }
      }
    }
  }
}

function findNearestWolf(state: GameState, x: number, y: number, maxRange: number): WolfEntity | null {
  let best: WolfEntity | null = null;
  let bestD = maxRange;
  for (const w of state.wolves) {
    const d = dist(x, y, w.x, w.y);
    if (d < bestD) {
      bestD = d;
      best = w;
    }
  }
  return best;
}

function spawnProjectile(
  state: GameState,
  kind: "acorn" | "pepper" | "soup" | "chili",
  x: number,
  y: number,
  z: number,
  tx: number,
  ty: number,
  damage: number,
  stunDuration: number,
): void {
  const dx = tx - x;
  const dy = ty - y;
  const d = Math.hypot(dx, dy) || 1;
  const speed = kind === "acorn" ? 160 : 140;
  const flight = Math.max(0.18, d / speed);
  state.projectiles.push({
    id: uid("pr"),
    kind,
    x,
    y,
    z,
    tx,
    ty,
    vx: dx / flight,
    vy: dy / flight,
    vz: (22 - z) / flight + 45 * flight,
    damage,
    stunDuration,
    ttl: flight + 0.08,
  });
}

function stepProjectiles(state: GameState, dt: number): void {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const pr = state.projectiles[i];
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.z += pr.vz * dt;
    pr.vz -= 110 * dt;
    pr.ttl -= dt;

    let hit = false;
    for (const w of state.wolves) {
      if (dist(pr.x, pr.y, w.x, w.y) < (w.isPup ? 14 : 20)) {
        w.hp -= pr.damage;
        addFloatText(state, w.x, w.y, 20, `-${pr.damage}`, pr.kind === "pepper" ? "#fb923c" : "#fde047");
        if (pr.stunDuration > 0 && w.state !== "sneezing") {
          makeWolfSneeze(state, w, pr.stunDuration);
        }
        const puffKind: FxPuff["kind"] = pr.kind === "pepper" ? 3 : pr.kind === "soup" ? 4 : 2;
        addPuff(state, pr.x, pr.y, Math.max(4, pr.z), puffKind, 4.5, 0, 0, 12, 0.5);
        hit = true;
        break;
      }
    }

    if (hit || pr.ttl <= 0 || pr.z <= 0) {
      state.projectiles.splice(i, 1);
    }
  }
}

function stepWolves(state: GameState, dt: number): void {
  const waveCfg = getWaveConfig(state.wave);

  for (let i = state.wolves.length - 1; i >= 0; i--) {
    const w = state.wolves[i];
    if (w.hp <= 0) {
      addFloatText(state, w.x, w.y, 22, w.isPup ? "Pup Defeated!" : "WOLF DEFEATED!!", "#facc15");
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        addPuff(state, w.x, w.y, 10, 5, 5, Math.cos(a) * 26, Math.sin(a) * 26, 20, 0.85);
      }
      state.resources.oink += w.isPup ? 6 : 16;
      state.wolves.splice(i, 1);
      continue;
    }

    if (w.speechTimer > 0) {
      w.speechTimer = Math.max(0, w.speechTimer - dt);
      if (w.speechTimer === 0) w.speech = null;
    }
    if (w.slowTimer > 0) w.slowTimer = Math.max(0, w.slowTimer - dt);
    if (w.stunTimer > 0) w.stunTimer = Math.max(0, w.stunTimer - dt);

    if (w.state === "sneezing") {
      w.stateTimer -= dt;
      w.z = Math.abs(Math.sin(w.stateTimer * 18)) * 3.5;
      if (w.stateTimer <= 0) {
        w.state = "approaching";
        w.z = 0;
      }
      continue;
    }

    // Target selection: Cardboard Decoy Pig taunts wolves!
    let targetX = 0;
    let targetY = 0;
    let targetId = "house";
    let attackRange = w.isPup ? HOUSE_RADIUS + 18 : HOUSE_RADIUS + 34;

    const decoy = state.structures.find(
      (s) => s.type === "decoy_pig" && dist(w.x, w.y, s.x, s.y) < STRUCTURES.decoy_pig.range,
    );
    if (decoy) {
      targetX = decoy.x;
      targetY = decoy.y;
      targetId = decoy.id;
      attackRange = 22;
    } else {
      // Distracting pigs within close range can pull wolf pups!
      const distractor = state.pigs.find(
        (p) => p.task.kind === "distract" && dist(w.x, w.y, p.x, p.y) < 55,
      );
      if (distractor && w.isPup) {
        targetX = distractor.x;
        targetY = distractor.y;
        targetId = distractor.id;
        attackRange = 20;
      }
    }

    w.targetX = targetX;
    w.targetY = targetY;
    w.targetId = targetId;

    const dx = targetX - w.x;
    const dy = targetY - w.y;
    const d = Math.hypot(dx, dy) || 1;
    const slowMult =
      w.slowTimer > 0 ? (hasTech(state, "industrial_mud") ? 0.28 : 0.45) : 1.0;
    const speed = (w.isPup ? waveCfg.wolfSpeed * 1.18 : waveCfg.wolfSpeed) * slowMult;

    if (w.state === "approaching") {
      w.yaw = Math.atan2(dx, -dy);
      if (d > attackRange) {
        w.x += (dx / d) * speed * dt;
        w.y += (dy / d) * speed * dt;
        w.z = Math.abs(Math.sin(state.elapsed * 10 + i)) * 2.5;
      } else {
        // Check Big Bad Hay Fever tech!
        if (hasTech(state, "wolf_allergy") && Math.random() < 0.35) {
          makeWolfSneeze(state, w, 2.5);
          continue;
        }
        w.state = "inhaling";
        w.stateTimer = w.isPup ? 1.1 : 1.65;
        w.huffAngle = Math.atan2(dy, dx);
        w.z = 0;
        if (!w.isPup) {
          w.speech = pickRandom(WOLF_HUFF_QUIPS);
          w.speechTimer = 2.4;
        }
      }
    } else if (w.state === "inhaling") {
      w.stateTimer -= dt;
      w.yaw = Math.atan2(dx, -dy);
      w.huffAngle = Math.atan2(dy, dx);
      if (w.stateTimer <= 0) {
        w.state = "huffing";
        w.stateTimer = w.isPup ? 0.7 : 1.15;
        pushSfx(state, "huff");
        if (!w.isPup) {
          state.screenShake = Math.max(state.screenShake, 5.5);
        }
        applyWolfHuffBlast(state, w, waveCfg);
      }
    } else if (w.state === "huffing") {
      w.stateTimer -= dt;
      // Continuous swirling 3D wind puffs!
      if (state.tick % 2 === 0) {
        const spread = (Math.random() - 0.5) * 0.65;
        const a = w.huffAngle + spread;
        const spd = 72 + Math.random() * 48;
        addPuff(
          state,
          w.x + Math.cos(w.huffAngle) * 10,
          w.y + Math.sin(w.huffAngle) * 10,
          10,
          1,
          w.isPup ? 3.5 : 5.2,
          Math.cos(a) * spd,
          Math.sin(a) * spd,
          4 + Math.random() * 8,
          0.55,
        );
      }
      if (w.stateTimer <= 0) {
        // Circle slightly to a new flank angle before next approach!
        w.state = "approaching";
        const flank = Math.atan2(w.y, w.x) + (Math.random() > 0.5 ? 0.55 : -0.55);
        const r = Math.hypot(w.x, w.y) + 18;
        w.x = clamp(Math.cos(flank) * r, -WORLD_RADIUS + 18, WORLD_RADIUS - 18);
        w.y = clamp(Math.sin(flank) * r, -WORLD_RADIUS + 18, WORLD_RADIUS - 18);
      }
    }
  }
}

function applyWolfHuffBlast(state: GameState, wolf: WolfEntity, cfg: WaveConfig): void {
  const rawDmg = wolf.isPup ? Math.round(cfg.huffDamage * 0.32) : cfg.huffDamage;

  if (wolf.targetId === "house") {
    const tierCfg = HOUSE_TIERS[clamp(state.house.tier - 1, 0, HOUSE_TIERS.length - 1)];
    const aeroReduction = hasTech(state, "anti_huff_aero") ? 0.28 : 0;
    const totalArmor = clamp(tierCfg.armor + aeroReduction, 0, 0.78);
    const dmg = Math.max(4, Math.round(rawDmg * (1 - totalArmor)));
    state.house.hp = Math.max(0, state.house.hp - dmg);
    state.house.shakeTimer = 0.55;
    addFloatText(state, 0, 0, 30, `-${dmg} HUFF!`, "#f87171");
  } else {
    const struct = state.structures.find((s) => s.id === wolf.targetId);
    if (struct) {
      struct.hp -= rawDmg * 1.15;
      addFloatText(state, struct.x, struct.y, 18, `-${Math.round(rawDmg)}`, "#f87171");
      if (struct.type === "decoy_pig" && struct.hp <= 0) {
        wolf.speech = pickRandom(WOLF_DECOY_QUIPS);
        wolf.speechTimer = 3.0;
      }
    }
  }

  // Knock back any pigs caught in the Huff wind cone!
  const coneRange = wolf.isPup ? 46 : 78;
  for (const p of state.pigs) {
    const dx = p.x - wolf.x;
    const dy = p.y - wolf.y;
    const d = Math.hypot(dx, dy);
    if (d < coneRange && d > 0.1) {
      const ang = Math.atan2(dy, dx);
      let diff = ang - wolf.huffAngle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      if (Math.abs(diff) < 0.75) {
        const kbResist = p.pigId === "vonbrick" ? 0.65 : 1.0;
        p.vx = Math.cos(ang) * 145 * kbResist;
        p.vy = Math.sin(ang) * 145 * kbResist;
        p.stunTimer = 0.65 * kbResist;
        p.speech = "WHOAAA!! 🌪️";
        p.speechTimer = 1.6;
      }
    }
  }
}

function stepVisualEffects(state: GameState, dt: number): void {
  for (let i = state.puffs.length - 1; i >= 0; i--) {
    const p = state.puffs[i];
    p.age += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= Math.exp(-2.4 * dt);
    p.vy *= Math.exp(-2.4 * dt);
    if (p.age >= p.life) {
      state.puffs.splice(i, 1);
    }
  }
  for (let i = state.floatingTexts.length - 1; i >= 0; i--) {
    const ft = state.floatingTexts[i];
    ft.age += dt;
    ft.z += 14 * dt;
    if (ft.age >= ft.life) {
      state.floatingTexts.splice(i, 1);
    }
  }
}

/** Compact JSON-safe state snapshot for P2P host -> client synchronization. */
export function serializeSnapshot(state: GameState): GameState {
  return {
    ...state,
    puffs: state.puffs.slice(-24),
    floatingTexts: state.floatingTexts.slice(-16),
  };
}

export interface RemoteTargetMap {
  pigs: Map<string, { x: number; y: number; z: number; vx: number; vy: number; yaw: number }>;
  wolves: Map<string, { x: number; y: number; z: number; yaw: number }>;
}

export function createRemoteTargetMap(): RemoteTargetMap {
  return {
    pigs: new Map(),
    wolves: new Map(),
  };
}

/**
 * Instantly applies movement & click tasks to the local client's pig for 0ms perceived input lag
 * before the Host round-trip completes.
 */
export function applyLocalPredictionCommand(
  state: GameState,
  localPeerId: string,
  cmd: ClientCommand,
): void {
  const pig = state.pigs.find((p) => p.ownerPeerId === localPeerId);
  if (!pig) return;

  switch (cmd.type) {
    case "move_input":
      pig.inputX = clamp(cmd.dx, -1, 1);
      pig.inputY = clamp(cmd.dy, -1, 1);
      if (Math.abs(pig.inputX) > 0.1 || Math.abs(pig.inputY) > 0.1) {
        pig.task = { kind: "idle" };
      }
      break;
    case "click_ground": {
      const r = Math.hypot(cmd.x, cmd.y);
      const scale = r > WORLD_RADIUS - 14 ? (WORLD_RADIUS - 14) / r : 1;
      pig.task = { kind: "move", x: cmd.x * scale, y: cmd.y * scale };
      break;
    }
    case "click_node":
      pig.task = { kind: "gather", nodeId: cmd.nodeId };
      break;
    case "click_house":
      pig.task = { kind: "repair" };
      break;
    case "click_item":
      pig.task = { kind: "pickup", itemId: cmd.itemId };
      break;
    case "emote":
      pig.speech = cmd.text.slice(0, 32);
      pig.speechTimer = 3.0;
      break;
    default:
      break;
  }
}

/**
 * Reconciles an authoritative Host snapshot into the client's live visual state:
 * - Local pig smoothly reconciles without snapping or overwriting freshly pressed keys.
 * - Remote pigs & wolves keep their current visual coords and store authoritative targets
 *   for 60Hz smooth interpolation.
 */
export function reconcileClientSnapshot(
  current: GameState,
  incoming: GameState,
  localPeerId: string,
  targets: RemoteTargetMap,
): GameState {
  const prevPigs = new Map(current.pigs.map((p) => [p.id, p]));
  const prevWolves = new Map(current.wolves.map((w) => [w.id, w]));

  targets.pigs.clear();
  targets.wolves.clear();

  const mergedPigs: PigEntity[] = incoming.pigs.map((srv) => {
    const prev = prevPigs.get(srv.id);
    if (!prev) {
      targets.pigs.set(srv.id, {
        x: srv.x,
        y: srv.y,
        z: srv.z,
        vx: srv.vx,
        vy: srv.vy,
        yaw: srv.yaw,
      });
      return srv;
    }

    if (srv.ownerPeerId === localPeerId) {
      // If knocked back / stunned by Wolf, trust Host immediately!
      if (srv.stunTimer > 0.05) {
        return { ...srv, inputX: prev.inputX, inputY: prev.inputY };
      }
      const err = Math.hypot(srv.x - prev.x, srv.y - prev.y);
      const blend = err > 38 ? 1.0 : err > 10 ? 0.25 : 0.14;
      return {
        ...srv,
        x: prev.x + (srv.x - prev.x) * blend,
        y: prev.y + (srv.y - prev.y) * blend,
        z: prev.z,
        yaw: prev.yaw,
        wobblePhase: prev.wobblePhase,
        inputX: prev.inputX,
        inputY: prev.inputY,
        task: prev.task.kind !== "idle" && srv.task.kind === "idle" ? prev.task : srv.task,
      };
    }

    // Remote pig / AI pig: store authoritative target, keep smooth visual position!
    targets.pigs.set(srv.id, {
      x: srv.x,
      y: srv.y,
      z: srv.z,
      vx: srv.vx,
      vy: srv.vy,
      yaw: srv.yaw,
    });
    return {
      ...srv,
      x: prev.x,
      y: prev.y,
      z: prev.z,
      yaw: prev.yaw,
      wobblePhase: prev.wobblePhase,
    };
  });

  const mergedWolves: WolfEntity[] = incoming.wolves.map((srv) => {
    const prev = prevWolves.get(srv.id);
    targets.wolves.set(srv.id, { x: srv.x, y: srv.y, z: srv.z, yaw: srv.yaw });
    if (!prev) return srv;
    return {
      ...srv,
      x: prev.x,
      y: prev.y,
      z: prev.z,
      yaw: prev.yaw,
    };
  });

  return {
    ...incoming,
    pigs: mergedPigs,
    wolves: mergedWolves,
  };
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/**
 * Runs at 60Hz on non-host clients between snapshots so local movement feels 0ms-instant
 * and all remote actors, wolves, projectiles, and puffs animate smoothly at 60 FPS!
 */
export function stepClientSimulation(
  state: GameState,
  localPeerId: string,
  dt: number,
  targets: RemoteTargetMap,
): void {
  if (state.phase === "victory" || state.phase === "defeat") {
    stepVisualEffects(state, dt);
    return;
  }

  state.elapsed += dt;
  if (state.screenShake > 0) state.screenShake = Math.max(0, state.screenShake - dt * 11);
  if (state.house.shakeTimer > 0) state.house.shakeTimer = Math.max(0, state.house.shakeTimer - dt);

  const turboMult = hasTech(state, "turbo_wheelbarrows") ? 1.18 : 1.0;
  const espressoMult = state.speedBoostTimer > 0 ? 1.55 : 1.0;
  const baseSpeed = 68 * turboMult * espressoMult;
  const interp = 1 - Math.exp(-16 * dt);

  for (const pig of state.pigs) {
    if (pig.ownerPeerId === localPeerId) {
      // Full 60Hz local pig prediction!
      if (pig.stunTimer > 0) {
        pig.stunTimer = Math.max(0, pig.stunTimer - dt);
        pig.x += pig.vx * dt;
        pig.y += pig.vy * dt;
        pig.vx *= Math.exp(-5 * dt);
        pig.vy *= Math.exp(-5 * dt);
        pig.yaw += 11 * dt;
        clampToWorld(pig);
        continue;
      }

      const profile = PIG_PROFILES[pig.pigId];
      const moveSpeed = baseSpeed * profile.speedMult;
      let dirX = 0;
      let dirY = 0;

      if (Math.abs(pig.inputX) > 0.05 || Math.abs(pig.inputY) > 0.05) {
        dirX = pig.inputX;
        dirY = pig.inputY;
      } else {
        const task = pig.task;
        if (task.kind === "move") {
          const dx = task.x - pig.x;
          const dy = task.y - pig.y;
          const d = Math.hypot(dx, dy);
          if (d < 5) pig.task = { kind: "idle" };
          else {
            dirX = dx / d;
            dirY = dy / d;
          }
        } else if (task.kind === "gather") {
          const node = state.nodes.find((n) => n.id === task.nodeId && n.amount > 0);
          if (node) {
            const dx = node.x - pig.x;
            const dy = node.y - pig.y;
            const d = Math.hypot(dx, dy);
            if (d > 20) {
              dirX = dx / d;
              dirY = dy / d;
            } else {
              pig.yaw = Math.atan2(dx, -dy);
            }
          }
        } else if (task.kind === "repair") {
          const d = Math.hypot(pig.x, pig.y);
          if (d > HOUSE_RADIUS + 14) {
            dirX = -pig.x / d;
            dirY = -pig.y / d;
          }
        } else if (task.kind === "pickup") {
          const it = state.items.find((i) => i.id === task.itemId);
          if (it) {
            const dx = it.x - pig.x;
            const dy = it.y - pig.y;
            const d = Math.hypot(dx, dy);
            if (d > 6) {
              dirX = dx / d;
              dirY = dy / d;
            }
          }
        }
      }

      const mag = Math.hypot(dirX, dirY);
      if (mag > 0.01) {
        const nx = dirX / mag;
        const ny = dirY / mag;
        pig.vx = nx * moveSpeed;
        pig.vy = ny * moveSpeed;
        pig.x += pig.vx * dt;
        pig.y += pig.vy * dt;
        pig.yaw = Math.atan2(nx, -ny);
        pig.wobblePhase += dt * 14;
        pig.z = Math.abs(Math.sin(pig.wobblePhase)) * 2.2;
      } else {
        pig.vx = 0;
        pig.vy = 0;
        pig.z *= Math.exp(-12 * dt);
      }

      const dHouse = Math.hypot(pig.x, pig.y);
      const minHouseDist = HOUSE_RADIUS + 7;
      if (dHouse < minHouseDist && dHouse > 0.001) {
        pig.x = (pig.x / dHouse) * minHouseDist;
        pig.y = (pig.y / dHouse) * minHouseDist;
      }
      clampToWorld(pig);
    } else {
      // Smooth 60Hz interpolation for remote pigs & AI pigs
      const tgt = targets.pigs.get(pig.id);
      if (tgt) {
        tgt.x += tgt.vx * dt * 0.5;
        tgt.y += tgt.vy * dt * 0.5;
        pig.x += (tgt.x - pig.x) * interp;
        pig.y += (tgt.y - pig.y) * interp;
        pig.z += (tgt.z - pig.z) * interp;
        pig.yaw = lerpAngle(pig.yaw, tgt.yaw, interp);
        if (Math.hypot(tgt.vx, tgt.vy) > 5) {
          pig.wobblePhase += dt * 14;
        }
      }
    }
  }

  for (const w of state.wolves) {
    const tgt = targets.wolves.get(w.id);
    if (tgt) {
      w.x += (tgt.x - w.x) * interp;
      w.y += (tgt.y - w.y) * interp;
      w.z += (tgt.z - w.z) * interp;
      w.yaw = lerpAngle(w.yaw, tgt.yaw, interp);
    }
  }

  for (const it of state.items) {
    it.bobPhase += dt * 3.5;
  }

  for (const pr of state.projectiles) {
    pr.x += pr.vx * dt;
    pr.y += pr.vy * dt;
    pr.z = Math.max(1, pr.z + pr.vz * dt);
    pr.vz -= 110 * dt;
  }

  stepVisualEffects(state, dt);
}
