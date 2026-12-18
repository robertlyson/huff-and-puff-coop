export type PigId = "strawington" | "timber" | "vonbrick" | "bacon";

export type ResourceType = "straw" | "wood" | "brick" | "iron";

export interface Resources {
  straw: number;
  wood: number;
  brick: number;
  iron: number;
  oink: number; // Tech / science points
}

export type StructureType =
  | "mud_trap"
  | "pepper_cannon"
  | "acorn_catapult"
  | "soup_cauldron"
  | "decoy_pig";

export type ItemType =
  | "espresso_slop"
  | "chili_pepper"
  | "duct_tape"
  | "golden_truffle"
  | "whoopee_cushion";

export type TechId =
  | "turbo_wheelbarrows"
  | "truffle_snouts"
  | "union_piglets"
  | "flex_seal_mortar"
  | "anti_huff_aero"
  | "chimney_cannon"
  | "extra_spicy"
  | "industrial_mud"
  | "wolf_allergy";

export type RtsSquadOrder =
  | "auto"
  | "gather_straw"
  | "gather_wood"
  | "gather_brick"
  | "gather_iron"
  | "repair"
  | "distract";

export type WavePhase = "prep" | "warning" | "assault" | "victory" | "defeat";

export type PigTask =
  | { kind: "idle" }
  | { kind: "move"; x: number; y: number }
  | { kind: "gather"; nodeId: string }
  | { kind: "repair" }
  | { kind: "pickup"; itemId: string }
  | { kind: "distract" };

export interface PigEntity {
  id: string;
  pigId: PigId;
  name: string;
  ownerPeerId: string | null; // null = AI companion
  isBot: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  yaw: number;
  hp: number;
  maxHp: number;
  stunTimer: number;
  gatherTimer: number;
  wobblePhase: number;
  task: PigTask;
  speech: string | null;
  speechTimer: number;
  // Direct keyboard input state
  inputX: number;
  inputY: number;
}

export type WolfAiState =
  | "offscreen"
  | "approaching"
  | "taunting"
  | "inhaling"
  | "huffing"
  | "sneezing"
  | "retreating";

export interface WolfEntity {
  id: string;
  isBoss: boolean;
  isPup: boolean;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: WolfAiState;
  stateTimer: number;
  targetX: number;
  targetY: number;
  targetId: string | null; // "house" or structure/pig id
  slowTimer: number;
  stunTimer: number;
  huffAngle: number;
  scale: number;
  speech: string | null;
  speechTimer: number;
}

export interface ResourceNode {
  id: string;
  type: ResourceType;
  x: number;
  y: number;
  yaw: number;
  amount: number;
  maxAmount: number;
  respawnTimer: number;
  hitFlash: number;
}

export interface StructureEntity {
  id: string;
  type: StructureType;
  x: number;
  y: number;
  yaw: number;
  hp: number;
  maxHp: number;
  cooldown: number;
  builtBy: string;
}

export interface WorldItem {
  id: string;
  type: ItemType;
  x: number;
  y: number;
  bobPhase: number;
  ttl: number;
}

export interface Projectile {
  id: string;
  kind: "acorn" | "pepper" | "soup" | "chili";
  x: number;
  y: number;
  z: number;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  stunDuration: number;
  ttl: number;
}

export interface FxPuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  life: number;
  size: number;
  kind: 1 | 2 | 3 | 4 | 5; // 1=wind, 2=dust/smoke, 3=pepper/fire, 4=heal/soup, 5=gold
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  z: number;
  text: string;
  color: string;
  age: number;
  life: number;
}

export interface HouseState {
  tier: number; // 1..5
  hp: number;
  maxHp: number;
  shakeTimer: number;
  chimneyCooldown: number;
}

export interface GameStats {
  resourcesGathered: number;
  structuresBuilt: number;
  wolfSneezes: number;
  itemsCollected: number;
  repairsDone: number;
  wavesCleared: number;
}

export interface GameState {
  tick: number;
  elapsed: number;
  wave: number;
  maxWaves: number;
  endlessMode: boolean;
  phase: WavePhase;
  phaseTimer: number;
  timeOfDay: number; // 0 = bright morning, 0.5 = amber sunset, 1.0 = wolf twilight
  house: HouseState;
  resources: Resources;
  unlockedTech: TechId[];
  teamInventory: ItemType[]; // up to 4 shared active items
  speedBoostTimer: number;
  squadOrder: RtsSquadOrder;
  pigs: PigEntity[];
  wolves: WolfEntity[];
  nodes: ResourceNode[];
  structures: StructureEntity[];
  items: WorldItem[];
  projectiles: Projectile[];
  puffs: FxPuff[];
  floatingTexts: FloatingText[];
  bannerText: string;
  bannerSubtext: string;
  bannerTimer: number;
  screenShake: number;
  stats: GameStats;
  sfxQueue: SfxEvent[];
}

export type SfxEvent =
  | "oink"
  | "gather"
  | "repair"
  | "build"
  | "upgrade"
  | "howl"
  | "huff"
  | "sneeze"
  | "turret"
  | "pickup"
  | "tech"
  | "fart"
  | "victory"
  | "defeat";

export interface LobbyPlayer {
  peerId: string;
  name: string;
  pigId: PigId;
  ready: boolean;
  isHost: boolean;
}

export type ClientCommand =
  | { type: "move_input"; dx: number; dy: number }
  | { type: "click_ground"; x: number; y: number }
  | { type: "click_node"; nodeId: string }
  | { type: "click_house" }
  | { type: "click_item"; itemId: string }
  | { type: "build_structure"; structureType: StructureType; x: number; y: number }
  | { type: "upgrade_house" }
  | { type: "unlock_tech"; techId: TechId }
  | { type: "use_item"; slotIndex: number }
  | { type: "squad_order"; order: RtsSquadOrder }
  | { type: "emote"; text: string }
  | { type: "skip_prep" }
  | { type: "start_endless" }
  | { type: "restart_game" };
