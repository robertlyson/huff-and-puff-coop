import type {
  ItemType,
  PigId,
  Resources,
  StructureType,
  TechId,
} from "./types";

export const WORLD_RADIUS = 230;
export const HOUSE_RADIUS = 26;

export interface PigProfile {
  id: PigId;
  name: string;
  title: string;
  motto: string;
  passive: string;
  accentHex: string;
  speedMult: number;
  gatherMult: number;
  repairMult: number;
}

export const PIG_PROFILES: Record<PigId, PigProfile> = {
  strawington: {
    id: "strawington",
    name: "Sir Strawington",
    title: "Speedy Forager",
    motto: "“Architecture is just vibes.”",
    passive: "+22% Move Speed & +25% Straw/Wood yield",
    accentHex: "#ef4444",
    speedMult: 1.22,
    gatherMult: 1.25,
    repairMult: 1.0,
  },
  timber: {
    id: "timber",
    name: "Timmy Timber",
    title: "Chief Contractor",
    motto: "“Measure never, hammer twice.”",
    passive: "+45% Repair Speed & sturdy hooves",
    accentHex: "#f59e0b",
    speedMult: 1.06,
    gatherMult: 1.05,
    repairMult: 1.45,
  },
  vonbrick: {
    id: "vonbrick",
    name: "Baron Von Brick",
    title: "Masonry Snob",
    motto: "“My mortar is 40% pure spite.”",
    passive: "+35% Brick/Iron yield & +30% knockback resist",
    accentHex: "#3b82f6",
    speedMult: 1.0,
    gatherMult: 1.35,
    repairMult: 1.15,
  },
  bacon: {
    id: "bacon",
    name: "Cousin Bacon",
    title: "Truffle Scout",
    motto: "“I was told there’d be snacks.”",
    passive: "+15% Speed, +15% Gather & +20% Oink Science",
    accentHex: "#10b981",
    speedMult: 1.15,
    gatherMult: 1.15,
    repairMult: 1.1,
  },
};

export const PIG_ORDER: PigId[] = ["strawington", "timber", "vonbrick", "bacon"];

export interface HouseTierConfig {
  tier: number;
  name: string;
  tagline: string;
  maxHp: number;
  armor: number; // % damage reduction from wolf huff
  upgradeCost: Partial<Resources> | null;
}

export const HOUSE_TIERS: HouseTierConfig[] = [
  {
    tier: 1,
    name: "Wobbling Straw Shack",
    tagline: "Rated 0.5 stars by OSHA",
    maxHp: 140,
    armor: 0,
    upgradeCost: { straw: 16, wood: 14 },
  },
  {
    tier: 2,
    name: "Stick & Plank Cabin",
    tagline: "Now with 60% fewer splinters!",
    maxHp: 240,
    armor: 0.14,
    upgradeCost: { wood: 24, brick: 20 },
  },
  {
    tier: 3,
    name: "Red Brick Cottage",
    tagline: "Classic storybook masonry",
    maxHp: 370,
    armor: 0.26,
    upgradeCost: { brick: 32, iron: 20, oink: 20 },
  },
  {
    tier: 4,
    name: "Iron-Clad Pork Fortress",
    tagline: "Wolf insurance premiums just dropped",
    maxHp: 520,
    armor: 0.38,
    upgradeCost: { brick: 42, iron: 36, oink: 35 },
  },
  {
    tier: 5,
    name: "Grand Bacon Citadel",
    tagline: "Un-huffable architectural masterpiece",
    maxHp: 750,
    armor: 0.5,
    upgradeCost: null,
  },
];

export interface StructureConfig {
  type: StructureType;
  hotkey: string;
  name: string;
  shortDesc: string;
  flavor: string;
  cost: Partial<Resources>;
  maxHp: number;
  range: number;
  cooldown: number;
  radius: number;
}

export const STRUCTURES: Record<StructureType, StructureConfig> = {
  mud_trap: {
    type: "mud_trap",
    hotkey: "1",
    name: "Mud Puddle Trap",
    shortDesc: "Slows Wolf by 55% & ruins his fur",
    flavor: "“Freshly rolled by certified hogs.”",
    cost: { straw: 8, wood: 4 },
    maxHp: 90,
    range: 24,
    cooldown: 0.4,
    radius: 12,
  },
  acorn_catapult: {
    type: "acorn_catapult",
    hotkey: "2",
    name: "Acorn Catapult",
    shortDesc: "Auto-fires chunky acorns at wolves",
    flavor: "“Organic, locally sourced concussions.”",
    cost: { wood: 14, straw: 6 },
    maxHp: 110,
    range: 92,
    cooldown: 1.55,
    radius: 10,
  },
  pepper_cannon: {
    type: "pepper_cannon",
    hotkey: "3",
    name: "Pepper Sneeze Fan",
    shortDesc: "Interrupts Wolf inhale & stuns with sneezes",
    flavor: "“100,000 Scoville anti-huff tech.”",
    cost: { wood: 10, brick: 12, iron: 6 },
    maxHp: 130,
    range: 76,
    cooldown: 2.9,
    radius: 10,
  },
  soup_cauldron: {
    type: "soup_cauldron",
    hotkey: "4",
    name: "Boiling Soup Cauldron",
    shortDesc: "Heals nearby pigs & scalds close wolves",
    flavor: "“Classic fairy-tale ending in a pot.”",
    cost: { brick: 12, iron: 10 },
    maxHp: 150,
    range: 46,
    cooldown: 1.2,
    radius: 11,
  },
  decoy_pig: {
    type: "decoy_pig",
    hotkey: "5",
    name: "Cardboard Decoy Pig",
    shortDesc: "Taunts the Wolf away from your House!",
    flavor: "“100% recycled pork-shaped distraction.”",
    cost: { straw: 10, wood: 10 },
    maxHp: 125,
    range: 88,
    cooldown: 1.0,
    radius: 9,
  },
};

export const STRUCTURE_LIST: StructureType[] = [
  "mud_trap",
  "acorn_catapult",
  "pepper_cannon",
  "soup_cauldron",
  "decoy_pig",
];

export interface ItemConfig {
  type: ItemType;
  name: string;
  desc: string;
  autoConsume: boolean;
  badgeColor: string;
}

export const ITEMS: Record<ItemType, ItemConfig> = {
  espresso_slop: {
    type: "espresso_slop",
    name: "Espresso Slop",
    desc: "Team +55% speed & gather rate for 12s!",
    autoConsume: false,
    badgeColor: "#b45309",
  },
  chili_pepper: {
    type: "chili_pepper",
    name: "Mega Chili Pepper",
    desc: "Blasts the Wolf into a 4s sneezing fit!",
    autoConsume: false,
    badgeColor: "#dc2626",
  },
  duct_tape: {
    type: "duct_tape",
    name: "Industrial Duct Tape",
    desc: "Instantly patches House for +65 HP!",
    autoConsume: false,
    badgeColor: "#64748b",
  },
  whoopee_cushion: {
    type: "whoopee_cushion",
    name: "Tactical Whoopee Cushion",
    desc: "Shoves all wolves back with sonic comedy!",
    autoConsume: false,
    badgeColor: "#ec4899",
  },
  golden_truffle: {
    type: "golden_truffle",
    name: "Golden Truffle",
    desc: "Instant +28 Oink Science & bonus loot!",
    autoConsume: true,
    badgeColor: "#eab308",
  },
};

export interface TechConfig {
  id: TechId;
  branch: "economy" | "architecture" | "defense";
  tier: 1 | 2 | 3;
  name: string;
  desc: string;
  flavor: string;
  requires?: TechId;
  cost: Partial<Resources>;
}

export const TECH_TREE: TechConfig[] = [
  // Branch 1: Porkonomics
  {
    id: "turbo_wheelbarrows",
    branch: "economy",
    tier: 1,
    name: "Turbo Wheelbarrows",
    desc: "+35% gather yield & +18% pig move speed",
    flavor: "“Now with racing stripes and squeaky wheels.”",
    cost: { straw: 12, wood: 10, oink: 12 },
  },
  {
    id: "truffle_snouts",
    branch: "economy",
    tier: 2,
    name: "Truffle-Sniffing Snouts",
    desc: "Mystery Crates & Golden Truffles spawn 2x faster",
    flavor: "“Certified Michelin-star foraging.”",
    requires: "turbo_wheelbarrows",
    cost: { wood: 16, brick: 10, oink: 20 },
  },
  {
    id: "union_piglets",
    branch: "economy",
    tier: 3,
    name: "Unionized Piglets",
    desc: "Passively generates +2 Straw, Wood, Brick & +1 Iron every 4s",
    flavor: "“Full dental and a 401(k) in acorns.”",
    requires: "truffle_snouts",
    cost: { brick: 22, iron: 16, oink: 32 },
  },

  // Branch 2: Hogwarts of Masonry
  {
    id: "flex_seal_mortar",
    branch: "architecture",
    tier: 1,
    name: "Flex-Seal Mortar",
    desc: "+60% repair speed & +80 Bonus Max House HP",
    flavor: "“I SAWED THIS SHACK IN HALF!”",
    cost: { straw: 10, brick: 12, oink: 12 },
  },
  {
    id: "anti_huff_aero",
    branch: "architecture",
    tier: 2,
    name: "Anti-Huff Aerodynamics",
    desc: "House takes 28% less damage from Wolf wind blasts",
    flavor: "“Wind-tunnel tested on a very confused duck.”",
    requires: "flex_seal_mortar",
    cost: { wood: 16, brick: 18, oink: 22 },
  },
  {
    id: "chimney_cannon",
    branch: "architecture",
    tier: 3,
    name: "Roof Chimney Cannon",
    desc: "House auto-blasts boiling turnip soup at nearby wolves!",
    flavor: "“Grandma’s secret recipe: 99% boiling rage.”",
    requires: "anti_huff_aero",
    cost: { brick: 24, iron: 20, oink: 34 },
  },

  // Branch 3: Guerilla Porkfare
  {
    id: "extra_spicy",
    branch: "defense",
    tier: 1,
    name: "Extra Spicy Cayenne",
    desc: "All turrets & pepper fans deal +60% damage & longer stun",
    flavor: "“Milk will not save him.”",
    cost: { wood: 12, iron: 8, oink: 12 },
  },
  {
    id: "industrial_mud",
    branch: "defense",
    tier: 2,
    name: "Industrial Mud Pits",
    desc: "All structures have 2x HP & Mud slows Wolf by 72%",
    flavor: "“Artisanal swamp slime, extra sticky.”",
    requires: "extra_spicy",
    cost: { straw: 16, brick: 14, iron: 10, oink: 22 },
  },
  {
    id: "wolf_allergy",
    branch: "defense",
    tier: 3,
    name: "Big Bad Hay Fever",
    desc: "Every Wolf inhale has a 35% chance to backfire into a sneeze!",
    flavor: "“Pollen count today: catastrophically high.”",
    requires: "industrial_mud",
    cost: { straw: 24, iron: 18, oink: 32 },
  },
];

export interface WaveConfig {
  wave: number;
  title: string;
  prepSeconds: number;
  assaultSeconds: number;
  wolfHp: number;
  wolfSpeed: number;
  huffDamage: number;
  pupCount: number;
  wolfIntroQuip: string;
  wolfDefeatQuip: string;
}

export const WAVE_CONFIGS: WaveConfig[] = [
  {
    wave: 1,
    title: "Wave 1: The Asthma Warmup",
    prepSeconds: 38,
    assaultSeconds: 34,
    wolfHp: 170,
    wolfSpeed: 40,
    huffDamage: 24,
    pupCount: 0,
    wolfIntroQuip: "“Little pigs! I’m from the HOA and this shack is NOT up to code!”",
    wolfDefeatQuip: "“*wheeze* Okay fine, I forgot my inhaler! I’ll be back!”",
  },
  {
    wave: 2,
    title: "Wave 2: The Leaf Blower Incident",
    prepSeconds: 34,
    assaultSeconds: 38,
    wolfHp: 280,
    wolfSpeed: 45,
    huffDamage: 34,
    pupCount: 1,
    wolfIntroQuip: "“I skipped leg day, NOT lung day! Open up, bacon bits!”",
    wolfDefeatQuip: "“WHO PUT PEPPER IN THE WIND?! MY NOSTRILS!”",
  },
  {
    wave: 3,
    title: "Wave 3: Cardio Wolf",
    prepSeconds: 32,
    assaultSeconds: 42,
    wolfHp: 420,
    wolfSpeed: 50,
    huffDamage: 44,
    pupCount: 2,
    wolfIntroQuip: "“My Fitbit says I need 10,000 steps and THREE little snacks!”",
    wolfDefeatQuip: "“Ow! My shins! Cardboard doesn’t even taste like ham!”",
  },
  {
    wave: 4,
    title: "Wave 4: Category 4 Porknado",
    prepSeconds: 30,
    assaultSeconds: 46,
    wolfHp: 600,
    wolfSpeed: 54,
    huffDamage: 56,
    pupCount: 3,
    wolfIntroQuip: "“I drank six espressos and skimmed a book on structural engineering!”",
    wolfDefeatQuip: "“Note to self: stop huffing near boiling turnip soup...”",
  },
  {
    wave: 5,
    title: "Wave 5: THE ULTIMATE HUFF-N-PUFF BOSS",
    prepSeconds: 32,
    assaultSeconds: 60,
    wolfHp: 920,
    wolfSpeed: 56,
    huffDamage: 70,
    pupCount: 4,
    wolfIntroQuip: "“BEHOLD MY FINAL FORM! THREE LUNGS AND ZERO MANNERS!”",
    wolfDefeatQuip: "“ACHOOOO!! Fine! I’m going vegan! Enjoy your stupid castle!”",
  },
];

export const EMOTE_LIST: string[] = [
  "OINK! 🐷",
  "NEED BRICKS!",
  "REPAIR HOUSE!",
  "WOLF BREATH STINKS!",
  "NICE TRAP!",
  "HELP!!",
];

export const WOLF_HUFF_QUIPS: string[] = [
  "HUFF... PUFF... BLOW IT DOWN!",
  "FREE AIR CONDITIONING, PIGS!",
  "DID SOMEBODY ORDER A HURRICANE?!",
  "NOT BY THE HAIR OF MY—WAIT, YOUR CHIN!",
  "DEEP BREATH... SMELLS LIKE BACON!",
];

export const WOLF_SNEEZE_QUIPS: string[] = [
  "ACHOOOO!! WHO BROUGHT CAYENNE?!",
  "MY SINUSES! UNFAIR!",
  "BLESS ME—I MEAN CURSE YOU!",
  "IS THAT TURBO-PEPPER?!",
];

export const WOLF_DECOY_QUIPS: string[] = [
  "HEY WAIT THIS TASTES LIKE CARDBOARD!",
  "BAMBOOZLED BY ARTS & CRAFTS?!",
  "WHY IS THIS PIG SO FLAT?!",
];

export const WOLF_MUD_QUIPS: string[] = [
  "EW! I JUST CONDITIONED THIS FUR!",
  "MY PAWS!! SO SQUISHY!",
  "THIS IS NOT A SPA DAY!",
];

export const PIG_ORDER_QUIPS: Record<string, string[]> = {
  gather: ["On it, boss!", "Hooves in motion!", "Time to hustle!", "For the mortgage!"],
  repair: ["Hammer time!", "Applying duct tape!", "Hold the roof!", "Fixing the draft!"],
  distract: ["Hey Wolf! Over here!", "Smell my hooves!", "Catch me, furball!"],
};

export function canAfford(res: Resources, cost: Partial<Resources> | null): boolean {
  if (!cost) return false;
  return (
    (cost.straw ?? 0) <= res.straw &&
    (cost.wood ?? 0) <= res.wood &&
    (cost.brick ?? 0) <= res.brick &&
    (cost.iron ?? 0) <= res.iron &&
    (cost.oink ?? 0) <= res.oink
  );
}

export function spendResources(res: Resources, cost: Partial<Resources>): void {
  res.straw -= cost.straw ?? 0;
  res.wood -= cost.wood ?? 0;
  res.brick -= cost.brick ?? 0;
  res.iron -= cost.iron ?? 0;
  res.oink -= cost.oink ?? 0;
}
