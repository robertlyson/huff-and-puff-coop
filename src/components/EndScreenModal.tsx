import { useMemo } from "react";
import { SpriteStack } from "ply2d/react";
import { Flame, RotateCcw, Trophy } from "lucide-react";
import { HOUSE_TIERS } from "../game/config";
import type { GameState } from "../game/types";
import { getVoxelCatalog } from "../game/voxels";

interface EndScreenModalProps {
  state: GameState;
  isHost: boolean;
  onStartEndless: () => void;
  onRestart: () => void;
  onBackToLobby: () => void;
}

export function EndScreenModal({
  state,
  isHost,
  onStartEndless,
  onRestart,
  onBackToLobby,
}: EndScreenModalProps) {
  const catalog = useMemo(() => getVoxelCatalog(), []);
  const isVictory = state.phase === "victory";
  const houseCfg = HOUSE_TIERS[Math.max(0, Math.min(HOUSE_TIERS.length - 1, state.house.tier - 1))];

  return (
    <div className="modal-backdrop">
      <div className={`modal-panel end-modal ${isVictory ? "end-victory" : "end-defeat"}`}>
        <div className="end-sprite-stage">
          <SpriteStack
            src={isVictory ? catalog.houses[4] : catalog.wolfInhale}
            size={64}
            scale={2}
            autoSpin={0.7}
            interactive
            shadow
            outline
            background="transparent"
          />
        </div>

        <h2 className="end-title">
          {isVictory ? (
            <>
              <Trophy size={28} /> THE PIGS PREVAILED!
            </>
          ) : (
            "BLOWN DOWN BY THE WOLF!"
          )}
        </h2>
        <p className="end-quip">
          {isVictory
            ? "“ACHOOOO!! Fine, I’m switching to tofu salads! Enjoy your impenetrable pork castle!”"
            : "Official OSHA Report: Structural integrity insufficient against Category-4 canine asthma."}
        </p>

        <div className="end-stats-grid">
          <div className="stat-box">
            <span>Final House</span>
            <strong>
              T{state.house.tier} {houseCfg.name}
            </strong>
          </div>
          <div className="stat-box">
            <span>Waves Cleared</span>
            <strong>{state.stats.wavesCleared}</strong>
          </div>
          <div className="stat-box">
            <span>Resources Gathered</span>
            <strong>{state.stats.resourcesGathered}</strong>
          </div>
          <div className="stat-box">
            <span>Traps &amp; Turrets Built</span>
            <strong>{state.stats.structuresBuilt}</strong>
          </div>
          <div className="stat-box">
            <span>Wolf Sneezes Induced</span>
            <strong>{state.stats.wolfSneezes} 🤧</strong>
          </div>
          <div className="stat-box">
            <span>Tech Unlocked</span>
            <strong>{state.unlockedTech.length}/9</strong>
          </div>
        </div>

        <div className="end-actions">
          {isVictory && isHost && (
            <button type="button" className="btn btn-primary btn-lg" onClick={onStartEndless}>
              <Flame size={18} /> Keep Playing: Endless Mode!
            </button>
          )}
          {isHost ? (
            <button type="button" className="btn btn-accent btn-lg" onClick={onRestart}>
              <RotateCcw size={18} /> Play Again
            </button>
          ) : (
            <div className="waiting-host-note">Waiting for Host to restart or continue...</div>
          )}
          <button type="button" className="btn btn-ghost" onClick={onBackToLobby}>
            Return to Lobby
          </button>
        </div>
      </div>
    </div>
  );
}
