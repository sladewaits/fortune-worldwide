import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

type FeedItem =
  | { kind: "sys"; t: number; message: string }
  | { kind: "cmd"; t: number; id: string; text: string; source: string }
  | { kind: "log"; t: number; id: string; level: string; message: string }
  | { kind: "done"; t: number; id: string; summary: string }
  | { kind: "err"; t: number; id: string; error: string };

function wsUrl() {
  const p = location.protocol === "https:" ? "wss:" : "ws:";
  return `${p}//${location.host}/ws`;
}

export function App() {
  const [connected, setConnected] = useState(false);
  const [input, setInput] = useState("");
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const wsRef = useRef<WebSocket | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const push = useCallback((item: FeedItem) => {
    setFeed((f) => [...f.slice(-200), item]);
  }, []);

  useEffect(() => {
    const connect = () => {
      const ws = new WebSocket(wsUrl());
      wsRef.current = ws;
      ws.onopen = () => setConnected(true);
      ws.onclose = () => {
        setConnected(false);
        wsRef.current = null;
        setTimeout(connect, 2200);
      };
      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as Record<string, unknown>;
          const t = Date.now();
          if (msg.type === "hello") {
            push({ kind: "sys", t, message: String(msg.message ?? "Linked.") });
            return;
          }
          if (msg.type === "command_received") {
            push({
              kind: "cmd",
              t,
              id: String(msg.id),
              text: String(msg.text),
              source: String(msg.source),
            });
            return;
          }
          if (msg.type === "log") {
            push({
              kind: "log",
              t,
              id: String(msg.id),
              level: String(msg.level),
              message: String(msg.message),
            });
            return;
          }
          if (msg.type === "task_done") {
            push({ kind: "done", t, id: String(msg.id), summary: String(msg.summary) });
            return;
          }
          if (msg.type === "task_error") {
            push({ kind: "err", t, id: String(msg.id), error: String(msg.error) });
          }
        } catch {
          /* ignore */
        }
      };
    };
    connect();
    return () => wsRef.current?.close();
  }, [push]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [feed]);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text) return;
    setInput("");
    try {
      const r = await fetch("/api/command", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, source: "local" }),
      });
      if (!r.ok) {
        const j = (await r.json().catch(() => ({}))) as { error?: string };
        push({ kind: "sys", t: Date.now(), message: j.error || `HTTP ${r.status}` });
      }
    } catch (e) {
      push({
        kind: "sys",
        t: Date.now(),
        message: e instanceof Error ? e.message : "Request failed",
      });
    }
  }, [input, push]);

  const statusDot = useMemo(
    () => (
      <span
        className="nova-dot"
        style={{
          background: connected ? "var(--success)" : "var(--warn)",
          boxShadow: connected ? "0 0 12px var(--success)" : "0 0 8px var(--warn)",
        }}
      />
    ),
    [connected]
  );

  return (
    <div className="nova-shell">
      <header className="nova-header">
        <div className="nova-brand">
          <span className="nova-mark">◈</span>
          <div>
            <h1>Nova Command</h1>
            <p className="nova-tag">Local orchestration · Mac + phone</p>
          </div>
        </div>
        <div className="nova-status">
          {statusDot}
          <span>{connected ? "Uplink" : "Reconnecting…"}</span>
        </div>
      </header>

      <main className="nova-main">
        <section className="nova-panel nova-feed" aria-label="Event stream">
          <div className="nova-panel-head">
            <span className="nova-label">Stream</span>
            <span className="nova-hint">Projects → ~/NovaProjects</span>
          </div>
          <div className="nova-feed-body" ref={scrollRef}>
            {feed.length === 0 && (
              <p className="nova-empty">
                Awaiting directives. Try: <strong>Create project Aurora notes</strong>
              </p>
            )}
            {feed.map((row, i) => (
              <div key={`${row.kind}-${i}-${row.t}`} className={`nova-row nova-row--${row.kind}`}>
                {row.kind === "sys" && <span className="nova-sys">{row.message}</span>}
                {row.kind === "cmd" && (
                  <>
                    <span className="nova-pill">{row.source}</span>
                    <span className="nova-cmd">{row.text}</span>
                  </>
                )}
                {row.kind === "log" && (
                  <>
                    <span className={`nova-level nova-level--${row.level}`}>{row.level}</span>
                    <span>{row.message}</span>
                  </>
                )}
                {row.kind === "done" && <span className="nova-done">✓ {row.summary}</span>}
                {row.kind === "err" && <span className="nova-err">✕ {row.error}</span>}
              </div>
            ))}
          </div>
        </section>

        <section className="nova-panel nova-compose" aria-label="Compose">
          <div className="nova-panel-head">
            <span className="nova-label">Directive</span>
          </div>
          <textarea
            className="nova-input"
            placeholder="Describe what you want (e.g. create project, mission text)…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                e.preventDefault();
                void send();
              }
            }}
            rows={5}
          />
          <div className="nova-actions">
            <button type="button" className="nova-btn nova-btn-primary" onClick={() => void send()}>
              Execute
            </button>
            <span className="nova-kbd">⌘↵</span>
          </div>
        </section>
      </main>

      <footer className="nova-footer">
        Phone: same Wi‑Fi → open <code className="nova-code">http://&lt;your-mac-ip&gt;:3847/m</code>
        · Server must be running (<code className="nova-code">npm run dev</code> from repo root).
      </footer>
    </div>
  );
}
