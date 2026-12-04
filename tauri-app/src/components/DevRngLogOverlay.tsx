import { useEffect, useRef, useState } from "react";
import type { DevRngLogEntry } from "../types";
import "./DevRngLogOverlay.css";

function formatClock(timestamp: number) {
  return new Date(timestamp).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function DevRngLogOverlay({
  entries,
  onClear,
}: {
  entries: DevRngLogEntry[];
  onClear: () => void;
}) {
  const [minimized, setMinimized] = useState(false);
  const [copied, setCopied] = useState(false);
  const messagesRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const messages = messagesRef.current;
    if (messages) messages.scrollTop = messages.scrollHeight;
  }, [entries.length]);

  async function copyLog() {
    const text = entries.length === 0
      ? "DEV RNG LOG\nNo calibration events recorded."
      : [
          "DEV RNG LOG",
          ...entries.map((entry) =>
            `[${formatClock(entry.timestamp)}] ${entry.message}${entry.detail ? ` — ${entry.detail}` : ""}`,
          ),
        ].join("\n");

    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <aside className={`dev-rng-log ${minimized ? "minimized" : ""}`} aria-label="Development RNG log">
      {minimized ? (
        <button className="dev-rng-log-expand" onClick={() => setMinimized(false)} title="Expand RNG log" aria-label="Expand RNG log">
          ←
        </button>
      ) : (
        <>
          <header className="dev-rng-log-header">
            <div>
              <span className="dev-rng-log-title">DEV RNG LOG</span>
              <small>Calibration events</small>
            </div>
            <div className="dev-rng-log-actions">
              <button onClick={() => void copyLog()} title="Copy log">{copied ? "Copied" : "Copy"}</button>
              <button onClick={onClear} title="Clear log">Clear</button>
              <button onClick={() => setMinimized(true)} title="Minimize RNG log" aria-label="Minimize RNG log">→</button>
            </div>
          </header>
          <div ref={messagesRef} className="dev-rng-log-messages" role="log" aria-live="polite">
            {entries.length === 0 ? (
              <p className="dev-rng-log-empty">Waiting for reset, timer, and encounter events…</p>
            ) : (
              entries.map((entry) => (
                <article className={`dev-rng-log-entry kind-${entry.kind}`} key={entry.id}>
                  <time>{formatClock(entry.timestamp)}</time>
                  <div>
                    <strong>{entry.message}</strong>
                    {entry.detail && <small>{entry.detail}</small>}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </aside>
  );
}
