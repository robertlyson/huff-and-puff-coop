import { joinRoom, type Room } from "@trystero-p2p/mqtt";
import type { ClientCommand, GameState, LobbyPlayer, PigId } from "../game/types";

const APP_ID = "robertlyson/huff-and-puff-coop-v1";

const CODE_PREFIXES = ["OINK", "PIG", "HUFF", "PUFF", "BRIK", "HAY", "HAM", "SNOUT"];
const CODE_CHARS = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";

export function generateRoomCode(): string {
  const prefix = CODE_PREFIXES[Math.floor(Math.random() * CODE_PREFIXES.length)];
  let suffix = "";
  for (let i = 0; i < 3; i++) {
    suffix += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return `${prefix}-${suffix}`;
}

export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 16);
}

interface HelloPayload {
  name: string;
  pigId: PigId;
  ready: boolean;
  wantsHost: boolean;
  joinedAt: number;
}

interface StartPayload {
  players: LobbyPlayer[];
}

export interface MultiplayerCallbacks {
  onLobbyChange: (players: LobbyPlayer[], selfPeerId: string, isHost: boolean) => void;
  onGameStart: (players: LobbyPlayer[]) => void;
  onClientCommand: (peerId: string, cmd: ClientCommand) => void;
  onSnapshot: (snapshot: GameState) => void;
  onPeerDisconnected: (peerId: string) => void;
  onStatusChange: (status: string) => void;
}

export class MultiplayerSession {
  public readonly roomCode: string;
  public selfPeerId = "";
  public isHost = false;

  private room: Room | null = null;
  private callbacks: MultiplayerCallbacks;
  private peersMeta = new Map<string, HelloPayload>();
  private selfMeta: HelloPayload;
  private sendHello: ((data: HelloPayload, opts?: { target?: string | string[] }) => Promise<void>) | null = null;
  private sendStart: ((data: StartPayload) => Promise<void>) | null = null;
  private sendCmd: ((data: ClientCommand) => Promise<void>) | null = null;
  private sendSnap: ((data: GameState) => Promise<void>) | null = null;
  private closed = false;

  constructor(
    roomCode: string,
    initialProfile: { name: string; pigId: PigId; wantsHost: boolean },
    callbacks: MultiplayerCallbacks,
  ) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.callbacks = callbacks;
    this.selfMeta = {
      name: initialProfile.name,
      pigId: initialProfile.pigId,
      ready: initialProfile.wantsHost,
      wantsHost: initialProfile.wantsHost,
      joinedAt: Date.now(),
    };
  }

  public async connect(): Promise<void> {
    this.callbacks.onStatusChange("Connecting to P2P relays...");
    const room = joinRoom(
      {
        appId: APP_ID,
        identity: "none",
        relayConfig: {
          redundancy: 4,
          warnOnRelayFailure: false,
        },
      },
      this.roomCode,
    );
    this.room = room;

    const selfInfo = await room.getSelf();
    if (this.closed) {
      await room.leave();
      return;
    }

    this.selfPeerId = selfInfo.peerId;
    this.peersMeta.set(this.selfPeerId, { ...this.selfMeta });

    const helloAct = room.makeAction<HelloPayload>("lobby_hello");
    const startAct = room.makeAction<StartPayload>("start_game");
    const cmdAct = room.makeAction<ClientCommand>("client_cmd");
    const snapAct = room.makeAction<GameState>("game_snap");

    this.sendHello = (data, opts) => helloAct.send(data, opts);
    this.sendStart = (data) => startAct.send(data);
    this.sendCmd = (data) => cmdAct.send(data);
    this.sendSnap = (data) => snapAct.send(data);

    helloAct.onMessage((payload, ctx) => {
      this.peersMeta.set(ctx.peerId, payload);
      this.emitLobby();
    });

    startAct.onMessage((payload) => {
      this.callbacks.onGameStart(payload.players);
    });

    cmdAct.onMessage((cmd, ctx) => {
      this.callbacks.onClientCommand(ctx.peerId, cmd);
    });

    snapAct.onMessage((snap) => {
      if (!this.isHost) {
        this.callbacks.onSnapshot(snap);
      }
    });

    room.onPeerJoin(({ peerId }) => {
      this.callbacks.onStatusChange(`Connected! (${this.peersMeta.size} pigs in room)`);
      this.sendHello?.(this.selfMeta, { target: peerId }).catch(() => {});
    });

    room.onPeerLeave(({ peerId }) => {
      this.peersMeta.delete(peerId);
      this.emitLobby();
      this.callbacks.onPeerDisconnected(peerId);
    });

    room.onError((err) => {
      this.callbacks.onStatusChange(`Relay notice: ${err.code}`);
    });

    this.emitLobby();
    this.callbacks.onStatusChange("Room live — share invite link with friends!");
  }

  public updateSelf(patch: Partial<Pick<HelloPayload, "name" | "pigId" | "ready">>): void {
    this.selfMeta = { ...this.selfMeta, ...patch };
    if (this.selfPeerId) {
      this.peersMeta.set(this.selfPeerId, { ...this.selfMeta });
      this.emitLobby();
      this.sendHello?.(this.selfMeta).catch(() => {});
    }
  }

  public broadcastStart(players: LobbyPlayer[]): void {
    this.sendStart?.({ players }).catch(() => {});
  }

  public sendCommand(cmd: ClientCommand): void {
    this.sendCmd?.(cmd).catch(() => {});
  }

  public broadcastSnapshot(snap: GameState): void {
    if (!this.isHost) return;
    if (this.peersMeta.size <= 1) return; // solo inside room, no network traffic needed
    this.sendSnap?.(snap).catch(() => {});
  }

  public async leave(): Promise<void> {
    this.closed = true;
    const room = this.room;
    this.room = null;
    if (room) {
      try {
        await room.leave();
      } catch {
        // ignore cleanup errors
      }
    }
  }

  private emitLobby(): void {
    const entries = Array.from(this.peersMeta.entries());
    // Deterministic host election: prefers wantsHost=true, then earliest joinedAt, then smallest peerId
    entries.sort((a, b) => {
      if (a[1].wantsHost !== b[1].wantsHost) return a[1].wantsHost ? -1 : 1;
      if (a[1].joinedAt !== b[1].joinedAt) return a[1].joinedAt - b[1].joinedAt;
      return a[0].localeCompare(b[0]);
    });

    const hostPeerId = entries[0]?.[0] ?? this.selfPeerId;
    this.isHost = hostPeerId === this.selfPeerId;

    const players: LobbyPlayer[] = entries.map(([peerId, meta]) => ({
      peerId,
      name: meta.name,
      pigId: meta.pigId,
      ready: meta.ready,
      isHost: peerId === hostPeerId,
    }));

    this.callbacks.onLobbyChange(players, this.selfPeerId, this.isHost);
  }
}
