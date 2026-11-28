import { useEffect, useMemo, useRef, useState } from "react";
import { useStore } from "../store/store";
import { duplicateProject, importProjectFile, listProjects, newProject, openProject, removeProject, renameProject } from "../store/projects";
import type { ProjectMeta } from "../store/projectsDb";
import { useFormat, useT } from "../i18n";
import { Icon } from "./controls";

function useRelativeTime() {
  const locale = useStore((s) => s.locale);
  const rtf = useMemo(() => new Intl.RelativeTimeFormat(locale, { numeric: "auto" }), [locale]);
  return (ts: number) => {
    const sec = Math.round((ts - Date.now()) / 1000);
    const abs = Math.abs(sec);
    if (abs < 45) return rtf.format(0, "second");
    if (abs < 3600) return rtf.format(Math.round(sec / 60), "minute");
    if (abs < 86400) return rtf.format(Math.round(sec / 3600), "hour");
    if (abs < 86400 * 30) return rtf.format(Math.round(sec / 86400), "day");
    return new Date(ts).toLocaleDateString(locale);
  };
}

export function ProjectsDialog() {
  const t = useT();
  const fmt = useFormat();
  const ago = useRelativeTime();
  const open = useStore((s) => s.projectsOpen);
  const setOpen = useStore((s) => s.setProjectsOpen);
  const version = useStore((s) => s.projectsVersion);
  const currentId = useStore((s) => s.projectId);
  const [items, setItems] = useState<ProjectMeta[] | null>(null);
  const [query, setQuery] = useState("");
  const [renaming, setRenaming] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    listProjects().then((list) => alive && setItems(list)).catch(() => alive && setItems([]));
    return () => { alive = false; };
  }, [open, version]);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setConfirmDelete(null);
    setRenaming(null);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", key);
    setTimeout(() => searchRef.current?.focus(), 0);
    return () => window.removeEventListener("keydown", key);
  }, [open, setOpen]);

  if (!open) return null;

  const filtered = (items ?? []).filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
  const close = () => setOpen(false);
  const act = (fn: () => Promise<unknown>, closeAfter = true) => async () => {
    await fn();
    if (closeAfter) close();
  };

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="projects-title">
        <div className="dialog-head">
          <div>
            <h2 id="projects-title">{t("projects.title")}</h2>
            <span className="mono-label">{items ? t("projects.count").replace("{n}", String(items.length)) : "…"}</span>
          </div>
          <button className="icon-btn" onClick={close} aria-label={t("projects.close")}><Icon name="close" /></button>
        </div>

        <div className="dialog-toolbar">
          <div className="field search">
            <input ref={searchRef} value={query} placeholder={t("projects.search")} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <button className="btn btn-solid btn-sm" onClick={act(newProject)}><Icon name="plus" size={16} />{t("action.new")}</button>
          <button className="btn btn-outline btn-sm" onClick={() => useStore.getState().setExamplesOpen(true)}><Icon name="sparkle" size={16} />{t("action.example")}</button>
          <button className="btn btn-ghost btn-sm" onClick={importProjectFile}><Icon name="upload" size={16} />{t("action.import")}</button>
        </div>

        <div className="project-grid">
          {items && filtered.length === 0 && <p className="hint">{query ? t("projects.noMatch") : t("projects.empty")}</p>}
          {filtered.map((p) => {
            const current = p.id === currentId;
            return (
              <article key={p.id} className={`project-card ${current ? "is-current" : ""}`}>
                <button className="project-thumb" onClick={act(() => openProject(p.id))} title={t("projects.open")}>
                  <img alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(p.thumbnail)}`} />
                  {current && <span className="chip chip-dark project-badge">{t("projects.current")}</span>}
                </button>
                <div className="project-body">
                  {renaming === p.id ? (
                    <form className="field" onSubmit={(e) => { e.preventDefault(); const v = new FormData(e.currentTarget).get("name")?.toString().trim(); if (v) renameProject(p.id, v); setRenaming(null); }}>
                      <input name="name" defaultValue={p.name} autoFocus onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) renameProject(p.id, v); setRenaming(null); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); setRenaming(null); } }} />
                    </form>
                  ) : (
                    <h3 className="project-name" title={p.name}>{p.name}</h3>
                  )}
                  <span className="project-meta">{t("projects.updated").replace("{time}", ago(p.updatedAt))}</span>
                  <div className="project-stats">
                    <span>{fmt.m2(p.summary.floorArea)}</span>
                    <span>{t("projects.rooms").replace("{n}", String(p.summary.rooms))}</span>
                    <span className="strong">{fmt.moneyIn(p.summary.total, p.summary.currency ?? "BRL")}</span>
                  </div>
                  {confirmDelete === p.id ? (
                    <div className="project-confirm">
                      <span>{t("projects.confirmDelete")}</span>
                      <div className="project-actions">
                        <button className="btn btn-ghost btn-sm" onClick={() => setConfirmDelete(null)}>{t("projects.cancel")}</button>
                        <button className="btn btn-danger btn-sm" onClick={act(() => removeProject(p.id), false)}>{t("action.delete")}</button>
                      </div>
                    </div>
                  ) : (
                    <div className="project-actions">
                      <button className={`btn btn-sm ${current ? "btn-outline" : "btn-solid"}`} disabled={current} onClick={act(() => openProject(p.id))}>{current ? t("projects.current") : t("projects.open")}</button>
                      <span className="rail-gap" />
                      <button className="icon-btn" title={t("projects.rename")} onClick={() => setRenaming(p.id)}><Icon name="pencil" size={16} /></button>
                      <button className="icon-btn" title={t("projects.duplicate")} onClick={act(() => duplicateProject(p.id), false)}><Icon name="copy" size={16} /></button>
                      <button className="icon-btn" title={t("action.delete")} onClick={() => setConfirmDelete(p.id)}><Icon name="trash" size={16} /></button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <p className="hint dialog-note">{t("projects.storageNote")}</p>
      </div>
    </div>
  );
}
