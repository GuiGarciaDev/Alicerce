import { useEffect, useState, type ReactNode } from "react";

/** Number input that commits on blur / Enter, accepting both "1,5" and "1.5". */
export function NumberField({ value, onChange, step = 0.01, min, max, suffix, digits = 2 }: { value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string; digits?: number }) {
  const show = (x: number) => (Number.isFinite(x) ? x.toFixed(digits) : "");
  const [text, setText] = useState(show(value));
  useEffect(() => setText(show(value)), [value, digits]);
  const commit = () => {
    let n = parseFloat(text.replace(",", "."));
    if (!Number.isFinite(n)) return setText(show(value));
    if (min !== undefined) n = Math.max(min, n);
    if (max !== undefined) n = Math.min(max, n);
    if (!Number.isFinite(value) || Math.abs(n - value) > 1e-9) onChange(n);
    else setText(show(value));
  };
  return (
    <div className="field">
      <input inputMode="decimal" value={text} placeholder={Number.isFinite(value) ? undefined : "—"} step={step} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
      {suffix && <span className="field-suffix">{suffix}</span>}
    </div>
  );
}

export function TextField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <div className="field">
      <input value={text} onChange={(e) => setText(e.target.value)} onBlur={() => text.trim() && text !== value && onChange(text.trim())} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
    </div>
  );
}

export function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <label className="row">
      <span className="row-label">{label}</span>
      <span className="row-value">{children}</span>
    </label>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span className="mono-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
}

/** Minimal inline icons (24px grid, stroke-based). */
export function Icon({ name, size = 18 }: { name: string; size?: number }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  const paths: Record<string, ReactNode> = {
    select: <path {...p} d="M5 3l14 8-6 1.5L10 19z" />,
    wall: <><path {...p} d="M4 20V8h8V4h8v16z" /><path {...p} d="M4 14h16M12 8v6" /></>,
    arc: <path {...p} d="M4 19C4 10 10 5 20 5" />,
    door: <><path {...p} d="M5 20h14M7 20V6l8-2v16" /><circle cx="12.5" cy="12" r="1" fill="currentColor" /></>,
    window: <><rect {...p} x="4" y="5" width="16" height="14" rx="1.5" /><path {...p} d="M12 5v14M4 12h16" /></>,
    room: <path {...p} strokeDasharray="3 2.5" d="M4 6l7-2 9 4-2 11-12 1z" />,
    text: <path {...p} d="M5 7V5h14v2M12 5v14M9 19h6" />,
    pan: <path {...p} d="M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3" />,
    undo: <path {...p} d="M9 7L4 12l5 5M4 12h11a5 5 0 010 10h-2" transform="translate(0 -3)" />,
    redo: <path {...p} d="M15 7l5 5-5 5M20 12H9a5 5 0 000 10h2" transform="translate(0 -3)" />,
    eye: <><path {...p} d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle {...p} cx="12" cy="12" r="3" /></>,
    eyeOff: <><path {...p} d="M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3 3.9M6.6 6.6A17 17 0 002 12s3.5 7 10 7a9.7 9.7 0 005.4-1.6" /></>,
    plus: <path {...p} d="M12 5v14M5 12h14" />,
    trash: <path {...p} d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" />,
    fit: <path {...p} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />,
    file: <path {...p} d="M6 3h8l4 4v14H6zM14 3v4h4" />,
    download: <path {...p} d="M12 4v11M7 10l5 5 5-5M5 20h14" />,
    upload: <path {...p} d="M12 20V9M7 14l5-5 5 5M5 4h14" />,
    sparkle: <path {...p} d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" />,
    folder: <path {...p} d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2z" />,
    close: <path {...p} d="M6 6l12 12M18 6L6 18" />,
    chevronDown: <path {...p} d="M6 9l6 6 6-6" />,
    ruler: <path {...p} d="M3 16L16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2" />,
    more: <><circle cx="5" cy="12" r="1.6" fill="currentColor" /><circle cx="12" cy="12" r="1.6" fill="currentColor" /><circle cx="19" cy="12" r="1.6" fill="currentColor" /></>,
    pencil: <path {...p} d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4" />,
    copy: <><rect {...p} x="8" y="8" width="12" height="12" rx="2" /><path {...p} d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>{paths[name]}</svg>;
}
