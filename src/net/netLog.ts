export type NetLogLevel = "info" | "warn" | "error" | "debug";

export interface NetLogEntry {
  id: number;
  ts: string;
  elapsedMs: number;
  level: NetLogLevel;
  tag: string;
  message: string;
  detail?: string;
}

export interface RelayHealth {
  url: string;
  label: string;
  status: "connecting" | "open" | "reconnecting" | "error" | "closed";
  lastError?: string;
}

export interface PeerTransportInfo {
  peerId: string;
  name: string;
  viaWebRtc: boolean;
  viaWssRelay: boolean;
  lastSeenMs: number;
  rttMs?: number;
}

export interface NetDiagnostics {
  roomCode: string | null;
  selfPeerId: string;
  isHost: boolean;
  activeMode: "idle" | "connecting" | "wss-relay" | "webrtc-p2p" | "hybrid";
  relays: RelayHealth[];
  peers: PeerTransportInfo[];
  webrtcStatus: string;
  txCount: number;
  rxCount: number;
  snapTxCount: number;
  snapRxCount: number;
  errorCount: number;
  lastRxTs: number | null;
}

const MAX_LOGS = 200;

class NetLogger {
  private entries: NetLogEntry[] = [];
  private seq = 1;
  private startMs = Date.now();
  private listeners = new Set<() => void>();
  public diagnostics: NetDiagnostics = {
    roomCode: null,
    selfPeerId: "",
    isHost: false,
    activeMode: "idle",
    relays: [],
    peers: [],
    webrtcStatus: "Not started",
    txCount: 0,
    rxCount: 0,
    snapTxCount: 0,
    snapRxCount: 0,
    errorCount: 0,
    lastRxTs: null,
  };

  public log(level: NetLogLevel, tag: string, message: string, detail?: unknown): void {
    const now = new Date();
    const ts = now.toISOString().slice(11, 23);
    let detailStr: string | undefined;
    if (detail !== undefined) {
      try {
        detailStr = typeof detail === "string" ? detail : JSON.stringify(detail);
      } catch {
        detailStr = String(detail);
      }
    }

    const entry: NetLogEntry = {
      id: this.seq++,
      ts,
      elapsedMs: Date.now() - this.startMs,
      level,
      tag,
      message,
      detail: detailStr,
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_LOGS) {
      this.entries.shift();
    }
    if (level === "error") {
      this.diagnostics.errorCount += 1;
    }

    const prefix = `[HuffPuff/MP ${ts}] [${tag}]`;
    if (level === "error") {
      console.error(prefix, message, detail ?? "");
    } else if (level === "warn") {
      console.warn(prefix, message, detail ?? "");
    } else if (level === "debug") {
      console.debug(prefix, message, detail ?? "");
    } else {
      console.info(prefix, message, detail ?? "");
    }

    this.exposeGlobal();
    this.notify();
  }

  public updateDiagnostics(patch: Partial<NetDiagnostics>): void {
    this.diagnostics = { ...this.diagnostics, ...patch };
    this.exposeGlobal();
    this.notify();
  }

  public getEntries(): readonly NetLogEntry[] {
    return this.entries;
  }

  public clear(): void {
    this.entries = [];
    this.diagnostics = { ...this.diagnostics, errorCount: 0 };
    this.notify();
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  public formatReport(): string {
    const d = this.diagnostics;
    const lines: string[] = [
      "=== HUFF & PUFF CO-OP NETWORK DIAGNOSTIC REPORT ===",
      `Timestamp: ${new Date().toISOString()}`,
      `URL: ${typeof window !== "undefined" ? window.location.href : "n/a"}`,
      `UserAgent: ${typeof navigator !== "undefined" ? navigator.userAgent : "n/a"}`,
      `Online: ${typeof navigator !== "undefined" ? String(navigator.onLine) : "n/a"}`,
      `Room: ${d.roomCode ?? "none"} | SelfPeer: ${d.selfPeerId || "none"} | IsHost: ${d.isHost}`,
      `Transport Mode: ${d.activeMode} | WebRTC: ${d.webrtcStatus}`,
      `Counters: tx=${d.txCount} rx=${d.rxCount} snapTx=${d.snapTxCount} snapRx=${d.snapRxCount} errors=${d.errorCount}`,
      "",
      "--- WSS Relays ---",
      ...d.relays.map(
        (r) => `  [${r.status.toUpperCase()}] ${r.label} (${r.url})${r.lastError ? ` err=${r.lastError}` : ""}`,
      ),
      "",
      "--- Connected Peers ---",
      ...(d.peers.length > 0
        ? d.peers.map(
            (p) =>
              `  ${p.peerId} (${p.name}) p2p=${p.viaWebRtc} wss=${p.viaWssRelay}${p.rttMs != null ? ` rtt=${p.rttMs}ms` : ""}`,
          )
        : ["  (none)"]),
      "",
      "--- Recent Events ---",
      ...this.entries.map(
        (e) =>
          `${e.ts} [${e.level.toUpperCase()}] [${e.tag}] ${e.message}${e.detail ? ` | ${e.detail}` : ""}`,
      ),
    ];
    return lines.join("\n");
  }

  private exposeGlobal(): void {
    if (typeof window !== "undefined") {
      (window as unknown as Record<string, unknown>).__HUFF_DEBUG__ = {
        diagnostics: this.diagnostics,
        entries: this.entries,
        report: () => this.formatReport(),
      };
    }
  }

  private notify(): void {
    for (const fn of this.listeners) {
      fn();
    }
  }
}

export const netLog = new NetLogger();
