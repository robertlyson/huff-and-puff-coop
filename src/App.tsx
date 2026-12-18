import { useCallback, useEffect, useRef, useState } from "react";
import { createLoop } from "ply2d/scene";
import { EndScreenModal } from "./components/EndScreenModal";
import { GameCanvas } from "./components/GameCanvas";
import { GameHUD } from "./components/GameHUD";
import { LobbyScreen } from "./components/LobbyScreen";
import { NetDebugModal } from "./components/NetDebugModal";
import { TechTreeModal } from "./components/TechTreeModal";
import { soundEngine } from "./game/audio";
import { STRUCTURE_LIST } from "./game/config";
import {
  applyClientCommand,
  applyLocalPredictionCommand,
  createInitialGameState,
  createRemoteTargetMap,
  reconcileClientSnapshot,
  serializeSnapshot,
  setPeerDisconnected,
  stepClientSimulation,
  stepGame,
} from "./game/engine";
import type {
  ClientCommand,
  GameState,
  LobbyPlayer,
  PigId,
  StructureType,
} from "./game/types";
import {
  generateRoomCode,
  MultiplayerSession,
  normalizeRoomCode,
} from "./net/multiplayer";

const DEFAULT_NAMES = [
  "Sir Snout",
  "Hamlet",
  "Porkchop",
  "TruffleKing",
  "Oinkinstein",
  "BrickBoss",
];

function getInitialRoomFromUrl(): string {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("room");
  return raw ? normalizeRoomCode(raw) : "";
}

export function App() {
  const [screen, setScreen] = useState<"lobby" | "playing">("lobby");
  const [playerName, setPlayerName] = useState<string>(
    () => DEFAULT_NAMES[Math.floor(Math.random() * DEFAULT_NAMES.length)],
  );
  const [selectedPig, setSelectedPig] = useState<PigId>("strawington");

  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [statusText, setStatusText] = useState<string>("Ready");
  const [lobbyPlayers, setLobbyPlayers] = useState<LobbyPlayer[]>([]);
  const [selfPeerId, setSelfPeerId] = useState<string>("local_solo");
  const [isHost, setIsHost] = useState<boolean>(true);
  const [initialJoinCode] = useState<string>(() => getInitialRoomFromUrl());

  const [buildMode, setBuildMode] = useState<StructureType | null>(null);
  const [techOpen, setTechOpen] = useState<boolean>(false);
  const [debugOpen, setDebugOpen] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);

  const sessionRef = useRef<MultiplayerSession | null>(null);
  const lobbyPlayersRef = useRef<LobbyPlayer[]>([]);
  lobbyPlayersRef.current = lobbyPlayers;
  const isHostRef = useRef<boolean>(true);
  isHostRef.current = isHost;
  const selfPeerIdRef = useRef<string>("local_solo");
  selfPeerIdRef.current = selfPeerId;

  const stateRef = useRef<GameState>(
    createInitialGameState([
      { peerId: "local_solo", name: "Sir Snout", pigId: "strawington", ready: true, isHost: true },
    ]),
  );
  const [hudState, setHudState] = useState<GameState>(stateRef.current);
  const camYawRef = useRef<number>(0.28);
  const lastSnapTickRef = useRef<number>(0);
  const remoteTargetsRef = useRef(createRemoteTargetMap());

  const startGameWithRoster = useCallback((players: LobbyPlayer[]) => {
    const initial = createInitialGameState(players);
    stateRef.current = initial;
    setHudState(initial);
    setBuildMode(null);
    setTechOpen(false);
    setScreen("playing");
    soundEngine.play("oink");
  }, []);

  const connectRoom = useCallback(
    async (code: string, wantsHost: boolean) => {
      if (sessionRef.current) {
        await sessionRef.current.leave();
        sessionRef.current = null;
      }
      const norm = normalizeRoomCode(code);
      setRoomCode(norm);
      // Update URL cleanly without reloading so friends can copy address bar too
      if (typeof window !== "undefined") {
        const url = new URL(window.location.href);
        url.searchParams.set("room", norm);
        window.history.replaceState({}, "", url.toString());
      }

      const session = new MultiplayerSession(
        norm,
        { name: playerName.trim() || "Little Pig", pigId: selectedPig, wantsHost },
        {
          onLobbyChange: (players, myId, hostFlag) => {
            setLobbyPlayers(players);
            setSelfPeerId(myId);
            setIsHost(hostFlag);
          },
          onGameStart: (players) => {
            startGameWithRoster(players);
          },
          onClientCommand: (peerId, cmd) => {
            if (isHostRef.current) {
              applyClientCommand(stateRef.current, peerId, cmd, lobbyPlayersRef.current);
              // Immediately flush snapshot on discrete actions so friend gets 1-RTT confirmation!
              if (cmd.type !== "move_input") {
                sessionRef.current?.broadcastSnapshot(serializeSnapshot(stateRef.current), true);
              }
            }
          },
          onSnapshot: (snap) => {
            if (!isHostRef.current) {
              // Play any new SFX from snapshot
              if (snap.tick !== lastSnapTickRef.current) {
                lastSnapTickRef.current = snap.tick;
                for (const ev of snap.sfxQueue) {
                  soundEngine.play(ev);
                }
              }
              stateRef.current = reconcileClientSnapshot(
                stateRef.current,
                snap,
                selfPeerIdRef.current,
                remoteTargetsRef.current,
              );
            }
          },
          onPeerDisconnected: (peerId) => {
            if (isHostRef.current) {
              setPeerDisconnected(stateRef.current, peerId);
            }
          },
          onStatusChange: (status) => {
            setStatusText(status);
          },
        },
      );
      sessionRef.current = session;
      await session.connect();
    },
    [playerName, selectedPig, startGameWithRoster],
  );

  // Auto-join if opened from an invite link (?room=OINK-XYZ)
  const autoJoinedRef = useRef(false);
  useEffect(() => {
    if (initialJoinCode && !autoJoinedRef.current) {
      autoJoinedRef.current = true;
      connectRoom(initialJoinCode, false).catch(() => {});
    }
  }, [initialJoinCode, connectRoom]);

  // Cleanup multiplayer room on unmount
  useEffect(() => {
    return () => {
      sessionRef.current?.leave().catch(() => {});
    };
  }, []);

  // Simulation loop:
  // - Host runs authoritative 60Hz sim + 20Hz compact snapshot broadcast
  // - Client runs 60Hz local pig prediction + smooth remote interpolation (0ms perceived input lag!)
  useEffect(() => {
    if (screen !== "playing") return;
    let hudAccum = 0;
    let netAccum = 0;

    const loop = createLoop(
      (dt) => {
        if (isHostRef.current) {
          stepGame(stateRef.current, dt);
          for (const ev of stateRef.current.sfxQueue) {
            soundEngine.play(ev);
          }
          netAccum += dt;
          if (netAccum >= 1 / 20) {
            netAccum = 0;
            sessionRef.current?.broadcastSnapshot(serializeSnapshot(stateRef.current));
          }
        } else {
          stepClientSimulation(
            stateRef.current,
            selfPeerIdRef.current,
            dt,
            remoteTargetsRef.current,
          );
        }
        hudAccum += dt;
        if (hudAccum >= 0.14) {
          hudAccum = 0;
          setHudState({ ...stateRef.current });
        }
      },
      () => {},
    );
    loop.start();
    return () => loop.stop();
  }, [screen]);

  // Global game hotkeys (1-5 Build, T Tech Tree, Z/X/C/V Items, G Emote)
  const handleCommand = useCallback((cmd: ClientCommand) => {
    if (isHostRef.current) {
      applyClientCommand(stateRef.current, selfPeerIdRef.current, cmd, lobbyPlayersRef.current);
      if (cmd.type !== "move_input") {
        setHudState({ ...stateRef.current });
        sessionRef.current?.broadcastSnapshot(serializeSnapshot(stateRef.current), true);
      }
    } else {
      // Instant 0ms local prediction on client before packet even hits the wire!
      applyLocalPredictionCommand(stateRef.current, selfPeerIdRef.current, cmd);
      sessionRef.current?.sendCommand(cmd);
    }
  }, []);

  useEffect(() => {
    if (screen !== "playing") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === "KeyT") {
        setTechOpen((v) => !v);
        return;
      }
      if (e.code === "Escape") {
        setTechOpen(false);
        setBuildMode(null);
        return;
      }
      if (e.code === "KeyG") {
        handleCommand({ type: "emote", text: "OINK! 🐷" });
        return;
      }
      const digitMap: Record<string, number> = {
        Digit1: 0,
        Digit2: 1,
        Digit3: 2,
        Digit4: 3,
        Digit5: 4,
      };
      if (e.code in digitMap) {
        const sType = STRUCTURE_LIST[digitMap[e.code]];
        setBuildMode((prev) => (prev === sType ? null : sType));
        return;
      }
      const itemMap: Record<string, number> = {
        KeyZ: 0,
        KeyX: 1,
        KeyC: 2,
        KeyV: 3,
      };
      if (e.code in itemMap) {
        handleCommand({ type: "use_item", slotIndex: itemMap[e.code] });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screen, handleCommand]);

  const handleChangeName = (name: string) => {
    setPlayerName(name);
    sessionRef.current?.updateSelf({ name: name.trim() || "Little Pig" });
  };

  const handleSelectPig = (pig: PigId) => {
    setSelectedPig(pig);
    sessionRef.current?.updateSelf({ pigId: pig });
  };

  const handlePlaySolo = () => {
    setIsHost(true);
    setSelfPeerId("local_solo");
    setRoomCode(null);
    const soloRoster: LobbyPlayer[] = [
      {
        peerId: "local_solo",
        name: playerName.trim() || "Little Pig",
        pigId: selectedPig,
        ready: true,
        isHost: true,
      },
    ];
    setLobbyPlayers(soloRoster);
    startGameWithRoster(soloRoster);
  };

  const handleCreateRoom = () => {
    const code = generateRoomCode();
    connectRoom(code, true).catch(() => {});
  };

  const handleJoinRoom = (code: string) => {
    connectRoom(code, false).catch(() => {});
  };

  const handleLeaveRoom = async () => {
    await sessionRef.current?.leave();
    sessionRef.current = null;
    setRoomCode(null);
    setLobbyPlayers([]);
    setIsHost(true);
    setSelfPeerId("local_solo");
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("room");
      window.history.replaceState({}, "", url.toString());
    }
  };

  const handleToggleReady = () => {
    const me = lobbyPlayers.find((p) => p.peerId === selfPeerId);
    sessionRef.current?.updateSelf({ ready: !me?.ready });
  };

  const handleStartMultiplayer = () => {
    const players = lobbyPlayersRef.current;
    sessionRef.current?.broadcastStart(players);
    startGameWithRoster(players);
  };

  const handleToggleMute = () => {
    const next = !muted;
    soundEngine.muted = next;
    setMuted(next);
  };

  const handleBackToLobby = () => {
    setScreen("lobby");
    setBuildMode(null);
    setTechOpen(false);
  };

  if (screen === "lobby") {
    return (
      <>
        <LobbyScreen
          playerName={playerName}
          onChangeName={handleChangeName}
          selectedPig={selectedPig}
          onSelectPig={handleSelectPig}
          roomCode={roomCode}
          statusText={statusText}
          players={lobbyPlayers}
          selfPeerId={selfPeerId}
          isHost={isHost}
          initialJoinCode={initialJoinCode}
          onPlaySolo={handlePlaySolo}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={handleLeaveRoom}
          onToggleReady={handleToggleReady}
          onStartMultiplayer={handleStartMultiplayer}
          onOpenDebug={() => setDebugOpen(true)}
        />
        {debugOpen && (
          <NetDebugModal
            onPing={() => sessionRef.current?.sendPing()}
            onClose={() => setDebugOpen(false)}
          />
        )}
      </>
    );
  }

  return (
    <div className="game-root">
      <GameCanvas
        stateRef={stateRef}
        localPeerId={selfPeerId}
        buildMode={buildMode}
        onCancelBuild={() => setBuildMode(null)}
        onCommand={handleCommand}
        camYawRef={camYawRef}
      />

      <GameHUD
        state={hudState}
        roomCode={roomCode}
        buildMode={buildMode}
        onSelectBuild={setBuildMode}
        onOpenTech={() => setTechOpen(true)}
        onCommand={handleCommand}
        onRotateCamera={(delta) => {
          camYawRef.current += delta;
        }}
        muted={muted}
        onToggleMute={handleToggleMute}
        onOpenDebug={() => setDebugOpen(true)}
      />

      {techOpen && (
        <TechTreeModal
          state={hudState}
          onUnlock={(techId) => handleCommand({ type: "unlock_tech", techId })}
          onClose={() => setTechOpen(false)}
        />
      )}

      {debugOpen && (
        <NetDebugModal
          onPing={() => sessionRef.current?.sendPing()}
          onClose={() => setDebugOpen(false)}
        />
      )}

      {(hudState.phase === "victory" || hudState.phase === "defeat") && (
        <EndScreenModal
          state={hudState}
          isHost={isHost}
          onStartEndless={() => handleCommand({ type: "start_endless" })}
          onRestart={() => handleCommand({ type: "restart_game" })}
          onBackToLobby={handleBackToLobby}
        />
      )}
    </div>
  );
}

export default App;
