import { useMemo } from "react";
import type { Id, Plan, WallFinish, WallSide } from "../core/types";
import { materialById, wallById } from "../core/plan";
import type { RoomInfo } from "../core/rooms";
import { faceAreas, levelFaces, PAINT_ONLY, sameFinish, type WallFace } from "../core/finishes";
import { useStore } from "../store/store";
import { useFormat, useT } from "../i18n";
import { NumberField, Row, Stat } from "./controls";
import { useMatName } from "./Panels";

const INHERIT = "__inherit";
const PAINT = "__paint";

/** Short description, e.g. "Ceramic wall tile · 1.50 m" or "Paint only". */
export function useDescribeFinish() {
  const t = useT();
  const fmt = useFormat();
  const name = useMatName();
  return (plan: Plan, f: WallFinish | undefined) =>
    !f?.materialId ? t("finish.paintOnly") : `${name(materialById(plan, f.materialId))} · ${f.height == null ? t("finish.toCeiling").toLowerCase() : fmt.m(f.height)}`;
}

/** Pick paint only, a finish material, or (optionally) "same as room". */
function FinishSelect({ plan, value, inheritLabel, onChange, placeholder }: { plan: Plan; value: WallFinish | undefined | "inherit" | "mixed"; inheritLabel?: string; onChange: (v: Id | null | "inherit") => void; placeholder?: string }) {
  const t = useT();
  const name = useMatName();
  const current = value === "mixed" ? "" : value === "inherit" ? INHERIT : value?.materialId ?? PAINT;
  return (
    <div className="field">
      <select value={current} onChange={(e) => { const v = e.target.value; if (v) onChange(v === INHERIT ? "inherit" : v === PAINT ? null : v); }}>
        {value === "mixed" && <option value="">{placeholder ?? "—"}</option>}
        {inheritLabel && <option value={INHERIT}>{inheritLabel}</option>}
        <option value={PAINT}>{t("finish.paintOnly")}</option>
        {plan.materials.filter((m) => m.category === "finish").map((m) => <option key={m.id} value={m.id}>{name(m)}</option>)}
      </select>
    </div>
  );
}

/** "Full height" or "Custom height", plus the height field for a custom height. */
function FinishHeight({ finish, wallHeight, onChange }: { finish: WallFinish; wallHeight: number; onChange: (h: number | null) => void }) {
  const t = useT();
  if (!finish.materialId) return null;
  const full = finish.height == null;
  return (
    // Not a <label>: clicking the caption would press the first button.
    <div className="row">
      <span className="row-label">{t("finish.height")}</span>
      <div className="row-value face-height">
        <div className="segmented segmented-xs" role="group" aria-label={t("finish.height")}>
          <button type="button" className={full ? "is-on" : ""} onClick={() => !full && onChange(null)}>{t("finish.toCeiling")}</button>
          <button type="button" className={!full ? "is-on" : ""} onClick={() => full && onChange(Math.min(1.5, wallHeight))}>{t("finish.customHeight")}</button>
        </div>
        {!full && <NumberField value={finish.height!} min={0.1} max={10} suffix="m" onChange={onChange} />}
      </div>
    </div>
  );
}

/**
 * What one wall side actually gets: the finish, how high it goes (full height or a custom
 * height, editable here) and the areas.
 */
function FaceDetail({ plan, face, onHeight }: { plan: Plan; face: WallFace; onHeight: (h: number | null) => void }) {
  const t = useT();
  const fmt = useFormat();
  const name = useMatName();
  const w = wallById(plan, face.wallId);
  if (!w) return null;
  const a = faceAreas(plan, w, face);
  const paintLabel = face.outdoor ? t("budget.exteriorPaint") : t("finish.painted");
  if (!face.finish.materialId) return <div className="face-detail"><span>{face.outdoor ? t("budget.exteriorPaint") : t("finish.paintOnly")} · {fmt.m2(a.paint)}</span></div>;
  const full = face.finish.height == null || face.finish.height >= w.height;
  return (
    <div className="face-detail">
      <span className="face-detail-text">
        <span className="swatch" style={{ background: materialById(plan, face.finish.materialId)?.color }} />
        {name(materialById(plan, face.finish.materialId))} · {fmt.m2(a.finish)}
        {a.paint > 0.005 ? ` · ${paintLabel.toLowerCase()} ${fmt.m2(a.paint)}` : ""}
      </span>
      <div className="face-height">
        <div className="segmented segmented-xs" role="group" aria-label={t("finish.height")}>
          <button type="button" className={full ? "is-on" : ""} onClick={() => !full && onHeight(null)}>{t("finish.toCeiling")}</button>
          <button type="button" className={!full ? "is-on" : ""} onClick={() => full && onHeight(Math.min(1.5, w.height))}>{t("finish.customHeight")}</button>
        </div>
        {!full && <NumberField value={face.finish.height!} min={0.1} max={w.height} suffix="m" onChange={onHeight} />}
      </div>
    </div>
  );
}

const hoverProps = (wallId: Id, side: WallSide) => ({
  onPointerEnter: () => useStore.getState().setHoverFace({ wallId, side }),
  onPointerLeave: () => useStore.getState().setHoverFace(null),
});

/** Set or clear one wall side's override (clearing it when it matches the room). */
function setOverride(d: Plan, wallId: Id, side: WallSide, f: WallFinish | null, roomFinish: WallFinish) {
  const w = wallById(d, wallId);
  if (!w) return;
  if (!f || sameFinish(f, roomFinish)) {
    if (w.finishes) {
      delete w.finishes[side];
      if (!w.finishes.left && !w.finishes.right) delete w.finishes;
    }
    return;
  }
  w.finishes = { ...w.finishes, [side]: f };
}

/** Room panel section: one finish for all the room's walls, and the walls that differ. */
export function RoomWallsSection({ plan, info, rooms }: { plan: Plan; info: RoomInfo; rooms: RoomInfo[] }) {
  const t = useT();
  const fmt = useFormat();
  const apply = useStore((s) => s.apply);
  const hover = useStore((s) => s.hoverFace);
  const r = info.room;
  const finish = r.wallFinish ?? PAINT_ONLY;
  const faces = useMemo(() => {
    const all = levelFaces(plan, r.levelId, rooms).filter((f) => f.roomId === r.id);
    // Follow the order around the room.
    const order = info.sides.map((s) => `${s.wallId}:${s.side}`);
    return all.sort((a, b) => order.indexOf(`${a.wallId}:${a.side}`) - order.indexOf(`${b.wallId}:${b.side}`));
  }, [plan, rooms, r.id, r.levelId, info.sides]);

  if (r.source === "manual") return (
    <>
      <h4 className="mono-label section-label">{t("finish.title")}</h4>
      <p className="hint">{t("finish.manualHint")}</p>
    </>
  );

  const maxH = Math.max(...faces.map((f) => wallById(plan, f.wallId)?.height ?? 0), 0);
  const areas = faces.reduce((acc, f) => {
    const w = wallById(plan, f.wallId)!;
    const a = faceAreas(plan, w, f);
    const m = materialById(plan, f.finish.materialId);
    acc.finish += a.finish;
    acc.paint += a.paint;
    acc.cost += a.finish * (1 + (m?.waste ?? 0) / 100) * (m?.price ?? 0);
    return acc;
  }, { finish: 0, paint: 0, cost: 0 });

  const setRoom = (patch: Partial<WallFinish>) =>
    apply((d) => {
      const room = d.rooms.find((x) => x.id === r.id)!;
      const next = { ...finish, ...patch };
      if (!next.materialId) delete room.wallFinish;
      else room.wallFinish = next;
    });

  const setFace = (f: WallFace, v: Id | null | "inherit") =>
    apply((d) => {
      if (v === "inherit") return setOverride(d, f.wallId, f.side, null, f.roomFinish);
      const height = v ? f.override?.height ?? (finish.materialId ? finish.height : null) : null;
      setOverride(d, f.wallId, f.side, { materialId: v, height }, f.roomFinish);
    });

  return (
    <>
      <h4 className="mono-label section-label">{t("finish.title")}</h4>
      <Row label={t("finish.material")}><FinishSelect plan={plan} value={finish} onChange={(v) => setRoom({ materialId: v === "inherit" ? null : v })} /></Row>
      <FinishHeight finish={finish} wallHeight={maxH} onChange={(height) => setRoom({ height })} />
      <div className="stats">
        <Stat label={t("finish.covered")} value={fmt.m2(areas.finish)} />
        <Stat label={t("finish.painted")} value={fmt.m2(areas.paint)} />
        <Stat label={t("finish.cost")} value={fmt.money(areas.cost)} />
      </div>

      <h4 className="mono-label section-label">{t("finish.eachWall")}</h4>
      <div className="face-list">
        {faces.map((f, i) => {
          const hot = hover?.wallId === f.wallId && hover.side === f.side;
          return (
            <div key={`${f.wallId}:${f.side}`} className={`face-item ${hot ? "is-hot" : ""} ${f.override ? "is-custom" : ""}`} {...hoverProps(f.wallId, f.side)}>
              <div className="face-row">
                <span className="face-name">
                  {t("finish.wallN").replace("{n}", String(i + 1))}
                  <span className="mono">{fmt.m(f.length)}</span>
                </span>
                <FinishSelect plan={plan} value={f.override ?? "inherit"} inheritLabel={t("finish.sameAsRoom")} onChange={(v) => setFace(f, v)} />
              </div>
              <FaceDetail plan={plan} face={f} onHeight={(height) => apply((d) => setOverride(d, f.wallId, f.side, { ...f.finish, height }, f.roomFinish))} />
            </div>
          );
        })}
      </div>
      <p className="hint">{t("finish.eachHint")}</p>
    </>
  );
}

/** Wall panel section: the finish of each side of the wall. */
export function WallSidesSection({ plan, wallId, rooms }: { plan: Plan; wallId: Id; rooms: RoomInfo[] }) {
  const t = useT();
  const fmt = useFormat();
  const describe = useDescribeFinish();
  const apply = useStore((s) => s.apply);
  const w = wallById(plan, wallId)!;
  const faces = useMemo(() => levelFaces(plan, w.levelId, rooms).filter((f) => f.wallId === wallId), [plan, w.levelId, rooms, wallId]);
  const roomName = (id: Id | null) => (id ? rooms.find((r) => r.room.id === id)?.room.name ?? "" : t("finish.outside"));

  return (
    <>
      <h4 className="mono-label section-label">{t("finish.wallTitle")}</h4>
      {faces.map((f) => {
        const set = (next: WallFinish | null) => apply((d) => setOverride(d, f.wallId, f.side, next, f.roomFinish));
        return (
          <div key={f.side} className="face-card" {...hoverProps(f.wallId, f.side)}>
            <div className="face-card-head">
              <strong>{roomName(f.roomId)}</strong>
              <span className="mono">{fmt.m(f.length)}{f.override && f.roomId ? ` · ${t("finish.custom")}` : ""}</span>
            </div>
            <FinishSelect
              plan={plan}
              value={f.override ?? (f.roomId ? "inherit" : PAINT_ONLY)}
              inheritLabel={f.roomId ? `${t("finish.sameAsRoom")} (${describe(plan, f.roomFinish)})` : undefined}
              onChange={(v) => set(v === "inherit" ? null : { materialId: v, height: v ? f.finish.height : null })}
            />
            <FaceDetail plan={plan} face={f} onHeight={(height) => set({ ...f.finish, height })} />
          </div>
        );
      })}
    </>
  );
}

/** Multi-selection: set the same wall finish on several rooms. */
export function RoomsFinishRow({ plan, roomIds }: { plan: Plan; roomIds: Set<Id> }) {
  const t = useT();
  const apply = useStore((s) => s.apply);
  const rooms = plan.rooms.filter((r) => roomIds.has(r.id) && r.source === "auto");
  if (!rooms.length) return null;
  const ids = rooms.map((r) => r.wallFinish?.materialId ?? null);
  const same = ids.every((x) => x === ids[0]);
  return (
    <Row label={t("finish.material")}>
      <FinishSelect
        plan={plan}
        value={same ? rooms[0].wallFinish ?? PAINT_ONLY : "mixed"}
        placeholder={t("multi.mixed")}
        onChange={(v) => apply((d) => {
          for (const r of d.rooms) {
            if (!roomIds.has(r.id) || r.source !== "auto") continue;
            if (!v || v === "inherit") delete r.wallFinish;
            else r.wallFinish = { materialId: v, height: r.wallFinish?.height ?? null };
          }
        })}
      />
    </Row>
  );
}
