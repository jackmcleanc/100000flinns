import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { load } from "./lib";

const GoContext = createContext<(to: string) => void>(() => {});

export function GoProvider({ go, children }: { go: (to: string) => void; children: ReactNode }) {
  return <GoContext.Provider value={go}>{children}</GoContext.Provider>;
}

export function useGo() {
  return useContext(GoContext);
}

export function A({
  to,
  className,
  children,
  onClick,
  style,
}: {
  to: string;
  className?: string;
  children: ReactNode;
  onClick?: () => void;
  style?: React.CSSProperties;
}) {
  const go = useGo();
  return (
    <a
      href={to}
      className={className}
      style={style}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault();
        onClick?.();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

export function useLoad<T>(url: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!url) return;
    let live = true;
    setData(null);
    setError("");
    load<T>(url).then(
      (value) => {
        if (live) setData(value);
      },
      (err: unknown) => {
        if (live) setError(err instanceof Error ? err.message : "Could not load");
      },
    );
    return () => {
      live = false;
    };
  }, [url]);
  return { data, error, loading: !data && !error };
}

export function Loading({ label = "Opening the archive…" }: { label?: string }) {
  return (
    <p className="loading" role="status">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

let wikiPromise: Promise<Record<string, { u: string; s: string }>> | null = null;

export function WikiNote({ id }: { id: number }) {
  const [row, setRow] = useState<{ u: string; s: string } | null>(null);
  useEffect(() => {
    if (!wikiPromise) {
      wikiPromise = load<Record<string, { u: string; s: string }>>("/data/wiki.json").catch(() => ({}));
    }
    let live = true;
    wikiPromise.then((map) => {
      if (live) setRow(map[String(id)] || null);
    });
    return () => {
      live = false;
    };
  }, [id]);
  if (!row) return null;
  return (
    <p className="note">
      {row.s}{" "}
      <a href={row.u} target="_blank" rel="noreferrer">Read more on Wikipedia</a>
    </p>
  );
}

export function Kicker({ children }: { children: ReactNode }) {
  return <p className="kicker">{children}</p>;
}

export function Bars({
  rows,
}: {
  rows: { label: string; value: number; color?: string }[];
}) {
  const max = Math.max(1, ...rows.map((row) => row.value));
  return (
    <div className="bars">
      {rows.map((row) => (
        <div className="bar-row" key={row.label}>
          <span className="bar-label">{row.label}</span>
          <span className="bar-track">
            <span style={{ width: `${(100 * row.value) / max}%`, background: row.color || "var(--burgundy)" }} />
          </span>
          <b>{row.value.toLocaleString("en-GB")}</b>
        </div>
      ))}
    </div>
  );
}
