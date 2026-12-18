import { useMemo } from "react";
import { SpriteStack } from "ply2d/react";
import { CheckCircle2, Lock, X } from "lucide-react";
import { canAfford, TECH_TREE } from "../game/config";
import type { GameState, Resources, TechId } from "../game/types";
import { getVoxelCatalog } from "../game/voxels";

interface TechTreeModalProps {
  state: GameState;
  onUnlock: (techId: TechId) => void;
  onClose: () => void;
}

function formatCost(cost: Partial<Resources>): string {
  const parts: string[] = [];
  if (cost.straw) parts.push(`${cost.straw} Straw`);
  if (cost.wood) parts.push(`${cost.wood} Wood`);
  if (cost.brick) parts.push(`${cost.brick} Brick`);
  if (cost.iron) parts.push(`${cost.iron} Iron`);
  if (cost.oink) parts.push(`${cost.oink} Oink`);
  return parts.join(" · ");
}

const BRANCH_META = [
  {
    id: "economy" as const,
    title: "Porkonomics",
    subtitle: "Faster foraging, truffles & unionized passive income",
    color: "#eab308",
  },
  {
    id: "architecture" as const,
    title: "Hogwarts of Masonry",
    subtitle: "Un-huffable walls & boiling chimney artillery",
    color: "#3b82f6",
  },
  {
    id: "defense" as const,
    title: "Guerilla Porkfare",
    subtitle: "Turbo-cayenne sneezes, mega mud & hay fever",
    color: "#ef4444",
  },
];

export function TechTreeModal({ state, onUnlock, onClose }: TechTreeModalProps) {
  const catalog = useMemo(() => getVoxelCatalog(), []);

  const branchIcon = {
    economy: catalog.items.golden_truffle,
    architecture: catalog.houses[3],
    defense: catalog.structures.pepper_cannon,
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel tech-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">CO-OP PIG TECH TREE</h2>
            <p className="modal-subtitle">
              All unlocked tech applies immediately to every pig on your team! (You have{" "}
              <strong>{state.resources.oink} Oink Science</strong>)
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="tech-branch-grid">
          {BRANCH_META.map((branch) => {
            const nodes = TECH_TREE.filter((t) => t.branch === branch.id).sort(
              (a, b) => a.tier - b.tier,
            );
            return (
              <div key={branch.id} className="tech-branch-col">
                <div className="tech-branch-head" style={{ borderColor: branch.color }}>
                  <SpriteStack
                    src={branchIcon[branch.id]}
                    size={32}
                    scale={2}
                    autoSpin={0.6}
                    interactive={false}
                    shadow={false}
                    outline
                    background="transparent"
                  />
                  <div>
                    <h3 style={{ color: branch.color }}>{branch.title}</h3>
                    <p>{branch.subtitle}</p>
                  </div>
                </div>

                <div className="tech-nodes-stack">
                  {nodes.map((node) => {
                    const owned = state.unlockedTech.includes(node.id);
                    const prereqMet = !node.requires || state.unlockedTech.includes(node.requires);
                    const affordable = prereqMet && !owned && canAfford(state.resources, node.cost);

                    return (
                      <div
                        key={node.id}
                        className={`tech-card ${owned ? "tech-owned" : ""} ${!prereqMet ? "tech-locked" : ""} ${affordable ? "tech-affordable" : ""}`}
                      >
                        <div className="tech-card-top">
                          <span className="tech-tier-pill">Tier {node.tier}</span>
                          {owned && (
                            <span className="tech-status-owned">
                              <CheckCircle2 size={14} /> Researched
                            </span>
                          )}
                          {!prereqMet && (
                            <span className="tech-status-locked">
                              <Lock size={13} /> Needs Tier {node.tier - 1}
                            </span>
                          )}
                        </div>
                        <div className="tech-card-name">{node.name}</div>
                        <div className="tech-card-desc">{node.desc}</div>
                        <div className="tech-card-flavor">{node.flavor}</div>
                        {!owned && (
                          <button
                            type="button"
                            className={`btn btn-sm ${affordable ? "btn-accent" : "btn-secondary"}`}
                            disabled={!affordable}
                            onClick={() => onUnlock(node.id)}
                          >
                            Research ({formatCost(node.cost)})
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
