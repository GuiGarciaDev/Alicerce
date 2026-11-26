import { useMemo } from "react";
import type { Material, MaterialCategory, Plan } from "../core/types";
import { createLevel, deleteLevel, isCurved, materialById, sortedLevels, uid, wallById, wallLength, wallOpenings, fitOpeningOffset } from "../core/plan";
import { levelRooms } from "../core/rooms";
import { computeBudget, wallNetArea } from "../core/costs";
import { useStore } from "../store/store";
import { deleteSelection, mergeSelectedRooms } from "../store/actions";
import { useFormat, useT, type MsgKey } from "../i18n";
import { Icon, NumberField, Row, Stat, TextField } from "./controls";

export function useMatName() {
  const t = useT();
  return (m: Material | undefined) => (m ? m.name ?? (m.nameKey ? t(m.nameKey as MsgKey) : "—") : "—");
}

function MaterialSelect({ plan, category, value, onChange, placeholder }: { plan: Plan; category: MaterialCategory; value: string; onChange: (id: string) => void; placeholder?: string }) {
  const name = useMatName();
  return (
    <div className="field">
      <select value={value} onChange={(e) => e.target.value && onChange(e.target.value)}>
        {!value && <option value="">{placeholder ?? "—"}</option>}
        {plan.materials.filter((m) => m.category === category).map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
      </select>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function PropertiesPanel() {
  const t = useT();
  const fmt = useFormat();
  const plan = useStore((s) => s.plan);
  const selection = useStore((s) => s.selection);
  const apply = useStore((s) => s.apply);
  const levelId = useStore((s) => s.activeLevelId);
  const rooms = useMemo(() => levelRooms(plan, levelId), [plan, levelId]);
  const sel = selection.length === 1 ? selection[0] : null;

  if (selection.length > 1) return <MultiPanel />;

  const header = (title: string, canDelete = true) => (
    <div className="panel-head">
      <h3>{title}</h3>
      {canDelete && <button className="btn btn-ghost btn-sm" onClick={deleteSelection}><Icon name="trash" size={16} />{t("action.delete")}</button>}
    </div>
  );

  if (sel?.kind === "wall") {
    const w = wallById(plan, sel.id);
    if (!w) return null;
    const L = wallLength(plan, w);
    const set = (patch: Partial<typeof w>) => apply((d) => { Object.assign(wallById(d, w.id)!, patch); });
    return (
      <div className="panel">
        {header(t("prop.wall"))}
        <div className="stats">
          <Stat label={t("prop.length")} value={fmt.m(L)} />
          <Stat label={t("prop.wallArea")} value={fmt.m2(wallNetArea(plan, w.id))} />
        </div>
        <Row label={t("prop.thickness")}><NumberField value={w.thickness} min={0.05} max={1} suffix="m" onChange={(v) => set({ thickness: v })} /></Row>
        <Row label={t("prop.height")}><NumberField value={w.height} min={0.3} max={10} suffix="m" onChange={(v) => set({ height: v })} /></Row>
        <Row label={t("prop.curve")}>
          <input type="range" min={-1} max={1} step={0.05} value={w.bulge} disabled={wallOpenings(plan, w.id).length > 0} onChange={(e) => apply((d) => { wallById(d, w.id)!.bulge = parseFloat(e.target.value); }, { transient: true })} onPointerDown={() => useStore.getState().startGesture()} onPointerUp={() => useStore.getState().endGesture()} />
        </Row>
        <Row label={t("prop.material")}><MaterialSelect plan={plan} category="wall" value={w.materialId} onChange={(id) => set({ materialId: id })} /></Row>
        {isCurved(w) && <p className="hint">{t("prop.curvedNoOpenings")}</p>}
      </div>
    );
  }

  if (sel?.kind === "opening") {
    const o = plan.openings.find((x) => x.id === sel.id);
    const w = o && wallById(plan, o.wallId);
    if (!o || !w) return null;
    const set = (patch: Partial<typeof o>) =>
      apply((d) => {
        const x = d.openings.find((y) => y.id === o.id)!;
        const wall = wallById(d, x.wallId)!;
        const next = { ...x, ...patch };
        const off = fitOpeningOffset(d, wall, next.width, next.offset, x.id);
        if (off === null) return;
        Object.assign(x, patch, { offset: off, height: Math.min(next.height, wall.height - next.sill) });
      });
    return (
      <div className="panel">
        {header(t(o.type === "door" ? "prop.door" : "prop.window"))}
        <Row label={t("prop.width")}><NumberField value={o.width} min={0.3} max={6} suffix="m" onChange={(v) => set({ width: v })} /></Row>
        <Row label={t("prop.height")}><NumberField value={o.height} min={0.2} max={w.height} suffix="m" onChange={(v) => set({ height: v })} /></Row>
        {o.type === "window" && <Row label={t("prop.sill")}><NumberField value={o.sill} min={0} max={w.height - 0.2} suffix="m" onChange={(v) => set({ sill: v })} /></Row>}
        <Row label={t("prop.material")}><MaterialSelect plan={plan} category={o.type} value={o.materialId} onChange={(id) => set({ materialId: id })} /></Row>
        {o.type === "door" && <button className="btn btn-outline btn-sm" onClick={() => set({ flip: !o.flip })}>{t("prop.flip")}</button>}
      </div>
    );
  }

  if (sel?.kind === "room") {
    const info = rooms.find((r) => r.room.id === sel.id);
    if (!info) return null;
    const r = info.room;
    const m = materialById(plan, r.floorMaterialId);
    const set = (patch: Partial<typeof r>) => apply((d) => { Object.assign(d.rooms.find((x) => x.id === r.id)!, patch); });
    return (
      <div className="panel">
        {header(t("prop.room"), r.source === "manual")}
        <span className="chip">{t(r.source === "auto" ? "prop.auto" : "prop.manual")}</span>
        <Row label={t("prop.name")}><TextField value={r.name} onChange={(v) => set({ name: v })} /></Row>
        <div className="stats">
          <Stat label={t("prop.netArea")} value={fmt.m2(info.netArea)} />
          <Stat label={t("prop.perimeter")} value={fmt.m(info.perimeter)} />
          {r.source === "auto" && <Stat label={t("prop.grossArea")} value={fmt.m2(info.grossArea)} />}
          <Stat label={t("prop.cost")} value={fmt.money(info.netArea * (1 + (m?.waste ?? 0) / 100) * (m?.price ?? 0))} />
        </div>
        <Row label={t("prop.floor")}><MaterialSelect plan={plan} category="floor" value={r.floorMaterialId} onChange={(id) => set({ floorMaterialId: id })} /></Row>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-head"><h3>{t("prop.none")}</h3></div>
      <p className="hint">{t("prop.noneHint")}</p>
      <div className="room-list">
        {rooms.map((r) => (
          <button key={r.room.id} className="room-item" onClick={() => useStore.getState().select({ kind: "room", id: r.room.id })}>
            <span className="swatch" style={{ background: materialById(plan, r.room.floorMaterialId)?.color }} />
            <span className="room-item-name">{r.room.name}</span>
            <span className="mono">{fmt.m2(r.netArea)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

/** Several items selected: counts, combined area, bulk edits and actions. */
function MultiPanel() {
  const t = useT();
  const fmt = useFormat();
  const plan = useStore((s) => s.plan);
  const selection = useStore((s) => s.selection);
  const apply = useStore((s) => s.apply);
  const levelId = useStore((s) => s.activeLevelId);
  const rooms = useMemo(() => levelRooms(plan, levelId), [plan, levelId]);

  const ids = (k: string) => new Set(selection.filter((i) => i.kind === k).map((i) => i.id));
  const wallIds = ids("wall");
  const roomIds = ids("room");
  const walls = plan.walls.filter((w) => wallIds.has(w.id));
  const roomInfos = rooms.filter((r) => roomIds.has(r.room.id));
  const openings = plan.openings.filter((o) => ids("opening").has(o.id));
  const nodes = ids("node").size;
  const same = <T,>(xs: T[]) => (xs.length && xs.every((x) => x === xs[0]) ? xs[0] : undefined);

  const counts: [string, number][] = [
    [t("cat.wall"), walls.length],
    [t("cat.door"), openings.filter((o) => o.type === "door").length],
    [t("cat.window"), openings.filter((o) => o.type === "window").length],
    [t("multi.rooms"), roomInfos.length],
    [t("multi.nodes"), nodes],
  ];
  const setWalls = (patch: Partial<(typeof walls)[number]>) => apply((d) => { for (const w of d.walls) if (wallIds.has(w.id)) Object.assign(w, patch); });
  const setRooms = (floorMaterialId: string) => apply((d) => { for (const r of d.rooms) if (roomIds.has(r.id)) r.floorMaterialId = floorMaterialId; });

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{t("multi.title").replace("{n}", String(selection.length))}</h3>
        <button className="btn btn-ghost btn-sm" onClick={deleteSelection}><Icon name="trash" size={16} />{t("action.delete")}</button>
      </div>
      <div className="chips">
        {counts.filter(([, n]) => n > 0).map(([label, n]) => <span key={label} className="chip">{n} · {label}</span>)}
      </div>

      {roomInfos.length > 0 && (
        <>
          <h4 className="mono-label section-label">{t("multi.roomsTitle")}</h4>
          <div className="stats">
            <Stat label={t("multi.totalArea")} value={fmt.m2(roomInfos.reduce((s, r) => s + r.netArea, 0))} />
            <Stat label={t("multi.rooms")} value={String(roomInfos.length)} />
          </div>
          <Row label={t("prop.floor")}>
            <MaterialSelect plan={plan} category="floor" value={same(roomInfos.map((r) => r.room.floorMaterialId)) ?? ""} onChange={setRooms} placeholder={t("multi.mixed")} />
          </Row>
          {roomInfos.length >= 2 && (
            <>
              <button className="btn btn-solid btn-sm" onClick={mergeSelectedRooms}>{t("menu.mergeRooms")}</button>
              <p className="hint">{t("merge.hint")}</p>
            </>
          )}
        </>
      )}

      {walls.length > 0 && (
        <>
          <h4 className="mono-label section-label">{t("multi.wallsTitle")}</h4>
          <div className="stats">
            <Stat label={t("prop.length")} value={fmt.m(walls.reduce((s, w) => s + wallLength(plan, w), 0))} />
            <Stat label={t("prop.wallArea")} value={fmt.m2(walls.reduce((s, w) => s + wallNetArea(plan, w.id), 0))} />
          </div>
          <Row label={t("prop.thickness")}><NumberField value={same(walls.map((w) => w.thickness)) ?? NaN} min={0.05} max={1} suffix="m" onChange={(v) => setWalls({ thickness: v })} /></Row>
          <Row label={t("prop.height")}><NumberField value={same(walls.map((w) => w.height)) ?? NaN} min={0.3} max={10} suffix="m" onChange={(v) => setWalls({ height: v })} /></Row>
          <Row label={t("prop.material")}>
            <MaterialSelect plan={plan} category="wall" value={same(walls.map((w) => w.materialId)) ?? ""} onChange={(id) => setWalls({ materialId: id })} placeholder={t("multi.mixed")} />
          </Row>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------

export function LevelsPanel() {
  const t = useT();
  const plan = useStore((s) => s.plan);
  const apply = useStore((s) => s.apply);
  const activeId = useStore((s) => s.activeLevelId);
  const setActive = useStore((s) => s.setActiveLevel);
  const levels = sortedLevels(plan).reverse();

  const addLevel = () => {
    const top = sortedLevels(plan).at(-1)!;
    const lvl = createLevel(`${t("level.new")} ${plan.levels.length + 1}`, Math.round((top.elevation + top.height + 0.15) * 100) / 100, top.height);
    apply((d) => { d.levels.push(lvl); });
    setActive(lvl.id);
  };

  return (
    <div className="panel">
      <div className="panel-head">
        <h3>{t("tab.levels")}</h3>
        <button className="btn btn-solid btn-sm" onClick={addLevel}><Icon name="plus" size={16} />{t("level.add")}</button>
      </div>
      <div className="levels">
        {levels.map((l) => {
          const active = l.id === activeId;
          const set = (patch: Partial<typeof l>) => apply((d) => { Object.assign(d.levels.find((x) => x.id === l.id)!, patch); });
          return (
            <div key={l.id} className={`level-card ${active ? "is-active" : ""}`} onClick={() => !active && setActive(l.id)}>
              <div className="level-top">
                <button className="icon-btn" title={t(l.visible ? "level.hide" : "level.show")} onClick={(e) => { e.stopPropagation(); set({ visible: !l.visible }); }}>
                  <Icon name={l.visible ? "eye" : "eyeOff"} size={16} />
                </button>
                <div className="level-name" onClick={(e) => active && e.stopPropagation()}>{active ? <TextField value={l.name} onChange={(v) => set({ name: v })} /> : <span>{l.name}</span>}</div>
                {active && <span className="chip chip-dark">{t("level.active")}</span>}
                {plan.levels.length > 1 && active && (
                  <button className="icon-btn" title={t("action.delete")} onClick={(e) => { e.stopPropagation(); apply((d) => deleteLevel(d, l.id)); setActive(useStore.getState().plan.levels[0].id); }}>
                    <Icon name="trash" size={16} />
                  </button>
                )}
              </div>
              {active && (
                <div className="level-fields" onClick={(e) => e.stopPropagation()}>
                  <Row label={t("level.elevation")}><NumberField value={l.elevation} min={-10} max={100} suffix="m" onChange={(v) => set({ elevation: v })} /></Row>
                  <Row label={t("level.height")}><NumberField value={l.height} min={1.8} max={10} suffix="m" onChange={(v) => apply((d) => { d.levels.find((x) => x.id === l.id)!.height = v; for (const w of d.walls) if (w.levelId === l.id && Math.abs(w.height - l.height) < 1e-6) w.height = v; })} /></Row>
                </div>
              )}
            </div>
          );
        })}
      </div>
      <p className="hint">{t("level.hint")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

export function BudgetPanel() {
  const t = useT();
  const fmt = useFormat();
  const name = useMatName();
  const plan = useStore((s) => s.plan);
  const apply = useStore((s) => s.apply);
  const budget = useMemo(() => computeBudget(plan), [plan]);
  const built = Object.values(budget.builtArea).reduce((s, a) => s + a, 0);
  const levelName = (id: string) => plan.levels.find((l) => l.id === id)?.name ?? "";

  return (
    <div className="panel">
      <div className="total-card">
        <span className="mono-label">{t("budget.total")}</span>
        <span className="total-value">{fmt.money(budget.total)}</span>
        <div className="stats stats-3">
          <Stat label={t("budget.floorArea")} value={fmt.m2(budget.floorArea)} />
          <Stat label={t("budget.wallArea")} value={fmt.m2(budget.wallArea)} />
          <Stat label={t("budget.builtArea")} value={fmt.m2(built)} />
        </div>
      </div>

      {budget.lines.length === 0 ? <p className="hint">{t("budget.empty")}</p> : (
        <>
          <h4 className="mono-label section-label">{t("budget.byMaterial")}</h4>
          <table className="table">
            <tbody>
              {budget.lines.map((l) => (
                <tr key={l.key}>
                  <td>
                    <div className="cell-name"><span className="swatch" style={{ background: l.material?.color }} />{name(l.material)}</div>
                    <div className="cell-sub">
                      {l.unit === "un" ? fmt.num(l.quantity, 0) : fmt.num(l.quantityWithWaste)} {t(`unit.${l.unit}` as MsgKey)} × {fmt.money(l.material?.price ?? 0)}
                      {l.material?.waste && l.unit !== "un" ? ` · +${l.material.waste}% ${t("budget.waste").toLowerCase()}` : ""}
                    </div>
                  </td>
                  <td className="num strong">{fmt.money(l.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h4 className="mono-label section-label">{t("budget.byRoom")}</h4>
          <table className="table">
            <tbody>
              {budget.rooms.map((r) => (
                <tr key={r.roomId}>
                  <td>
                    <div className="cell-name">{r.name}</div>
                    <div className="cell-sub">{levelName(r.levelId)} · {name(r.material)}</div>
                  </td>
                  <td className="num">{fmt.m2(r.netArea)}</td>
                  <td className="num strong">{fmt.money(r.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      <h4 className="mono-label section-label">{t("budget.rules")}</h4>
      <Row label={t("budget.deductMin")}><NumberField value={plan.settings.deductOpeningsMinArea} min={0} max={20} suffix="m²" onChange={(v) => apply((d) => { d.settings.deductOpeningsMinArea = v; })} /></Row>
      <p className="hint">{t("budget.deductHint")}</p>
      <Row label={t("budget.paint")}>
        <div className="field">
          <select value={plan.settings.paintMaterialId ?? ""} onChange={(e) => apply((d) => { d.settings.paintMaterialId = e.target.value || null; })}>
            <option value="">{t("budget.noPaint")}</option>
            {plan.materials.filter((m) => m.category === "paint").map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
          </select>
        </div>
      </Row>
      <p className="hint disclaimer">{t("budget.disclaimer")}</p>
    </div>
  );
}

// ---------------------------------------------------------------------------

const CATEGORIES: MaterialCategory[] = ["floor", "wall", "paint", "door", "window"];

export function MaterialsPanel() {
  const t = useT();
  const name = useMatName();
  const plan = useStore((s) => s.plan);
  const apply = useStore((s) => s.apply);

  const inUse = (id: string) =>
    plan.walls.some((w) => w.materialId === id) || plan.openings.some((o) => o.materialId === id) || plan.rooms.some((r) => r.floorMaterialId === id) || plan.settings.paintMaterialId === id;

  return (
    <div className="panel">
      {CATEGORIES.map((cat) => (
        <section key={cat} className="mat-section">
          <div className="panel-head">
            <h4 className="mono-label">{t(`cat.${cat}` as MsgKey)}</h4>
            <button className="btn btn-ghost btn-sm" onClick={() => apply((d) => { d.materials.push({ id: uid("mat"), category: cat, name: t("mat.new"), unit: cat === "door" || cat === "window" ? "un" : "m2", price: 0, waste: 0, color: "#cccccc" }); })}>
              <Icon name="plus" size={16} />{t("action.add")}
            </button>
          </div>
          {plan.materials.filter((m) => m.category === cat).map((m) => {
            const set = (patch: Partial<Material>) => apply((d) => { Object.assign(d.materials.find((x) => x.id === m.id)!, patch); });
            const used = inUse(m.id);
            return (
              <div key={m.id} className="mat-card">
                <div className="mat-top">
                  <input type="color" className="color" value={m.color} onChange={(e) => set({ color: e.target.value })} title={t("mat.color")} />
                  <TextField value={name(m)} onChange={(v) => set({ name: v })} />
                  <button className="icon-btn" disabled={used} title={used ? t("mat.inUse") : t("action.delete")} onClick={() => apply((d) => { d.materials = d.materials.filter((x) => x.id !== m.id); })}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
                <div className="mat-fields">
                  <Row label={`${t("mat.price")} / ${t(`unit.${m.unit}` as MsgKey)}`}><NumberField value={m.price} min={0} max={1e7} onChange={(v) => set({ price: v })} /></Row>
                  {m.unit === "m2" && <Row label={t("budget.waste")}><NumberField value={m.waste} min={0} max={100} digits={0} suffix="%" onChange={(v) => set({ waste: v })} /></Row>}
                </div>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
