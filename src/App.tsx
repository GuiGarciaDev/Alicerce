import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Editor2D } from "./editor2d/Editor2D";
import { Viewer3D } from "./viewer3d/Viewer3D";
import { useStore, type Layout, type Tab, type Tool } from "./store/store";
import { deleteSelection, exportPlanFile, selectAllOnLevel, setDimensionsVisible } from "./store/actions";
import { importProjectFile, newProject } from "./store/projects";
import { ProjectsDialog } from "./ui/ProjectsDialog";
import { ExamplesDialog } from "./ui/ExamplesDialog";
import { computeBudget } from "./core/costs";
import { useFormat, useT, type Locale, type MsgKey } from "./i18n";
import { Icon } from "./ui/controls";
import { BudgetPanel, LevelsPanel, MaterialsPanel, PropertiesPanel } from "./ui/Panels";

const TOOLS: { id: Tool; key: string; icon: string }[] = [
  { id: "select", key: "V", icon: "select" },
  { id: "wall", key: "W", icon: "wall" },
  { id: "arc", key: "C", icon: "arc" },
  { id: "door", key: "D", icon: "door" },
  { id: "window", key: "J", icon: "window" },
  { id: "room", key: "R", icon: "room" },
  { id: "text", key: "T", icon: "text" },
  { id: "pan", key: "H", icon: "pan" },
];

const TABS: Tab[] = ["properties", "levels", "budget", "materials"];

export function App() {
  const t = useT();
  const fmt = useFormat();
  const s = useStore();
  const level = s.plan.levels.find((l) => l.id === s.activeLevelId) ?? s.plan.levels[0];
  const total = useMemo(() => computeBudget(s.plan).total, [s.plan]);
  // Phones: the side panel is a bottom sheet. Only the user opens it, so selecting never covers the plan.
  const [sheetOpen, setSheetOpen] = useState(false);
  const sheet = useSheetDrag(sheetOpen, setSheetOpen);

  useEffect(() => {
    document.documentElement.lang = s.locale;
  }, [s.locale]);

  // A field being edited saves when the focus leaves it. Clicking the plan or the 3D view changes the
  // selection right away, which would remove the field before it blurs, so blur it first.
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA") && !el.contains(e.target as Node)) el.blur();
    };
    window.addEventListener("pointerdown", down, true);
    return () => window.removeEventListener("pointerdown", down, true);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA")) return;
      const st = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); return e.shiftKey ? st.redo() : st.undo(); }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); return st.redo(); }
      if (mod && e.key.toLowerCase() === "o") { e.preventDefault(); return st.setProjectsOpen(true); }
      if (mod && e.key.toLowerCase() === "a") { e.preventDefault(); st.setTool("select"); return selectAllOnLevel(); }
      if (mod) return;
      if ((e.key === "Delete" || e.key === "Backspace") && st.selection.length) { e.preventDefault(); return deleteSelection(); }
      const tool = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase());
      if (tool) st.setTool(tool.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);


  return (
    <div className="app">
      <header className="header">
        <div className="brand">
          <span className="brand-mark" aria-hidden><svg viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="10" fill="var(--neutral-12)" /><path d="M8 8h16v16H8z M8 16h9 M17 16v8" fill="none" stroke="var(--neutral-1)" strokeWidth="2.4" /></svg></span>
          <div className="brand-text">
            <input className="plan-name" value={s.plan.name} onChange={(e) => s.apply((d) => { d.name = e.target.value; }, { transient: true })} aria-label="Plan name" />
            <span className="mono-label">{t("app.tagline")}</span>
          </div>
        </div>

        <div className="segmented" role="tablist">
          {(["2d", "split", "3d"] as Layout[]).map((l) => (
            <button key={l} className={`${s.layout === l ? "is-on" : ""} layout-${l}`} onClick={() => s.setLayout(l)}>{t(`layout.${l}` as MsgKey)}</button>
          ))}
        </div>

        <div className="header-actions">
          <button className="icon-btn" title={`${t("action.undo")} (Ctrl+Z)`} disabled={!s.past.length} onClick={s.undo}><Icon name="undo" /></button>
          <button className="icon-btn" title={`${t("action.redo")} (Ctrl+Y)`} disabled={!s.future.length} onClick={s.redo}><Icon name="redo" /></button>
          <span className="divider" />
          <button className="btn btn-outline btn-sm" onClick={() => s.setProjectsOpen(true)} title={t("projects.button")}><Icon name="folder" size={16} /><span className="btn-label">{t("projects.button")}</span></button>
          <div className="header-secondary">
            <button className="btn btn-ghost btn-sm" onClick={newProject} title={t("action.new")}><Icon name="file" size={16} /><span className="btn-label">{t("action.new")}</span></button>
            <button className="btn btn-ghost btn-sm" onClick={() => s.setExamplesOpen(true)} title={t("action.example")}><Icon name="sparkle" size={16} /><span className="btn-label">{t("action.example")}</span></button>
            <button className="btn btn-ghost btn-sm" onClick={importProjectFile} title={t("action.import")}><Icon name="upload" size={16} /><span className="btn-label">{t("action.import")}</span></button>
            <button className="btn btn-ghost btn-sm" onClick={exportPlanFile} title={t("action.export")}><Icon name="download" size={16} /><span className="btn-label">{t("action.export")}</span></button>
            <div className="field field-compact">
              <select aria-label={t("lang.label")} value={s.locale} onChange={(e) => s.setLocale(e.target.value as Locale)}>
                <option value="pt-BR">PT-BR</option>
                <option value="en-US">EN-US</option>
              </select>
            </div>
          </div>
          <HeaderMore />
        </div>
      </header>

      <div className="workspace">
        <nav className="toolrail" aria-label="Tools">
          {TOOLS.map((tool) => (
            <button key={tool.id} className={`tool ${s.tool === tool.id ? "is-on" : ""}`} onClick={() => s.setTool(tool.id)} title={`${t(`tool.${tool.id}` as MsgKey)} (${tool.key})`}>
              <Icon name={tool.icon} size={20} />
              <span className="tool-key">{tool.key}</span>
            </button>
          ))}
          <span className="rail-gap" />
          <button className="tool" onClick={s.requestFit} title={t("action.fitView")}><Icon name="fit" size={20} /></button>
        </nav>

        <main className={`views layout-${s.layout}`}>
          {s.layout !== "3d" && (
            <section className="view-card">
              <div className="view-bar">
                <span className="chip chip-dark">{level.name}</span>
                <span className="view-hint">{t(`hint.${s.tool}` as MsgKey)}</span>
                <button
                  className={`view-toggle ${s.plan.settings.showDimensions !== false ? "is-on" : ""}`}
                  onClick={() => setDimensionsVisible(s.plan.settings.showDimensions === false)}
                  title={t(s.plan.settings.showDimensions === false ? "dim.showAll" : "dim.hideAll")}
                  aria-pressed={s.plan.settings.showDimensions !== false}
                >
                  <Icon name="ruler" size={16} /><span>{t("dim.toggle")}</span>
                </button>
              </div>
              <Editor2D />
            </section>
          )}
          {s.layout !== "2d" && (
            <section className="view-card">
              <Viewer3D />
            </section>
          )}
        </main>

        <Toast />
        <ProjectsDialog />
        <ExamplesDialog />
        <aside ref={sheet.ref} className={`sidebar ${sheetOpen || sheet.dragging ? "is-open" : ""} ${sheet.dragging ? "is-dragging" : ""}`} style={sheet.style}>
          <div className="sheet-top">
            <button className="sheet-handle" {...sheet.handleProps} aria-label={t(sheetOpen ? "sheet.collapse" : "sheet.expand")} aria-expanded={sheetOpen}><span /></button>
            {sheetOpen && <button className="icon-btn sheet-close" onClick={() => sheet.close()} aria-label={t("sheet.collapse")}><Icon name="chevronDown" size={18} /></button>}
          </div>
          <div className="tabs">
            {TABS.map((tab) => (
              <button key={tab} className={s.tab === tab ? "is-on" : ""} onClick={() => { s.setTab(tab); setSheetOpen(true); }}>{t(`tab.${tab}` as MsgKey)}</button>
            ))}
          </div>
          <div className="sidebar-body">
            {s.tab === "properties" && <PropertiesPanel />}
            {s.tab === "levels" && <LevelsPanel />}
            {s.tab === "budget" && <BudgetPanel />}
            {s.tab === "materials" && <MaterialsPanel />}
          </div>
          <button className="sidebar-total" onClick={() => { s.setTab("budget"); setSheetOpen(true); }}>
            <span className="mono-label">{t("budget.total")}</span>
            <span>{fmt.money(total)}</span>
          </button>
        </aside>
      </div>
    </div>
  );
}

/**
 * Phones: the side panel is a bottom sheet. Drag the handle to resize it (it snaps to closed,
 * half or tall), tap the handle to open or close it.
 */
function useSheetDrag(open: boolean, setOpen: (v: boolean) => void) {
  const ref = useRef<HTMLElement>(null);
  const drag = useRef<{ y0: number; h0: number; moved: boolean } | null>(null);
  const [height, setHeight] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const peek = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--sheet-peek")) || 84;
  const snaps = () => [peek(), Math.round(window.innerHeight * 0.5), Math.round(window.innerHeight * 0.86)];

  const close = () => { setOpen(false); setHeight(null); };
  const handleProps = {
    onPointerDown: (e: React.PointerEvent) => {
      if (!ref.current) return;
      try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* ignore */ }
      const h0 = ref.current.getBoundingClientRect().height;
      drag.current = { y0: e.clientY, h0, moved: false };
      setHeight(h0);
      setDragging(true);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dy = e.clientY - d.y0;
      if (Math.abs(dy) > 4) d.moved = true;
      setHeight(Math.max(peek(), Math.min(window.innerHeight * 0.92, d.h0 - dy)));
    },
    onPointerUp: () => {
      const d = drag.current;
      drag.current = null;
      setDragging(false);
      if (!d) return;
      if (!d.moved) {
        if (open) close();
        else { setOpen(true); setHeight(null); }
        return;
      }
      const h = height ?? d.h0;
      const target = snaps().reduce((best, x) => (Math.abs(x - h) < Math.abs(best - h) ? x : best));
      if (target <= peek()) close();
      else { setOpen(true); setHeight(target); }
    },
    onPointerCancel: () => { drag.current = null; setDragging(false); },
    // Keyboard users: Enter / Space toggles.
    onClick: (e: React.MouseEvent) => { if (e.detail === 0) (open ? close() : setOpen(true)); },
  };
  const style = (height && (open || dragging) ? { "--sheet-h": `${height}px` } : undefined) as CSSProperties | undefined;
  return { ref, dragging, handleProps, style, close };
}

/** Phones: file and language actions in a menu, so the header fits. */
function HeaderMore() {
  const t = useT();
  const s = useStore();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [open]);
  const run = (fn: () => unknown) => () => { setOpen(false); fn(); };
  return (
    <div className="header-more" ref={ref}>
      <button className="icon-btn" aria-label={t("menu.more")} aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="more" /></button>
      {open && (
        <div className="ctx-menu header-menu" role="menu">
          <button role="menuitem" className="ctx-item ctx-item-icon" onClick={run(newProject)}><Icon name="file" size={16} />{t("action.new")}</button>
          <button role="menuitem" className="ctx-item ctx-item-icon" onClick={run(() => useStore.getState().setExamplesOpen(true))}><Icon name="sparkle" size={16} />{t("action.example")}</button>
          <button role="menuitem" className="ctx-item ctx-item-icon" onClick={run(importProjectFile)}><Icon name="upload" size={16} />{t("action.import")}</button>
          <button role="menuitem" className="ctx-item ctx-item-icon" onClick={run(exportPlanFile)}><Icon name="download" size={16} />{t("action.export")}</button>
          <div className="ctx-sep" />
          <div className="header-menu-lang">
            {(["pt-BR", "en-US"] as Locale[]).map((l) => (
              <button key={l} className={`ctx-item ${s.locale === l ? "is-on" : ""}`} onClick={run(() => s.setLocale(l))}>{l.toUpperCase()}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Short-lived message (e.g. why rooms couldn't be merged). */
function Toast() {
  const notice = useStore((s) => s.notice);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!notice) return;
    setVisible(true);
    const id = setTimeout(() => setVisible(false), 3500);
    return () => clearTimeout(id);
  }, [notice]);
  if (!notice || !visible) return null;
  return <div className="toast" role="status">{notice.text}</div>;
}
