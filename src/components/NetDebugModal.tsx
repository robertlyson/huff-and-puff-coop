import { useEffect, useState } from "react";
import { Activity, Check, Copy, Radio, Trash2, X } from "lucide-react";
import { netLog } from "../net/netLog";

interface NetDebugModalProps {
  onPing: () => void;
  onClose: () => void;
}

export function NetDebugModal({ onPing, onClose }: NetDebugModalProps) {
  const [, setTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [showDebugLevel, setShowDebugLevel] = useState(false);

  useEffect(() => {
    const unsub = netLog.subscribe(() => setTick((t) => t + 1));
    const timer = setInterval(() => setTick((t) => t + 1), 1000);
    return () => {
      unsub();
      clearInterval(timer);
    };
  }, []);

  const diag = netLog.diagnostics;
  const entries = netLog
    .getEntries()
    .filter((e) => showDebugLevel || e.level !== "debug")
    .slice()
    .reverse();

  const handleCopy = () => {
    navigator.clipboard.writeText(netLog.formatReport()).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel debug-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div>
            <h2 className="modal-title">
              <Activity size={20} style={{ verticalAlign: "middle", marginRight: 6 }} />
              MULTIPLAYER DIAGNOSTICS &amp; LOGS
            </h2>
            <p className="modal-subtitle">
              Dual-transport: Firewall-proof WSS Relay + automatic WebRTC P2P upgrade. Also logged
              in DevTools Console (<code>window.__HUFF_DEBUG__.report()</code>).
            </p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="debug-summary-grid">
          <div className="debug-stat">
            <span>Room / Self ID</span>
            <strong>
              {diag.roomCode ?? "Solo"} · {diag.selfPeerId || "—"}
            </strong>
          </div>
          <div className="debug-stat">
            <span>Active Transport</span>
            <strong className={`mode-badge mode-${diag.activeMode}`}>
              {diag.activeMode.toUpperCase()}
            </strong>
          </div>
          <div className="debug-stat">
            <span>Packets (TX / RX)</span>
            <strong>
              {diag.txCount} / {diag.rxCount} (Snaps: {diag.snapTxCount}/{diag.snapRxCount})
            </strong>
          </div>
          <div className="debug-stat">
            <span>WebRTC Fast-Path</span>
            <strong>{diag.webrtcStatus}</strong>
          </div>
        </div>

        {/* Relays & Peers */}
        <div className="debug-two-col">
          <div className="debug-box">
            <div className="debug-box-title">WSS Relays</div>
            {diag.relays.length === 0 ? (
              <div className="debug-empty">Not in a multiplayer room</div>
            ) : (
              diag.relays.map((r) => (
                <div key={r.url} className="debug-relay-row">
                  <span className={`relay-dot relay-${r.status}`} />
                  <span className="relay-label">{r.label}</span>
                  <span className="relay-status">{r.status.toUpperCase()}</span>
                  {r.lastError && <span className="relay-err">{r.lastError}</span>}
                </div>
              ))
            )}
          </div>

          <div className="debug-box">
            <div className="debug-box-title">Connected Friends ({diag.peers.length})</div>
            {diag.peers.length === 0 ? (
              <div className="debug-empty">Waiting for friends to open invite link...</div>
            ) : (
              diag.peers.map((p) => (
                <div key={p.peerId} className="debug-relay-row">
                  <span className="relay-dot relay-open" />
                  <span className="relay-label">
                    {p.name} ({p.peerId.slice(0, 10)})
                  </span>
                  <span className="relay-status">
                    {p.viaWebRtc ? "P2P+" : ""}
                    {p.viaWssRelay ? "WSS" : ""}
                    {p.rttMs != null ? ` · ${p.rttMs}ms` : ""}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="debug-toolbar">
          <button type="button" className="btn btn-sm btn-primary" onClick={handleCopy}>
            {copied ? <Check size={14} /> : <Copy size={14} />}
            {copied ? "Copied Full Report!" : "Copy Debug Report"}
          </button>
          <button type="button" className="btn btn-sm btn-secondary" onClick={onPing}>
            <Radio size={14} /> Test Ping
          </button>
          <label className="debug-checkbox">
            <input
              type="checkbox"
              checked={showDebugLevel}
              onChange={(e) => setShowDebugLevel(e.target.checked)}
            />
            Verbose packet logs
          </label>
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            style={{ marginLeft: "auto" }}
            onClick={() => netLog.clear()}
          >
            <Trash2 size={13} /> Clear
          </button>
        </div>

        {/* Scrolling Event Log */}
        <div className="debug-log-list">
          {entries.length === 0 ? (
            <div className="debug-empty">No events yet.</div>
          ) : (
            entries.map((e) => (
              <div key={e.id} className={`debug-log-row log-${e.level}`}>
                <span className="log-ts">{e.ts}</span>
                <span className="log-tag">[{e.tag}]</span>
                <span className="log-msg">
                  {e.message}
                  {e.detail ? ` — ${e.detail}` : ""}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
