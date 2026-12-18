import { memo, useMemo, useState } from "react";
import { SpriteStack } from "ply2d/react";
import type { Volume } from "ply2d";
import {
  Activity,
  ArrowUpCircle,
  Check,
  Copy,
  FlaskConical,
  FastForward,
  MessageCircle,
  RotateCcw,
  RotateCw,
  Shield,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  canAfford,
  EMOTE_LIST,
  HOUSE_TIERS,
  ITEMS,
  STRUCTURE_LIST,
  STRUCTURES,
  TECH_TREE,
} from "../game/config";
import type {
  ClientCommand,
  GameState,
  Resources,
  RtsSquadOrder,
  StructureType,
} from "../game/types";
import { getVoxelCatalog } from "../game/voxels";

interface GameHUDProps {
  state: GameState;
  roomCode: string | null;
  buildMode: StructureType | null;
  onSelectBuild: (type: StructureType | null) => void;
  onOpenTech: () => void;
  onCommand: (cmd: ClientCommand) => void;
  onRotateCamera: (deltaRad: number) => void;
  muted: boolean;
  onToggleMute: () => void;
  onOpenDebug: () => void;
}

function formatCost(cost: Partial<Resources> | null): string {
  if (!cost) return "MAX TIER";
  const parts: string[] = [];
  if (cost.straw) parts.push(`${cost.straw} Straw`);
  if (cost.wood) parts.push(`${cost.wood} Wood`);
  if (cost.brick) parts.push(`${cost.brick} Brick`);
  if (cost.iron) parts.push(`${cost.iron} Iron`);
  if (cost.oink) parts.push(`${cost.oink} Oink`);
  return parts.join(" · ");
}

const SQUAD_ORDERS: Array<{ id: RtsSquadOrder; label: string }> = [
  { id: "auto", label: "Auto" },
  { id: "gather_straw", label: "Straw" },
  { id: "gather_wood", label: "Wood" },
  { id: "gather_brick", label: "Brick" },
  { id: "gather_iron", label: "Iron" },
  { id: "repair", label: "Repair!" },
  { id: "distract", label: "Taunt!" },
];

const VoxelThumb = memo(function VoxelThumb({
  volume,
  size,
  spin = false,
}: {
  volume: Volume;
  size: number;
  spin?: boolean;
}) {
  return (
    <SpriteStack
      src={volume}
      size={size}
      scale={2}
      defaultYaw={0.62}
      autoSpin={spin ? 1.1 : false}
      paused={!spin}
      interactive={false}
      shadow={false}
      outline
      background="transparent"
    />
  );
});

export function GameHUD({
  state,
  roomCode,
  buildMode,
  onSelectBuild,
  onOpenTech,
  onCommand,
  onRotateCamera,
  muted,
  onToggleMute,
  onOpenDebug,
}: GameHUDProps) {
  const catalog = useMemo(() => getVoxelCatalog(), []);
  const [emoteOpen, setEmoteOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const curHouseCfg = HOUSE_TIERS[Math.max(0, Math.min(HOUSE_TIERS.length - 1, state.house.tier - 1))];
  const canUpgradeHouse = Boolean(
    curHouseCfg.upgradeCost && canAfford(state.resources, curHouseCfg.upgradeCost),
  );

  const affordableTechCount = TECH_TREE.filter(
    (t) =>
      !state.unlockedTech.includes(t.id) &&
      (!t.requires || state.unlockedTech.includes(t.requires)) &&
      canAfford(state.resources, t.cost),
  ).length;

  const bossWolf = state.wolves.find((w) => w.isBoss);
  const timerSec = Math.max(0, Math.ceil(state.phaseTimer));

  const copyRoomLink = () => {
    if (!roomCode) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="hud-layer">
      {/* TOP BAR */}
      <div className="hud-top">
        {/* Top-Left: Shared Resources */}
        <div className="hud-card resource-strip">
          <div className="res-pill res-straw" title="Straw">
            <span className="res-dot" />
            <span className="res-lbl">Straw</span>
            <strong>{state.resources.straw}</strong>
          </div>
          <div className="res-pill res-wood" title="Wood">
            <span className="res-dot" />
            <span className="res-lbl">Wood</span>
            <strong>{state.resources.wood}</strong>
          </div>
          <div className="res-pill res-brick" title="Brick">
            <span className="res-dot" />
            <span className="res-lbl">Brick</span>
            <strong>{state.resources.brick}</strong>
          </div>
          <div className="res-pill res-iron" title="Iron">
            <span className="res-dot" />
            <span className="res-lbl">Iron</span>
            <strong>{state.resources.iron}</strong>
          </div>
          <div className="res-pill res-oink" title="Oink Science (for Tech Tree)">
            <span className="res-dot" />
            <span className="res-lbl">Oink</span>
            <strong>{state.resources.oink}</strong>
          </div>
          {state.speedBoostTimer > 0 && (
            <div className="boost-pill">☕ {Math.ceil(state.speedBoostTimer)}s</div>
          )}
        </div>

        {/* Top-Center: Wave & Phase Clock */}
        <div className={`hud-card wave-card wave-phase-${state.phase}`}>
          <div className="wave-top-row">
            <span className="wave-badge">
              WAVE {state.wave}
              {!state.endlessMode ? `/${state.maxWaves}` : " ∞"}
            </span>
            <span className="phase-label">
              {state.phase === "prep" && `PREP TIME · ${timerSec}s`}
              {state.phase === "warning" && `WOLF INBOUND · ${timerSec}s!`}
              {state.phase === "assault" && `WOLF ASSAULT · ${timerSec}s`}
              {state.phase === "victory" && "VICTORY!"}
              {state.phase === "defeat" && "HOUSE DOWN!"}
            </span>
            {state.phase === "prep" && timerSec > 6 && (
              <button
                type="button"
                className="mini-skip-btn"
                title="Call the Wolf early!"
                onClick={() => onCommand({ type: "skip_prep" })}
              >
                <FastForward size={12} /> Ready
              </button>
            )}
          </div>
          {bossWolf && (
            <div className="boss-bar-wrap">
              <div className="boss-bar-label">
                BIG BAD WOLF HP: {Math.max(0, Math.ceil(bossWolf.hp))}/{bossWolf.maxHp}
              </div>
              <div className="boss-bar-track">
                <div
                  className="boss-bar-fill"
                  style={{ width: `${Math.max(0, (bossWolf.hp / bossWolf.maxHp) * 100)}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Top-Right: House Status + Upgrade + Utility Controls */}
        <div className="hud-top-right">
          <div className="hud-card house-card">
            <div className="house-mini-stack">
              <VoxelThumb
                volume={catalog.houses[Math.max(0, Math.min(4, state.house.tier - 1))]}
                size={32}
                spin={canUpgradeHouse}
              />
            </div>
            <div className="house-meta">
              <div className="house-name">
                T{state.house.tier}: {curHouseCfg.name}
              </div>
              <div className="house-hp-track">
                <div
                  className="house-hp-fill"
                  style={{
                    width: `${Math.max(0, (state.house.hp / Math.max(1, state.house.maxHp)) * 100)}%`,
                  }}
                />
                <span className="house-hp-text">
                  <Shield size={10} /> {Math.ceil(state.house.hp)}/{state.house.maxHp}
                </span>
              </div>
              {curHouseCfg.upgradeCost && (
                <button
                  type="button"
                  className={`upgrade-house-btn ${canUpgradeHouse ? "upgrade-ready" : ""}`}
                  disabled={!canUpgradeHouse}
                  onClick={() => onCommand({ type: "upgrade_house" })}
                  title={`Upgrade to ${HOUSE_TIERS[state.house.tier]?.name}`}
                >
                  <ArrowUpCircle size={13} />
                  Upgrade ({formatCost(curHouseCfg.upgradeCost)})
                </button>
              )}
            </div>
          </div>

          <div className="hud-card util-strip">
            {roomCode && (
              <>
                <button
                  type="button"
                  className="icon-btn room-pill-btn"
                  onClick={copyRoomLink}
                  title="Copy Co-op Invite Link"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? "Copied!" : roomCode}</span>
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={onOpenDebug}
                  title="Multiplayer Diagnostics & Debug Logs"
                >
                  <Activity size={14} />
                </button>
              </>
            )}
            <button
              type="button"
              className="icon-btn"
              title="Spin Camera Left (Q)"
              onClick={() => onRotateCamera(-Math.PI / 4)}
            >
              <RotateCcw size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Spin Camera Right (E)"
              onClick={() => onRotateCamera(Math.PI / 4)}
            >
              <RotateCw size={15} />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={muted ? "Unmute SFX" : "Mute SFX"}
              onClick={onToggleMute}
            >
              {muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
            </button>
          </div>
        </div>
      </div>

      {/* COMIC NARRATIVE BANNER */}
      {state.bannerTimer > 0 && (
        <div className="comic-banner">
          <div className="comic-banner-title">{state.bannerText}</div>
          {state.bannerSubtext && <div className="comic-banner-sub">{state.bannerSubtext}</div>}
        </div>
      )}

      {/* BOTTOM BAR */}
      <div className="hud-bottom">
        {/* Bottom-Left: RTS Squad Orders & Emotes */}
        <div className="hud-bottom-left">
          <div className="hud-card squad-card">
            <div className="dock-label">RTS PIG SQUAD ORDER</div>
            <div className="squad-btn-row">
              {SQUAD_ORDERS.map((ord) => (
                <button
                  key={ord.id}
                  type="button"
                  className={`squad-btn ${state.squadOrder === ord.id ? "squad-btn-active" : ""}`}
                  onClick={() => onCommand({ type: "squad_order", order: ord.id })}
                >
                  {ord.label}
                </button>
              ))}
            </div>
          </div>

          <div className="emote-anchor">
            {emoteOpen && (
              <div className="emote-popover">
                {EMOTE_LIST.map((em) => (
                  <button
                    key={em}
                    type="button"
                    className="emote-opt"
                    onClick={() => {
                      onCommand({ type: "emote", text: em });
                      setEmoteOpen(false);
                    }}
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="hud-card emote-toggle-btn"
              onClick={() => setEmoteOpen((v) => !v)}
              title="Pig Emotes (G)"
            >
              <MessageCircle size={16} /> Oink!
            </button>
          </div>
        </div>

        {/* Bottom-Center: RTS Build & Trap Dock with spinning ply2d models */}
        <div className="hud-card build-dock">
          <div className="dock-label">
            BUILD DEFENSES &amp; TRAPS{" "}
            {buildMode && (
              <span className="build-hint">· Click meadow to place (Right-click to cancel)</span>
            )}
          </div>
          <div className="build-btn-row">
            {STRUCTURE_LIST.map((sType) => {
              const cfg = STRUCTURES[sType];
              const affordable = canAfford(state.resources, cfg.cost);
              const active = buildMode === sType;
              return (
                <button
                  key={sType}
                  type="button"
                  className={`build-btn ${active ? "build-btn-active" : ""} ${!affordable ? "build-btn-dim" : ""}`}
                  onClick={() => onSelectBuild(active ? null : sType)}
                  title={`${cfg.name}: ${cfg.shortDesc} ${cfg.flavor}`}
                >
                  <span className="hotkey-tag">{cfg.hotkey}</span>
                  <div className="build-mini-stack">
                    <VoxelThumb volume={catalog.structures[sType]} size={26} spin={active} />
                  </div>
                  <div className="build-btn-name">{cfg.name.split(" ")[0]}</div>
                  <div className="build-btn-cost">{formatCost(cfg.cost)}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom-Right: Collectible Items + Tech Tree Button */}
        <div className="hud-bottom-right">
          <div className="hud-card items-dock">
            <div className="dock-label">TEAM ITEMS (Z/X/C/V)</div>
            <div className="item-slot-row">
              {[0, 1, 2, 3].map((slot) => {
                const it = state.teamInventory[slot];
                const hotkey = ["Z", "X", "C", "V"][slot];
                if (!it) {
                  return (
                    <div key={slot} className="item-slot item-slot-empty">
                      <span className="hotkey-tag">{hotkey}</span>
                      <span className="empty-dash">—</span>
                    </div>
                  );
                }
                const cfg = ITEMS[it];
                return (
                  <button
                    key={slot}
                    type="button"
                    className="item-slot item-slot-filled"
                    title={`${cfg.name}: ${cfg.desc}`}
                    onClick={() => onCommand({ type: "use_item", slotIndex: slot })}
                  >
                    <span className="hotkey-tag">{hotkey}</span>
                    <VoxelThumb volume={catalog.items[it]} size={22} spin={false} />
                    <span className="item-slot-label">{cfg.name.split(" ")[0]}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className={`hud-card tech-open-btn ${affordableTechCount > 0 ? "tech-pulse" : ""}`}
            onClick={onOpenTech}
          >
            <FlaskConical size={22} />
            <div>
              <div className="tech-btn-title">TECH TREE</div>
              <div className="tech-btn-sub">
                {state.unlockedTech.length}/{TECH_TREE.length} · [T]
              </div>
            </div>
            {affordableTechCount > 0 && (
              <span className="tech-count-badge">{affordableTechCount}</span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
