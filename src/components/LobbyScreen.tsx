import { useMemo, useRef, useState } from "react";
import { SpriteStack, type SpriteStackHandle } from "ply2d/react";
import { Activity, Check, Copy, Crown, Link2, Play, Sparkles, Users } from "lucide-react";
import { PIG_ORDER, PIG_PROFILES } from "../game/config";
import type { LobbyPlayer, PigId } from "../game/types";
import { getVoxelCatalog } from "../game/voxels";
import { normalizeRoomCode } from "../net/multiplayer";

interface LobbyScreenProps {
  playerName: string;
  onChangeName: (name: string) => void;
  selectedPig: PigId;
  onSelectPig: (pig: PigId) => void;
  roomCode: string | null;
  statusText: string;
  players: LobbyPlayer[];
  selfPeerId: string;
  isHost: boolean;
  initialJoinCode: string;
  onPlaySolo: () => void;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onToggleReady: () => void;
  onStartMultiplayer: () => void;
  onOpenDebug: () => void;
}

export function LobbyScreen({
  playerName,
  onChangeName,
  selectedPig,
  onSelectPig,
  roomCode,
  statusText,
  players,
  selfPeerId,
  isHost,
  initialJoinCode,
  onPlaySolo,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onToggleReady,
  onStartMultiplayer,
  onOpenDebug,
}: LobbyScreenProps) {
  const catalog = useMemo(() => getVoxelCatalog(), []);
  const [joinInput, setJoinInput] = useState(initialJoinCode);
  const [copied, setCopied] = useState(false);
  const houseHeroRef = useRef<SpriteStackHandle>(null);
  const wolfHeroRef = useRef<SpriteStackHandle>(null);

  const inviteUrl =
    roomCode && typeof window !== "undefined"
      ? `${window.location.origin}${window.location.pathname}?room=${roomCode}`
      : "";

  const handleCopyInvite = () => {
    if (!inviteUrl) return;
    navigator.clipboard.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selfPlayer = players.find((p) => p.peerId === selfPeerId);

  return (
    <div className="lobby-backdrop">
      <div className="lobby-shell">
        {/* Hero Header with interactive ply2d sprite-stacked models */}
        <header className="lobby-hero">
          <div
            className="hero-stack-wrap"
            title="Drag to spin, click to explode slices!"
            onClick={() => houseHeroRef.current?.explode(1.4)}
          >
            <SpriteStack
              ref={houseHeroRef}
              src={catalog.houses[2]}
              size={58}
              scale={2}
              autoSpin={0.45}
              interactive
              shadow
              outline
              background="transparent"
            />
          </div>

          <div className="hero-title-block">
            <div className="hero-eyebrow">
              <Sparkles size={14} /> Powered by sprite-stacking.dev (ply2d) · Browser Co-op RTS
            </div>
            <h1 className="hero-title">HUFF &amp; PUFF CO-OP</h1>
            <p className="hero-subtitle">
              Gather straw, timber, bricks &amp; iron with friends, unlock absurd pig tech, build
              chili-pepper traps, and outsmart the Big Bad Wolf across 5 escalating waves!
            </p>
          </div>

          <div
            className="hero-stack-wrap"
            title="Drag to spin the Big Bad Wolf, click to boing!"
            onClick={() => wolfHeroRef.current?.explode(1.6)}
          >
            <SpriteStack
              ref={wolfHeroRef}
              src={catalog.wolfNormal}
              size={58}
              scale={2}
              autoSpin={-0.55}
              interactive
              shadow
              outline
              background="transparent"
            />
          </div>
        </header>

        {/* Main 2-column Lobby Card */}
        <div className="lobby-grid">
          {/* Left: Pick Your Pig */}
          <section className="wood-panel">
            <div className="panel-header-row">
              <h2 className="panel-title">1. Pick Your Pig</h2>
              <input
                type="text"
                className="name-input"
                maxLength={18}
                placeholder="Your Pig Name"
                value={playerName}
                onChange={(e) => onChangeName(e.target.value)}
              />
            </div>

            <div className="pig-card-grid">
              {PIG_ORDER.map((pid) => {
                const profile = PIG_PROFILES[pid];
                const isSelected = selectedPig === pid;
                const takenBy = players.find((p) => p.pigId === pid && p.peerId !== selfPeerId);
                return (
                  <button
                    key={pid}
                    type="button"
                    className={`pig-card ${isSelected ? "pig-card-selected" : ""}`}
                    style={{ borderColor: isSelected ? profile.accentHex : undefined }}
                    onClick={() => onSelectPig(pid)}
                  >
                    <div className="pig-card-sprite">
                      <SpriteStack
                        src={catalog.pigs[pid]}
                        size={36}
                        scale={2}
                        autoSpin={isSelected ? 0.9 : 0.3}
                        interactive={false}
                        shadow
                        outline
                        background="transparent"
                      />
                    </div>
                    <div className="pig-card-info">
                      <div className="pig-card-name">
                        {profile.name}
                        {takenBy && <span className="taken-tag">({takenBy.name})</span>}
                      </div>
                      <div className="pig-card-role" style={{ color: profile.accentHex }}>
                        {profile.title}
                      </div>
                      <div className="pig-card-motto">{profile.motto}</div>
                      <div className="pig-card-passive">{profile.passive}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Right: Play Solo or Co-op Multiplayer Room */}
          <section className="wood-panel lobby-right-panel">
            <h2 className="panel-title">2. Play Together or Solo</h2>

            {!roomCode ? (
              <div className="mode-stack">
                <button type="button" className="btn btn-primary btn-lg" onClick={onCreateRoom}>
                  <Users size={18} /> Create Co-op Room (Invite Friends)
                </button>

                <div className="join-row">
                  <input
                    type="text"
                    className="code-input"
                    placeholder="Room Code (e.g. OINK-4K2)"
                    value={joinInput}
                    onChange={(e) => setJoinInput(normalizeRoomCode(e.target.value))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && joinInput.length >= 3) onJoinRoom(joinInput);
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={joinInput.length < 3}
                    onClick={() => onJoinRoom(joinInput)}
                  >
                    Join Room
                  </button>
                </div>

                <div className="divider-label">or jump right in</div>

                <button type="button" className="btn btn-accent btn-lg" onClick={onPlaySolo}>
                  <Play size={18} /> Play Solo (with 2 AI Companion Pigs)
                </button>

                <div className="controls-cheat">
                  <div className="controls-cheat-title">Quick Controls</div>
                  <ul>
                    <li>
                      <strong>WASD / Arrows</strong> — Move pig (auto-gathers &amp; repairs nearby!)
                    </li>
                    <li>
                      <strong>Left-Click</strong> — Gather node, grab crate, repair house, or place trap
                    </li>
                    <li>
                      <strong>Right-Click</strong> — RTS move-to waypoint / cancel build
                    </li>
                    <li>
                      <strong>Q / E</strong> — Spin the 3D sprite-stacked camera 360°!
                    </li>
                    <li>
                      <strong>1–5</strong> Build Traps · <strong>T</strong> Tech Tree · <strong>Z/X/C</strong> Items
                    </li>
                  </ul>
                </div>
              </div>
            ) : (
              <div className="room-box">
                <div className="room-code-banner">
                  <div>
                    <div className="room-code-label">CO-OP ROOM CODE</div>
                    <div className="room-code-value">{roomCode}</div>
                  </div>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyInvite}>
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? "Copied Link!" : "Copy Invite Link"}
                  </button>
                </div>

                <div className="room-status-row">
                  <div className="room-status-pill">
                    <Link2 size={13} /> {statusText}
                  </div>
                  <button
                    type="button"
                    className="icon-btn debug-pill-btn"
                    onClick={onOpenDebug}
                    title="Open Multiplayer Diagnostics & Logs"
                  >
                    <Activity size={13} /> Debug Log
                  </button>
                </div>

                <div className="roster-list">
                  {players.map((pl) => (
                    <div key={pl.peerId} className="roster-row">
                      <SpriteStack
                        src={catalog.pigs[pl.pigId]}
                        size={28}
                        scale={2}
                        autoSpin={0.5}
                        interactive={false}
                        shadow={false}
                        outline
                        background="transparent"
                      />
                      <div className="roster-meta">
                        <div className="roster-name">
                          {pl.name} {pl.peerId === selfPeerId && "(You)"}
                          {pl.isHost && (
                            <span className="host-badge">
                              <Crown size={11} /> Host
                            </span>
                          )}
                        </div>
                        <div className="roster-sub">{PIG_PROFILES[pl.pigId].name}</div>
                      </div>
                      <span className={`ready-pill ${pl.ready ? "ready-on" : ""}`}>
                        {pl.ready ? "READY" : "PICKING..."}
                      </span>
                    </div>
                  ))}
                  {players.length < 3 && (
                    <div className="ai-fill-note">
                      Empty pig slots ({3 - players.length}) will be filled by helpful AI companion pigs!
                    </div>
                  )}
                </div>

                <div className="room-actions">
                  {isHost ? (
                    <button
                      type="button"
                      className="btn btn-accent btn-lg"
                      onClick={onStartMultiplayer}
                    >
                      <Play size={18} /> Launch Co-op Game ({players.length}{" "}
                      {players.length === 1 ? "Player" : "Players"})
                    </button>
                  ) : (
                    <button
                      type="button"
                      className={`btn btn-lg ${selfPlayer?.ready ? "btn-secondary" : "btn-accent"}`}
                      onClick={onToggleReady}
                    >
                      {selfPlayer?.ready ? "Waiting for Host to Launch..." : "Mark Ready!"}
                    </button>
                  )}
                  <button type="button" className="btn btn-ghost" onClick={onLeaveRoom}>
                    Leave Room
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
