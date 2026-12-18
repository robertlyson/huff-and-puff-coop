import mqtt, { type MqttClient } from "mqtt";
import { joinRoom, type Room } from "@trystero-p2p/mqtt";
import type { ClientCommand, GameState, LobbyPlayer, PigId } from "../game/types";
import { netLog, type PeerTransportInfo, type RelayHealth } from "./netLog";

const APP_ID = "robertlyson/huff-and-puff-coop-v2";

const WSS_BROKERS: Array<{ url: string; label: string }> = [
  { url: "wss://broker.emqx.io:8084/mqtt", label: "EMQX WSS" },
  { url: "wss://broker.hivemq.com:8884/mqtt", label: "HiveMQ WSS" },
];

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

function makeLocalPeerId(): string {
  const arr = new Uint8Array(6);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
  return `pig_${hex}`;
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

interface PingPayload {
  sentAt: number;
  target?: string;
}

type WireEnvelope =
  | { from: string; seq: number; kind: "hello"; data: HelloPayload }
  | { from: string; seq: number; kind: "bye"; data: { reason: string } }
  | { from: string; seq: number; kind: "start"; data: StartPayload }
  | { from: string; seq: number; kind: "cmd"; data: ClientCommand }
  | { from: string; seq: number; kind: "snap"; data: GameState }
  | { from: string; seq: number; kind: "ping"; data: PingPayload }
  | { from: string; seq: number; kind: "pong"; data: PingPayload };

export interface MultiplayerCallbacks {
  onLobbyChange: (players: LobbyPlayer[], selfPeerId: string, isHost: boolean) => void;
  onGameStart: (players: LobbyPlayer[]) => void;
  onClientCommand: (peerId: string, cmd: ClientCommand) => void;
  onSnapshot: (snapshot: GameState) => void;
  onPeerDisconnected: (peerId: string) => void;
  onStatusChange: (status: string) => void;
}

function r1(n: number): number {
  return Math.round(n * 10) / 10;
}

function compactSnapshot(state: GameState): GameState {
  return {
    ...state,
    elapsed: r1(state.elapsed),
    phaseTimer: r1(state.phaseTimer),
    timeOfDay: Math.round(state.timeOfDay * 100) / 100,
    speedBoostTimer: r1(state.speedBoostTimer),
    bannerTimer: r1(state.bannerTimer),
    screenShake: r1(state.screenShake),
    pigs: state.pigs.map((p) => ({
      ...p,
      x: r1(p.x),
      y: r1(p.y),
      z: r1(p.z),
      vx: r1(p.vx),
      vy: r1(p.vy),
      yaw: Math.round(p.yaw * 100) / 100,
      wobblePhase: r1(p.wobblePhase),
      stunTimer: r1(p.stunTimer),
      gatherTimer: r1(p.gatherTimer),
      speechTimer: r1(p.speechTimer),
    })),
    wolves: state.wolves.map((w) => ({
      ...w,
      x: r1(w.x),
      y: r1(w.y),
      z: r1(w.z),
      yaw: Math.round(w.yaw * 100) / 100,
      huffAngle: Math.round(w.huffAngle * 100) / 100,
      stateTimer: r1(w.stateTimer),
      slowTimer: r1(w.slowTimer),
      stunTimer: r1(w.stunTimer),
      speechTimer: r1(w.speechTimer),
    })),
    projectiles: state.projectiles.map((pr) => ({
      ...pr,
      x: r1(pr.x),
      y: r1(pr.y),
      z: r1(pr.z),
      vx: r1(pr.vx),
      vy: r1(pr.vy),
      vz: r1(pr.vz),
      ttl: r1(pr.ttl),
    })),
    puffs: state.puffs.slice(-26).map((pf) => ({
      ...pf,
      x: r1(pf.x),
      y: r1(pf.y),
      z: r1(pf.z),
      vx: r1(pf.vx),
      vy: r1(pf.vy),
      vz: r1(pf.vz),
      age: Math.round(pf.age * 100) / 100,
    })),
    floatingTexts: state.floatingTexts.slice(-16).map((ft) => ({
      ...ft,
      x: r1(ft.x),
      y: r1(ft.y),
      z: r1(ft.z),
      age: Math.round(ft.age * 100) / 100,
    })),
  };
}

export class MultiplayerSession {
  public readonly roomCode: string;
  public readonly selfPeerId: string;
  public isHost = false;

  private callbacks: MultiplayerCallbacks;
  private selfMeta: HelloPayload;
  private peersMeta = new Map<string, HelloPayload>();
  private peerLastSeen = new Map<string, number>();
  private peerViaWss = new Set<string>();
  private peerViaRtc = new Set<string>();
  private peerRtt = new Map<string, number>();
  private peerBrokers = new Map<string, Set<string>>();
  private rtcToLogical = new Map<string, string>();

  // WSS MQTT Relay clients (firewall/VPN/NAT-proof!)
  private mqttClients: Array<{ client: MqttClient; health: RelayHealth }> = [];
  private roomTopic: string;
  private seq = 1;
  private seenKeys: string[] = [];
  private seenSet = new Set<string>();

  // Optional direct WebRTC P2P fast-path
  private rtcRoom: Room | null = null;
  private sendRtcEnv: ((env: WireEnvelope) => Promise<void>) | null = null;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private closed = false;
  private lastWssSnapMs = 0;

  constructor(
    roomCode: string,
    initialProfile: { name: string; pigId: PigId; wantsHost: boolean },
    callbacks: MultiplayerCallbacks,
  ) {
    this.roomCode = normalizeRoomCode(roomCode);
    this.selfPeerId = makeLocalPeerId();
    this.roomTopic = `huffpuff-coop/v2/${this.roomCode}/env`;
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
    this.peersMeta.set(this.selfPeerId, { ...this.selfMeta });
    this.peerLastSeen.set(this.selfPeerId, Date.now());

    netLog.updateDiagnostics({
      roomCode: this.roomCode,
      selfPeerId: this.selfPeerId,
      isHost: this.selfMeta.wantsHost,
      activeMode: "connecting",
      webrtcStatus: "Initializing optional WebRTC P2P...",
      txCount: 0,
      rxCount: 0,
      snapTxCount: 0,
      snapRxCount: 0,
      relays: WSS_BROKERS.map((b) => ({
        url: b.url,
        label: b.label,
        status: "connecting",
      })),
      peers: [],
    });

    netLog.log("info", "SESSION", `Joining room ${this.roomCode} as ${this.selfPeerId}`, {
      name: this.selfMeta.name,
      pigId: this.selfMeta.pigId,
      wantsHost: this.selfMeta.wantsHost,
      topic: this.roomTopic,
    });

    this.callbacks.onStatusChange("Connecting to WSS relays...");
    this.emitLobby();

    // 1. Start firewall-proof WSS MQTT relays immediately!
    this.connectWssRelays();

    // 2. Start optional WebRTC P2P fast-path in parallel (if blocked by NAT/VPN, WSS carries everything!)
    this.connectWebRtcFastPath().catch((err) => {
      netLog.log("warn", "WEBRTC", "Optional WebRTC init skipped; using WSS Relay", String(err));
    });

    // 3. Periodic presence heartbeat & stale peer cleanup
    this.heartbeatTimer = setInterval(() => {
      if (this.closed) return;
      this.publishEnvelope("hello", this.selfMeta, { preferWss: true });
      this.pruneStalePeers();
      this.syncDiagnostics();
    }, 3000);
  }

  private connectWssRelays(): void {
    const relaysHealth: RelayHealth[] = WSS_BROKERS.map((b) => ({
      url: b.url,
      label: b.label,
      status: "connecting",
    }));

    WSS_BROKERS.forEach((broker, idx) => {
      const health = relaysHealth[idx];
      netLog.log("info", "RELAY", `Opening ${broker.label}`, broker.url);

      const client = mqtt.connect(broker.url, {
        clientId: `hp_${this.selfPeerId}_${idx}_${Math.floor(Math.random() * 9999)}`,
        clean: true,
        connectTimeout: 8000,
        reconnectPeriod: 4000,
        keepalive: 25,
        queueQoSZero: false,
      });

      this.mqttClients.push({ client, health });

      client.on("connect", () => {
        if (this.closed) {
          client.end(true);
          return;
        }
        health.status = "open";
        health.lastError = undefined;
        netLog.log("info", "RELAY", `${broker.label} CONNECTED — subscribing to ${this.roomTopic}`);
        client.subscribe(this.roomTopic, { qos: 0 }, (err) => {
          if (err) {
            health.lastError = err.message;
            netLog.log("error", "RELAY", `${broker.label} subscribe failed`, err.message);
            return;
          }
          netLog.log("info", "RELAY", `${broker.label} subscribed cleanly`);
          this.publishEnvelope("hello", this.selfMeta, { preferWss: true });
          this.syncDiagnostics();
        });
        this.syncDiagnostics();
      });

      client.on("reconnect", () => {
        health.status = "reconnecting";
        netLog.log("warn", "RELAY", `${broker.label} reconnecting...`);
        this.syncDiagnostics();
      });

      client.on("error", (err) => {
        health.status = "error";
        health.lastError = err?.message ?? String(err);
        netLog.log("warn", "RELAY", `${broker.label} error`, health.lastError);
        this.syncDiagnostics();
      });

      client.on("close", () => {
        if (!this.closed && health.status !== "error") {
          health.status = "closed";
        }
        this.syncDiagnostics();
      });

      client.on("message", (_topic, payloadBuf) => {
        if (this.closed) return;
        try {
          const text =
            typeof payloadBuf === "string"
              ? payloadBuf
              : new TextDecoder().decode(payloadBuf);
          const env = JSON.parse(text) as WireEnvelope;
          this.handleIncomingEnvelope(env, "wss", broker.label);
        } catch (err) {
          netLog.log("warn", "RELAY", `Malformed packet on ${broker.label}`, String(err));
        }
      });
    });

    this.syncDiagnostics();
  }

  private async connectWebRtcFastPath(): Promise<void> {
    const room = joinRoom(
      {
        appId: APP_ID,
        identity: "none",
        relayConfig: {
          redundancy: 3,
          warnOnRelayFailure: false,
        },
      },
      this.roomCode,
    );
    this.rtcRoom = room;
    await room.getSelf();
    if (this.closed) {
      await room.leave();
      return;
    }

    const envAct = room.makeAction<WireEnvelope>("env");
    this.sendRtcEnv = (env) => envAct.send(env);

    envAct.onMessage((env, ctx) => {
      if (env && typeof env.from === "string") {
        this.rtcToLogical.set(ctx.peerId, env.from);
        this.peerViaRtc.add(env.from);
      }
      this.handleIncomingEnvelope(env, "webrtc", ctx.peerId);
    });

    room.onPeerJoin(({ peerId }) => {
      netLog.log("info", "WEBRTC", `Direct P2P DataChannel OPEN with ${peerId}`);
      netLog.updateDiagnostics({ webrtcStatus: "Direct WebRTC P2P connected!" });
      const helloEnv: WireEnvelope = {
        from: this.selfPeerId,
        seq: this.seq++,
        kind: "hello",
        data: this.selfMeta,
      };
      this.sendRtcEnv?.(helloEnv).catch(() => {});
      this.syncDiagnostics();
    });

    room.onPeerLeave(({ peerId }) => {
      const logical = this.rtcToLogical.get(peerId);
      if (logical) {
        this.peerViaRtc.delete(logical);
        this.rtcToLogical.delete(peerId);
      }
      netLog.log("info", "WEBRTC", `Direct P2P channel closed for ${peerId} (WSS relay remains active)`);
      this.syncDiagnostics();
    });

    room.onError((err) => {
      if (err.code === "peer-connect-failed") {
        netLog.log(
          "warn",
          "WEBRTC",
          "Direct WebRTC NAT punch failed (firewall/VPN/no TURN) — automatically using WSS Relay!",
          { code: err.code, message: err.message },
        );
        netLog.updateDiagnostics({
          webrtcStatus: "Blocked by NAT/VPN (auto-routed via WSS Relay ✓)",
        });
      } else {
        netLog.log("warn", "WEBRTC", `WebRTC notice: ${err.code}`, err.message);
        netLog.updateDiagnostics({ webrtcStatus: `Notice: ${err.code} (WSS Relay active)` });
      }
      this.syncDiagnostics();
    });

    netLog.updateDiagnostics({ webrtcStatus: "Listening (WSS Relay active in parallel)" });
  }

  private markSeen(from: string, seq: number): boolean {
    const key = `${from}:${seq}`;
    if (this.seenSet.has(key)) return false;
    this.seenSet.add(key);
    this.seenKeys.push(key);
    if (this.seenKeys.length > 500) {
      const old = this.seenKeys.shift();
      if (old) this.seenSet.delete(old);
    }
    return true;
  }

  private handleIncomingEnvelope(
    env: WireEnvelope,
    via: "wss" | "webrtc",
    sourceLabel: string,
  ): void {
    if (!env || typeof env.from !== "string" || env.from === this.selfPeerId) return;
    if (!this.markSeen(env.from, env.seq)) return;

    this.peerLastSeen.set(env.from, Date.now());
    if (via === "wss") {
      this.peerViaWss.add(env.from);
      let bset = this.peerBrokers.get(env.from);
      if (!bset) {
        bset = new Set();
        this.peerBrokers.set(env.from, bset);
      }
      bset.add(sourceLabel);
    }
    if (via === "webrtc") this.peerViaRtc.add(env.from);

    const d = netLog.diagnostics;
    netLog.updateDiagnostics({
      rxCount: d.rxCount + 1,
      snapRxCount: env.kind === "snap" ? d.snapRxCount + 1 : d.snapRxCount,
      lastRxTs: Date.now(),
    });

    switch (env.kind) {
      case "hello": {
        const isNew = !this.peersMeta.has(env.from);
        this.peersMeta.set(env.from, env.data);
        if (isNew) {
          netLog.log("info", "LOBBY", `Peer JOINED via ${via.toUpperCase()} (${sourceLabel}): ${env.data.name}`, {
            peerId: env.from,
            pigId: env.data.pigId,
          });
          // Immediately greet new peer back so they see us right away!
          this.publishEnvelope("hello", this.selfMeta, { preferWss: true });
        }
        this.emitLobby();
        this.syncDiagnostics();
        break;
      }
      case "bye": {
        if (this.peersMeta.has(env.from)) {
          const leftName = this.peersMeta.get(env.from)?.name ?? env.from;
          netLog.log("info", "LOBBY", `Peer left cleanly: ${leftName}`, env.data.reason);
          this.removePeer(env.from);
        }
        break;
      }
      case "start": {
        netLog.log("info", "LOBBY", `Received GAME START from host (${via.toUpperCase()})`, {
          players: env.data.players.length,
        });
        this.callbacks.onGameStart(env.data.players);
        break;
      }
      case "cmd": {
        netLog.log("debug", "SYNC", `RX cmd (${via}) from ${env.from}: ${env.data.type}`);
        this.callbacks.onClientCommand(env.from, env.data);
        break;
      }
      case "snap": {
        if (!this.isHost) {
          this.callbacks.onSnapshot(env.data);
        }
        break;
      }
      case "ping": {
        if (!env.data.target || env.data.target === this.selfPeerId) {
          this.publishEnvelope("pong", { sentAt: env.data.sentAt, target: env.from }, { preferWss: true });
        }
        break;
      }
      case "pong": {
        if (env.data.target === this.selfPeerId) {
          const rtt = Math.max(1, Date.now() - env.data.sentAt);
          this.peerRtt.set(env.from, rtt);
          netLog.log("info", "PING", `RTT to ${env.from} via ${via.toUpperCase()}: ${rtt} ms`);
          this.syncDiagnostics();
        }
        break;
      }
      default: {
        const _exhaustive: never = env;
        return _exhaustive;
      }
    }
  }

  private publishEnvelope<K extends WireEnvelope["kind"]>(
    kind: K,
    data: Extract<WireEnvelope, { kind: K }>["data"],
    opts?: { preferWss?: boolean },
  ): void {
    if (this.closed) return;
    const env = {
      from: this.selfPeerId,
      seq: this.seq++,
      kind,
      data,
    } as WireEnvelope;

    const hasRemotePeers = this.peersMeta.size > 1;
    const allRemoteHaveRtc =
      hasRemotePeers &&
      Array.from(this.peersMeta.keys())
        .filter((id) => id !== this.selfPeerId)
        .every((id) => this.peerViaRtc.has(id));

    // Send via WebRTC P2P if any direct peer is connected
    if (this.sendRtcEnv && this.peerViaRtc.size > 0) {
      this.sendRtcEnv(env).catch(() => {});
    }

    // Send via WSS Relay whenever:
    // - explicitly requested (hello, start, bye, ping/pong) OR
    // - not all remote peers have direct WebRTC P2P (firewall/VPN fallback!)
    const mustUseWss = Boolean(opts?.preferWss) || !allRemoteHaveRtc;
    if (mustUseWss) {
      const payload = JSON.stringify(env);
      const openClients = this.mqttClients.filter(
        ({ client, health }) => health.status === "open" && client.connected,
      );
      if (kind === "snap" && openClients.length > 1) {
        // Pick the single open broker that reaches all remote WSS peers, else send on all needed brokers
        const remoteWssPeers = Array.from(this.peersMeta.keys()).filter(
          (id) => id !== this.selfPeerId && !this.peerViaRtc.has(id),
        );
        const commonBroker = openClients.find(({ health }) =>
          remoteWssPeers.every((pid) => this.peerBrokers.get(pid)?.has(health.label)),
        );
        const targets = commonBroker ? [commonBroker] : openClients;
        for (const { client } of targets) {
          client.publish(this.roomTopic, payload, { qos: 0 });
        }
      } else {
        for (const { client } of openClients) {
          client.publish(this.roomTopic, payload, { qos: 0 });
        }
      }
    }

    const d = netLog.diagnostics;
    netLog.updateDiagnostics({
      txCount: d.txCount + 1,
      snapTxCount: kind === "snap" ? d.snapTxCount + 1 : d.snapTxCount,
    });
  }

  private pruneStalePeers(): void {
    const now = Date.now();
    for (const [peerId] of Array.from(this.peersMeta.entries())) {
      if (peerId === this.selfPeerId) continue;
      const last = this.peerLastSeen.get(peerId) ?? 0;
      if (now - last > 14000) {
        netLog.log("warn", "LOBBY", `Peer timed out after 14s: ${peerId}`);
        this.removePeer(peerId);
      }
    }
  }

  private removePeer(peerId: string): void {
    this.peersMeta.delete(peerId);
    this.peerLastSeen.delete(peerId);
    this.peerViaWss.delete(peerId);
    this.peerViaRtc.delete(peerId);
    this.peerRtt.delete(peerId);
    this.peerBrokers.delete(peerId);
    this.emitLobby();
    this.syncDiagnostics();
    this.callbacks.onPeerDisconnected(peerId);
  }

  public updateSelf(patch: Partial<Pick<HelloPayload, "name" | "pigId" | "ready">>): void {
    this.selfMeta = { ...this.selfMeta, ...patch };
    this.peersMeta.set(this.selfPeerId, { ...this.selfMeta });
    this.emitLobby();
    this.publishEnvelope("hello", this.selfMeta, { preferWss: true });
  }

  public broadcastStart(players: LobbyPlayer[]): void {
    netLog.log("info", "LOBBY", `Host launching game with ${players.length} player(s)`);
    this.publishEnvelope("start", { players }, { preferWss: true });
  }

  public sendCommand(cmd: ClientCommand): void {
    this.publishEnvelope("cmd", cmd);
  }

  public broadcastSnapshot(snap: GameState, forceNow = false): void {
    if (!this.isHost) return;
    if (this.peersMeta.size <= 1) return;

    const allRtc = Array.from(this.peersMeta.keys())
      .filter((id) => id !== this.selfPeerId)
      .every((id) => this.peerViaRtc.has(id));

    // Over WSS relay, stream compact snapshots at 20Hz (50ms) for ultra-responsive sync!
    const now = performance.now();
    if (!forceNow && !allRtc && now - this.lastWssSnapMs < 48) {
      return;
    }
    this.lastWssSnapMs = now;
    this.publishEnvelope("snap", compactSnapshot(snap));
  }

  public sendPing(): void {
    netLog.log("info", "PING", "Sending ping to all peers...");
    this.publishEnvelope("ping", { sentAt: Date.now() }, { preferWss: true });
  }

  public async leave(): Promise<void> {
    if (this.closed) return;
    this.publishEnvelope("bye", { reason: "leave" }, { preferWss: true });
    this.closed = true;

    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }

    for (const { client, health } of this.mqttClients) {
      health.status = "closed";
      try {
        client.end(true);
      } catch {
        // ignore
      }
    }
    this.mqttClients = [];

    const room = this.rtcRoom;
    this.rtcRoom = null;
    if (room) {
      try {
        await room.leave();
      } catch {
        // ignore
      }
    }

    netLog.log("info", "SESSION", `Left room ${this.roomCode}`);
    netLog.updateDiagnostics({ roomCode: null, activeMode: "idle", peers: [] });
  }

  private syncDiagnostics(): void {
    const openRelays = this.mqttClients.filter((c) => c.health.status === "open").length;
    const remoteCount = Math.max(0, this.peersMeta.size - 1);
    const hasRtc = this.peerViaRtc.size > 0;

    let activeMode: "idle" | "connecting" | "wss-relay" | "webrtc-p2p" | "hybrid" = "connecting";
    if (openRelays > 0 && hasRtc) activeMode = "hybrid";
    else if (hasRtc) activeMode = "webrtc-p2p";
    else if (openRelays > 0) activeMode = "wss-relay";

    const peers: PeerTransportInfo[] = Array.from(this.peersMeta.entries())
      .filter(([id]) => id !== this.selfPeerId)
      .map(([peerId, meta]) => ({
        peerId,
        name: meta.name,
        viaWebRtc: this.peerViaRtc.has(peerId),
        viaWssRelay: this.peerViaWss.has(peerId),
        lastSeenMs: this.peerLastSeen.get(peerId) ?? 0,
        rttMs: this.peerRtt.get(peerId),
      }));

    netLog.updateDiagnostics({
      isHost: this.isHost,
      activeMode,
      relays: this.mqttClients.map((c) => ({ ...c.health })),
      peers,
    });

    if (openRelays === 0 && !hasRtc) {
      this.callbacks.onStatusChange("Connecting to WSS relays...");
    } else if (remoteCount === 0) {
      this.callbacks.onStatusChange(
        `Room live (${openRelays}/${WSS_BROKERS.length} WSS relays open) — share invite link!`,
      );
    } else {
      const modeLabel = hasRtc ? "P2P + WSS Relay" : "WSS Relay (NAT-proof)";
      this.callbacks.onStatusChange(
        `Connected! ${remoteCount + 1} pigs in room via ${modeLabel}`,
      );
    }
  }

  private emitLobby(): void {
    const entries = Array.from(this.peersMeta.entries());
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
