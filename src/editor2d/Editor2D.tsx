import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Id, Note, Plan, Vec, Wall } from "../core/types";
import { segmentIntersection, add, boundsOf, dist, len, norm, pointInPolygon, projectOnSegment, scale, signedOffsetFromChord, snapTo, sub, v, curvePoints, curveLength, bulgeFromSagitta, cross } from "../core/geometry";
import { addOpening, addWall, fitOpening, fitOpeningOffset, isCurved, levelBelow, materialById, mergeNodeIfOverlapping, nodeById, OPENING_DEFAULTS, uid, wallById, wallEnds, wallLength } from "../core/plan";
import { levelRooms, type RoomInfo } from "../core/rooms";
import { facePolyline, faceSpan, finishHeight, levelFaces, type WallFace } from "../core/finishes";
import { openingFootprint, wallFootprint, wallFrame } from "../core/wallGeometry";
import { useStore, sameItem, type Item } from "../store/store";
import { ContextMenu, buildMenu, type MenuState } from "./ContextMenu";
import { useFormat, useT } from "../i18n";
import { snapPoint, type SnapResult } from "./snap";
import { addNoteAt, editNote } from "../store/actions";

/** Note text size on screen, px. */
const NOTE_PX = { s: 12, m: 15, l: 20 } as const;

interface View {
  ox: number;
  oy: number;
  s: number;
}

type Drag =
  | { kind: "node"; id: Id }
  | { kind: "move"; items: Item[]; last: Vec }
  | { kind: "opening"; id: Id }
  | { kind: "label"; roomId: Id; start: Vec; from: Vec }
  | { kind: "marquee"; sx: number; sy: number; cx: number; cy: number; additive: boolean }
  | { kind: "pan"; sx: number; sy: number; view: View; right: boolean; moved: boolean };

interface Draft {
  cursor: Vec | null;
  snap: SnapResult | null;
  wallStart: Vec | null;
  chainFirst: Vec | null;
  typed: string;
  arc: Vec[];
  roomPts: Vec[];
  hoverOpening: { wallId: Id; offset: number; width: number } | null;
  hoverNode: Id | null;
  /** Pointer is over something that drags as a whole (a room label or a note). */
  hoverGrab: boolean;
}

const emptyDraft: Draft = { cursor: null, snap: null, wallStart: null, chainFirst: null, typed: "", arc: [], roomPts: [], hoverOpening: null, hoverNode: null, hoverGrab: false };

const ACCENT = "var(--blue-9)";

export function Editor2D() {
  const t = useT();
  const fmt = useFormat();
  const plan = useStore((s) => s.plan);
  const tool = useStore((s) => s.tool);
  const levelId = useStore((s) => s.activeLevelId);
  const selection = useStore((s) => s.selection);
  const fitRequest = useStore((s) => s.fitRequest);
  const apply = useStore((s) => s.apply);
  const select = useStore((s) => s.select);

  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<View>({ ox: -2, oy: -2, s: 50 });
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const drag = useRef<Drag | null>(null);
  const [marquee, setMarquee] = useState<Extract<Drag, { kind: "marquee" }> | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const spaceDown = useRef(false);
  const userMoved = useRef(false);
  const shiftDown = useRef(false);
  // Touch: fingers on the canvas, pinch state, a pending tap for drawing tools, long press for the menu.
  const touches = useRef(new Map<number, { sx: number; sy: number }>());
  const pinch = useRef<{ d0: number; mid0: { sx: number; sy: number }; view0: View } | null>(null);
  const afterPinch = useRef(false);
  const tap = useRef<{ sx: number; sy: number } | null>(null);
  const longPress = useRef<ReturnType<typeof setTimeout> | null>(null);

  const level = plan.levels.find((l) => l.id === levelId) ?? plan.levels[0];
  const rooms = useMemo(() => levelRooms(plan, level.id), [plan, level.id]);
  const faces = useMemo(() => levelFaces(plan, level.id, rooms), [plan, level.id, rooms]);
  const hoverFace = useStore((s) => s.hoverFace);
  const below = levelBelow(plan, level.id);

  // ---- view helpers --------------------------------------------------------
  const toS = useCallback((p: Vec): Vec => v((p.x - view.ox) * view.s, (p.y - view.oy) * view.s), [view]);
  const toW = useCallback((sx: number, sy: number): Vec => v(sx / view.s + view.ox, sy / view.s + view.oy), [view]);
  const pts = (poly: Vec[]) => poly.map((p) => { const q = toS(p); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(" ");

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const fit = useCallback(() => {
    const p = useStore.getState().plan;
    const b = boundsOf(p.nodes.flatMap((n) => [n as Vec]).concat(p.rooms.flatMap((r) => r.polygon ?? [])));
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth || 800;
    const h = el.clientHeight || 600;
    if (!b) return setView({ ox: -1, oy: -1, s: Math.min(w, h) / 12 });
    const pad = 1.5;
    const bw = b.max.x - b.min.x + pad * 2;
    const bh = b.max.y - b.min.y + pad * 2;
    const s = Math.min(w / bw, h / bh);
    setView({ s, ox: b.min.x - pad - (w / s - bw) / 2, oy: b.min.y - pad - (h / s - bh) / 2 });
  }, []);

  useEffect(() => {
    userMoved.current = false;
    const id = requestAnimationFrame(fit);
    return () => cancelAnimationFrame(id);
  }, [fitRequest, fit]);

  // Keep the drawing framed while the pane resizes, until the user pans or zooms.
  useEffect(() => {
    if (!userMoved.current) fit();
  }, [size.w, size.h, fit]);

  // Wheel zoom around the cursor (non-passive so we can preventDefault).
  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      userMoved.current = true;
      const r = el.getBoundingClientRect();
      const sx = e.clientX - r.left;
      const sy = e.clientY - r.top;
      setView((vw) => {
        const s = Math.max(8, Math.min(600, vw.s * Math.exp(-e.deltaY * 0.0015)));
        const wx = sx / vw.s + vw.ox;
        const wy = sy / vw.s + vw.oy;
        return { s, ox: wx - sx / s, oy: wy - sy / s };
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Reset drafts when the tool or level changes.
  useEffect(() => setDraft(emptyDraft), [tool, level.id]);

  // ---- snapping & hit testing ---------------------------------------------
  const snap = (raw: Vec, from?: Vec | null, ignoreNodeId?: Id) =>
    snapPoint(raw, { plan: useStore.getState().plan, levelId: level.id, pxPerM: view.s, from, disabled: shiftDown.current, ignoreNodeId });

  const isSel = (kind: Item["kind"], id: Id) => selection.some((i) => i.kind === kind && i.id === id);

  const levelNotes = (plan.notes ?? []).filter((n) => n.levelId === level.id);

  /** Screen box of a note's text. */
  function noteBox(n: Note) {
    const fs = NOTE_PX[n.size ?? "m"];
    const lines = n.text.split("\n");
    const w = Math.max(1, ...lines.map((l) => l.length)) * fs * 0.58 + 10;
    const h = lines.length * fs * 1.25 + 6;
    const c = toS(n);
    return { c, fs, lines, x: c.x - w / 2, y: c.y - h / 2, w, h };
  }

  /** Room labels are drawn only when the room is big enough on screen for them. */
  function labelBox(r: RoomInfo) {
    const bb = boundsOf(r.netPolygon)!;
    const textPx = Math.max(r.room.name.length * 7.2, 64);
    if ((bb.max.x - bb.min.x) * view.s < textPx + 8 || Math.min(bb.max.x - bb.min.x, bb.max.y - bb.min.y) * view.s < 38) return null;
    const p = toS(r.label);
    return { p, x: p.x - textPx / 2 - 4, y: p.y - 20, w: textPx + 8, h: 40 };
  }

  /** Room whose name label is under a plan point. */
  function hitLabel(raw: Vec): RoomInfo | null {
    const s = toS(raw);
    for (const r of [...rooms].reverse()) {
      const b = labelBox(r);
      if (b && s.x >= b.x && s.x <= b.x + b.w && s.y >= b.y && s.y <= b.y + b.h) return r;
    }
    return null;
  }

  function hit(p: Vec): Item | null {
    const px = 1 / view.s;
    const s = toS(p);
    for (const n of [...levelNotes].reverse()) {
      const b = noteBox(n);
      if (s.x >= b.x && s.x <= b.x + b.w && s.y >= b.y && s.y <= b.y + b.h) return { kind: "note", id: n.id };
    }
    for (const n of plan.nodes) if (n.levelId === level.id && dist(n, p) < 8 * px) return { kind: "node", id: n.id };
    for (const o of plan.openings) {
      const w = wallById(plan, o.wallId);
      if (!w || w.levelId !== level.id) continue;
      if (pointInPolygon(p, openingFootprint(plan, w, o, 4 * px))) return { kind: "opening", id: o.id };
    }
    for (const w of plan.walls) {
      if (w.levelId !== level.id) continue;
      if (pointInPolygon(p, wallFootprint(plan, w))) return { kind: "wall", id: w.id };
      const pl = curvePoints(...wallEnds(plan, w), w.bulge);
      for (let i = 1; i < pl.length; i++) if (projectOnSegment(p, pl[i - 1], pl[i]).d < w.thickness / 2 + 4 * px) return { kind: "wall", id: w.id };
    }
    for (const r of [...rooms].reverse()) if (pointInPolygon(p, r.netPolygon)) return { kind: "room", id: r.room.id };
    return null;
  }

  function nearestStraightWall(p: Vec): { wallId: Id; offset: number } | null {
    let best: { wallId: Id; offset: number; d: number } | null = null;
    for (const w of plan.walls) {
      if (w.levelId !== level.id || isCurved(w)) continue;
      const [a, b] = wallEnds(plan, w);
      const pr = projectOnSegment(p, a, b);
      const lim = w.thickness / 2 + 14 / view.s;
      if (pr.d < lim && (!best || pr.d < best.d)) best = { wallId: w.id, offset: dist(a, pr.point), d: pr.d };
    }
    return best;
  }

  const gridPoint = (raw: Vec) => (shiftDown.current ? raw : v(snapTo(raw.x, plan.settings.gridSnap), snapTo(raw.y, plan.settings.gridSnap)));

  /**
   * Box selection, AutoCAD-style: dragging left-to-right selects what is fully inside the box,
   * dragging right-to-left also selects anything the box touches.
   */
  function boxSelect(m: Extract<Drag, { kind: "marquee" }>): Item[] {
    const a = toW(Math.min(m.sx, m.cx), Math.min(m.sy, m.cy));
    const b = toW(Math.max(m.sx, m.cx), Math.max(m.sy, m.cy));
    const crossing = m.cx < m.sx;
    const inside = (p: Vec) => p.x >= a.x && p.x <= b.x && p.y >= a.y && p.y <= b.y;
    const rect = [a, v(b.x, a.y), b, v(a.x, b.y)];
    const touches = (poly: Vec[]) => {
      if (poly.some(inside) || rect.some((c) => pointInPolygon(c, poly))) return true;
      for (let i = 0; i < poly.length; i++)
        for (let j = 0; j < 4; j++) if (segmentIntersection(poly[i], poly[(i + 1) % poly.length], rect[j], rect[(j + 1) % 4])) return true;
      return false;
    };
    const take = (poly: Vec[]) => (crossing ? touches(poly) : poly.every(inside));
    const out: Item[] = [];
    for (const w of plan.walls) if (w.levelId === level.id && take(wallFootprint(plan, w))) out.push({ kind: "wall", id: w.id });
    for (const o of plan.openings) {
      const w = wallById(plan, o.wallId);
      if (w && w.levelId === level.id && !isCurved(w) && take(openingFootprint(plan, w, o))) out.push({ kind: "opening", id: o.id });
    }
    for (const r of rooms) if (take(r.netPolygon)) out.push({ kind: "room", id: r.room.id });
    for (const n of levelNotes) if (inside(n)) out.push({ kind: "note", id: n.id });
    return out;
  }

  function openMenu(e: React.PointerEvent) {
    const { sx, sy } = local(e);
    openMenuAt(sx, sy);
  }

  function openMenuAt(sx: number, sy: number) {
    const world = toW(sx, sy);
    const target = hit(world);
    let sel = useStore.getState().selection;
    if (target && !sel.some((i) => sameItem(i, target))) {
      select(target);
      sel = [target];
    }
    setMenu({ x: sx, y: sy, world, target, selection: sel });
  }

  // ---- committing ------------------------------------------------------------
  const wallSpec = (bulge = 0) => ({
    thickness: plan.settings.defaultWallThickness,
    height: level.height,
    materialId: plan.materials.find((m) => m.category === "wall")?.id ?? "",
    bulge,
  });

  function placeWallPoint(p: Vec) {
    const d = draft;
    if (!d.wallStart) return setDraft({ ...d, wallStart: p, chainFirst: p, typed: "" });
    if (dist(d.wallStart, p) < 0.02) return;
    const start = d.wallStart;
    apply((pl) => { addWall(pl, level.id, start, p, wallSpec()); });
    const closed = d.chainFirst && dist(d.chainFirst, p) < 0.02;
    setDraft(closed ? { ...d, wallStart: null, chainFirst: null, typed: "" } : { ...d, wallStart: p, typed: "" });
  }

  function commitArc(a: Vec, b: Vec, c: Vec) {
    const sag = snapTo(signedOffsetFromChord(c, a, b), 0.05);
    const bulge = Math.max(-1, Math.min(1, bulgeFromSagitta(a, b, sag)));
    apply((pl) => { addWall(pl, level.id, a, b, wallSpec(bulge)); });
  }

  function commitRoom(points: Vec[]) {
    if (points.length < 3) return;
    const count = plan.rooms.filter((r) => r.levelId === level.id).length + 1;
    const id = uid("r");
    apply((pl) => {
      pl.rooms.push({ id, levelId: level.id, name: `${t("room.default")} ${count}`, source: "manual", polygon: points, floorMaterialId: pl.materials.find((m) => m.category === "floor")?.id ?? "", ceilingMaterialId: pl.materials.find((m) => m.category === "ceiling")?.id ?? null });
    });
    select({ kind: "room", id });
  }

  // ---- pointer handlers -------------------------------------------------------
  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  };

  /** Drop whatever the first finger started (a drag, a box, a pending tap). */
  function cancelInteraction() {
    const dr = drag.current;
    if (dr && (dr.kind === "node" || dr.kind === "move" || dr.kind === "opening" || dr.kind === "label")) useStore.getState().cancelGesture();
    if (dr?.kind === "marquee") setMarquee(null);
    drag.current = null;
    tap.current = null;
    if (longPress.current) clearTimeout(longPress.current);
    longPress.current = null;
  }

  function startPinch() {
    cancelInteraction();
    const [a, b] = [...touches.current.values()];
    pinch.current = { d0: Math.max(1, Math.hypot(b.sx - a.sx, b.sy - a.sy)), mid0: { sx: (a.sx + b.sx) / 2, sy: (a.sy + b.sy) / 2 }, view0: view };
    afterPinch.current = true;
    userMoved.current = true;
  }

  function onPointerDown(e: React.PointerEvent) {
    shiftDown.current = e.shiftKey;
    const { sx, sy } = local(e);
    const raw = toW(sx, sy);
    userMoved.current = true;
    try { (e.target as Element).setPointerCapture?.(e.pointerId); } catch { /* pointer already gone */ }

    setMenu(null);
    if (e.pointerType === "touch") {
      touches.current.set(e.pointerId, { sx, sy });
      if (touches.current.size === 2) return startPinch();
      if (touches.current.size > 2 || afterPinch.current) return;
      if (tool !== "select" && tool !== "pan") {
        // Drawing with a finger: drag to aim (the preview follows), lift to place.
        tap.current = { sx, sy };
        hover(raw);
        return;
      }
      if (tool === "select") {
        longPress.current = setTimeout(() => {
          longPress.current = null;
          if (touches.current.size !== 1) return;
          cancelInteraction();
          openMenuAt(sx, sy);
        }, 550);
      }
    }
    if (e.button === 1 || e.button === 2 || tool === "pan" || spaceDown.current) {
      // Right button: a click opens the context menu, a drag pans.
      drag.current = { kind: "pan", sx, sy, view, right: e.button === 2, moved: false };
      return;
    }
    if (e.button !== 0) return;
    primaryAction(raw, sx, sy, e.shiftKey || e.ctrlKey || e.metaKey);
  }

  /** What a click (or a finger lifted) does with the current tool. */
  function primaryAction(raw: Vec, sx: number, sy: number, multi: boolean) {
    switch (tool) {
      case "select": {
        const h = hit(raw);
        // A room's name label drags on its own (walls, doors and points on top of it still win).
        const lbl = !multi && (!h || h.kind === "room") ? hitLabel(raw) : null;
        if (lbl) {
          select({ kind: "room", id: lbl.room.id });
          useStore.getState().startGesture();
          drag.current = { kind: "label", roomId: lbl.room.id, start: raw, from: lbl.label };
          return;
        }
        if (!h) {
          if (!multi) select(null);
          drag.current = { kind: "marquee", sx, sy, cx: sx, cy: sy, additive: multi };
          return;
        }
        if (multi) return select(h, "toggle");
        const already = selection.some((i) => sameItem(i, h));
        const items = already ? selection : [h];
        if (!already) select(h);
        else useStore.getState().setTab("properties");
        useStore.getState().startGesture();
        if (items.length === 1 && h.kind === "node") drag.current = { kind: "node", id: h.id };
        else if (items.length === 1 && h.kind === "opening") drag.current = { kind: "opening", id: h.id };
        else drag.current = { kind: "move", items, last: gridPoint(raw) };
        return;
      }
      case "wall": {
        const s = snap(raw, draft.wallStart);
        if (draft.typed && draft.wallStart) return placeTyped();
        placeWallPoint(s.p);
        return;
      }
      case "arc": {
        const s = snap(raw, draft.arc.length === 1 ? draft.arc[0] : null);
        if (draft.arc.length < 2) {
          if (draft.arc.length === 1 && dist(draft.arc[0], s.p) < 0.05) return;
          setDraft((d) => ({ ...d, arc: [...d.arc, s.p] }));
        } else {
          commitArc(draft.arc[0], draft.arc[1], raw);
          setDraft((d) => ({ ...d, arc: [] }));
        }
        return;
      }
      case "door":
      case "window": {
        const h = nearestStraightWall(raw);
        if (!h) return;
        let newId: string | null = null;
        apply((pl) => { newId = addOpening(pl, h.wallId, tool, h.offset); });
        if (newId) select({ kind: "opening", id: newId });
        return;
      }
      case "text": {
        addNoteAt(raw);
        return;
      }
      case "room": {
        const s = snap(raw, draft.roomPts[draft.roomPts.length - 1]);
        const first = draft.roomPts[0];
        if (first && draft.roomPts.length >= 3 && dist(first, s.p) < 10 / view.s) {
          commitRoom(draft.roomPts);
          setDraft((d) => ({ ...d, roomPts: [] }));
        } else setDraft((d) => ({ ...d, roomPts: [...d.roomPts, s.p] }));
        return;
      }
    }
  }

  function onPointerMove(e: React.PointerEvent) {
    shiftDown.current = e.shiftKey;
    const { sx, sy } = local(e);
    const raw = toW(sx, sy);
    if (e.pointerType === "touch" && touches.current.has(e.pointerId)) {
      const start = touches.current.get(e.pointerId)!;
      if (longPress.current && Math.hypot(sx - start.sx, sy - start.sy) > 8) {
        clearTimeout(longPress.current);
        longPress.current = null;
      }
      if (pinch.current) {
        touches.current.set(e.pointerId, { sx, sy });
        const [a, b] = [...touches.current.values()];
        const pc = pinch.current;
        const d = Math.max(1, Math.hypot(b.sx - a.sx, b.sy - a.sy));
        const mid = { sx: (a.sx + b.sx) / 2, sy: (a.sy + b.sy) / 2 };
        const s2 = Math.max(8, Math.min(600, pc.view0.s * (d / pc.d0)));
        const wx = pc.mid0.sx / pc.view0.s + pc.view0.ox;
        const wy = pc.mid0.sy / pc.view0.s + pc.view0.oy;
        setView({ s: s2, ox: wx - mid.sx / s2, oy: wy - mid.sy / s2 });
        return;
      }
      if (afterPinch.current) return;
    }
    const dr = drag.current;
    if (dr?.kind === "pan") {
      if (!dr.moved && Math.hypot(sx - dr.sx, sy - dr.sy) < 4) return;
      dr.moved = true;
      userMoved.current = true;
      setView({ ...dr.view, ox: dr.view.ox - (sx - dr.sx) / dr.view.s, oy: dr.view.oy - (sy - dr.sy) / dr.view.s });
      return;
    }
    if (dr?.kind === "marquee") {
      dr.cx = sx;
      dr.cy = sy;
      setMarquee({ ...dr });
      return;
    }
    if (dr?.kind === "node") {
      const s = snap(raw, null, dr.id);
      apply((pl) => { const n = nodeById(pl, dr.id); if (n) { n.x = s.p.x; n.y = s.p.y; } }, { transient: true });
      setDraft((d) => ({ ...d, snap: s, cursor: s.p }));
      return;
    }
    if (dr?.kind === "label") {
      const info = rooms.find((r) => r.room.id === dr.roomId);
      const p = add(dr.from, sub(raw, dr.start));
      if (!info || !pointInPolygon(p, info.netPolygon)) return;
      const off = sub(p, info.labelBase);
      apply((pl) => { const r = pl.rooms.find((x) => x.id === dr.roomId); if (r) r.labelOffset = off; }, { transient: true });
      return;
    }
    if (dr?.kind === "move") {
      const p = gridPoint(raw);
      const delta = sub(p, dr.last);
      if (len(delta) < 1e-9) return;
      dr.last = p;
      // Everything selected moves together: wall end points, loose points, hand-drawn rooms,
      // and (for detected rooms) the walls around them.
      const nodeIds = new Set<Id>();
      const roomIds = new Set<Id>();
      const noteIds = new Set(dr.items.filter((i) => i.kind === "note").map((i) => i.id));
      const addWallNodes = (wid: Id) => { const w = wallById(plan, wid); if (w) { nodeIds.add(w.a); nodeIds.add(w.b); } };
      for (const it of dr.items) {
        if (it.kind === "node") nodeIds.add(it.id);
        if (it.kind === "wall") addWallNodes(it.id);
        if (it.kind === "room") {
          const info = rooms.find((r) => r.room.id === it.id);
          if (info?.room.source === "manual") roomIds.add(it.id);
          else info?.wallIds.forEach(addWallNodes);
        }
      }
      apply((pl) => {
        for (const n of pl.nodes) if (nodeIds.has(n.id)) { n.x += delta.x; n.y += delta.y; }
        for (const r of pl.rooms) if (roomIds.has(r.id) && r.polygon) r.polygon = r.polygon.map((q) => add(q, delta));
        for (const n of pl.notes ?? []) if (noteIds.has(n.id)) { n.x += delta.x; n.y += delta.y; }
      }, { transient: true });
      return;
    }
    if (dr?.kind === "opening") {
      apply((pl) => {
        const o = pl.openings.find((x) => x.id === dr.id);
        const w = o && wallById(pl, o.wallId);
        if (!o || !w) return;
        const [a, b] = wallEnds(pl, w);
        const pr = projectOnSegment(raw, a, b);
        const off = fitOpeningOffset(pl, w, o.width, snapTo(dist(a, pr.point), shiftDown.current ? 0 : 0.05), o.id);
        if (off !== null) o.offset = off;
      }, { transient: true });
      return;
    }

    hover(raw);
  }

  /** Previews that follow the pointer (or the finger, when aiming before lifting it). */
  function hover(raw: Vec) {
    if (tool === "wall") {
      const s = snap(raw, draft.wallStart);
      setDraft((d) => ({ ...d, cursor: s.p, snap: s }));
    } else if (tool === "arc") {
      const s = draft.arc.length === 2 ? { p: raw, kind: "free" as const } : snap(raw, draft.arc[0]);
      setDraft((d) => ({ ...d, cursor: s.p, snap: s }));
    } else if (tool === "room") {
      const s = snap(raw, draft.roomPts[draft.roomPts.length - 1]);
      setDraft((d) => ({ ...d, cursor: s.p, snap: s }));
    } else if (tool === "door" || tool === "window") {
      const h = nearestStraightWall(raw);
      let ho: Draft["hoverOpening"] = null;
      if (h) {
        const w = wallById(plan, h.wallId)!;
        const d = OPENING_DEFAULTS[tool];
        // Short walls and gaps get a narrower opening instead of none.
        const fit = fitOpening(plan, w, d.width, h.offset, d.minWidth);
        if (fit) ho = { wallId: h.wallId, ...fit };
      }
      setDraft((d) => ({ ...d, hoverOpening: ho, cursor: raw }));
    } else if (tool === "select") {
      const h = hit(raw);
      const grab = h?.kind === "note" || ((!h || h.kind === "room") && !!hitLabel(raw));
      setDraft((d) => ({ ...d, hoverNode: h?.kind === "node" ? h.id : null, hoverGrab: grab, cursor: raw }));
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    if (e.pointerType === "touch") {
      touches.current.delete(e.pointerId);
      if (longPress.current) { clearTimeout(longPress.current); longPress.current = null; }
      if (touches.current.size < 2) pinch.current = null;
      if (afterPinch.current) {
        if (touches.current.size === 0) afterPinch.current = false;
        return;
      }
      if (tap.current) {
        tap.current = null;
        if (e.type === "pointerup") {
          const { sx, sy } = local(e);
          primaryAction(toW(sx, sy), sx, sy, false);
        }
        return;
      }
    }
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    if (dr.kind === "pan") {
      if (dr.right && !dr.moved) openMenu(e);
      return;
    }
    if (dr.kind === "marquee") {
      setMarquee(null);
      if (Math.hypot(dr.cx - dr.sx, dr.cy - dr.sy) > 4) select(boxSelect(dr), dr.additive ? "add" : "replace");
      return;
    }
    if (dr.kind === "node") apply((pl) => mergeNodeIfOverlapping(pl, dr.id), { transient: true });
    useStore.getState().endGesture();
    setDraft((d) => ({ ...d, snap: null }));
  }

  function onDoubleClick(e: React.MouseEvent) {
    setDraft((d) => ({ ...d, wallStart: null, chainFirst: null }));
    if (tool !== "select") return;
    const { sx, sy } = local(e);
    const h = hit(toW(sx, sy));
    if (h?.kind === "note") editNote(h.id);
  }

  function placeTyped() {
    const d = draft;
    if (!d.wallStart || !d.cursor) return;
    const L = parseFloat(d.typed.replace(",", "."));
    if (!(L > 0)) return;
    const dir = norm(sub(d.cursor, d.wallStart));
    if (len(dir) < 1e-9) return;
    placeWallPoint(add(d.wallStart, scale(dir, L)));
  }

  // Keyboard: typed lengths, Enter, Escape.
  useEffect(() => {
    const isField = (el: EventTarget | null) => el instanceof HTMLElement && (el.tagName === "INPUT" || el.tagName === "SELECT" || el.tagName === "TEXTAREA");
    const down = (e: KeyboardEvent) => {
      shiftDown.current = e.shiftKey;
      if (isField(e.target)) return;
      if (e.code === "Space") spaceDown.current = true;
      if (e.key === "Escape") {
        setDraft((d) => ({ ...emptyDraft, cursor: d.cursor }));
        if (tool === "select") select(null);
        setMenu(null);
      }
      if (tool === "wall" && draft.wallStart) {
        if (/^[0-9.,]$/.test(e.key)) { setDraft((d) => ({ ...d, typed: d.typed + e.key })); e.preventDefault(); }
        else if (e.key === "Backspace" && draft.typed) { setDraft((d) => ({ ...d, typed: d.typed.slice(0, -1) })); e.preventDefault(); e.stopPropagation(); }
        else if (e.key === "Enter") { if (draft.typed) placeTyped(); else setDraft((d) => ({ ...d, wallStart: null, chainFirst: null })); }
      }
      if (tool === "room" && e.key === "Enter" && draft.roomPts.length >= 3) {
        commitRoom(draft.roomPts);
        setDraft((d) => ({ ...d, roomPts: [] }));
      }
    };
    const up = (e: KeyboardEvent) => {
      shiftDown.current = e.shiftKey;
      if (e.code === "Space") spaceDown.current = false;
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up);
    return () => { window.removeEventListener("keydown", down, true); window.removeEventListener("keyup", up); };
  });

  // ---- rendering -------------------------------------------------------------
  const gridLines = useMemo(() => {
    const out: JSX.Element[] = [];
    const w0 = toW(0, 0);
    const w1 = toW(size.w, size.h);
    const minor = view.s > 90 ? 0.1 : view.s > 25 ? 0.5 : 1;
    const major = view.s > 12 ? 1 : 5;
    const step = minor;
    const count = ((w1.x - w0.x) / step) + ((w1.y - w0.y) / step);
    if (count > 1200) return out;
    for (let x = Math.floor(w0.x / step) * step; x <= w1.x; x += step) {
      const isMajor = Math.abs(x / major - Math.round(x / major)) < 1e-6;
      const sx = (x - view.ox) * view.s;
      out.push(<line key={`x${x.toFixed(2)}`} x1={sx} y1={0} x2={sx} y2={size.h} className={isMajor ? "grid-major" : "grid-minor"} />);
    }
    for (let y = Math.floor(w0.y / step) * step; y <= w1.y; y += step) {
      const isMajor = Math.abs(y / major - Math.round(y / major)) < 1e-6;
      const sy = (y - view.oy) * view.s;
      out.push(<line key={`y${y.toFixed(2)}`} x1={0} y1={sy} x2={size.w} y2={sy} className={isMajor ? "grid-major" : "grid-minor"} />);
    }
    return out;
  }, [view, size, toW]);

  const selectedWall = selection.length === 1 && selection[0].kind === "wall" ? wallById(plan, selection[0].id) : undefined;
  const selectedNode = selection.length === 1 && selection[0].kind === "node" ? nodeById(plan, selection[0].id) : undefined;

  const dimsOn = plan.settings.showDimensions !== false;
  const showsDim = (w: Wall) => dimsOn && !w.hideDimension;

  /**
   * Architectural dimension line for a wall: drawn outside the house when one side is outdoors,
   * on the outer side of a curve, with extension lines and slash ticks. Skipped when too short on screen.
   */
  function renderDimension(w: Wall) {
    const [a, b] = wallEnds(plan, w);
    const A = toS(a);
    const B = toS(b);
    const L = Math.hypot(B.x - A.x, B.y - A.y);
    if (L < 36) return null;
    const u = { x: (B.x - A.x) / L, y: (B.y - A.y) / L };
    let sign = 1;
    let base = (w.thickness / 2) * view.s;
    if (isCurved(w)) {
      const sag = (w.bulge * dist(a, b)) / 2; // positive bends toward the left of a→b
      sign = sag > 0 ? 1 : -1;
      base += Math.abs(sag) * view.s;
    } else {
      // Draw on the side that is most "outside": no room at all, then an open room (balcony), then indoors.
      const outside = (side: "left" | "right") => {
        const f = faces.find((x) => x.wallId === w.id && x.side === side);
        return !f || !f.roomId ? 2 : f.outdoor ? 1 : 0;
      };
      if (outside("right") > outside("left")) sign = -1;
    }
    const n = { x: -u.y * sign, y: u.x * sign };
    const at = (q: Vec, k: number, along = 0) => ({ x: q.x + n.x * k + u.x * along, y: q.y + n.y * k + u.y * along });
    const off = base + 16;
    const D1 = at(A, off);
    const D2 = at(B, off);
    const tick = (q: Vec) => {
      const t1 = { x: q.x - (u.x + n.x) * 4, y: q.y - (u.y + n.y) * 4 };
      const t2 = { x: q.x + (u.x + n.x) * 4, y: q.y + (u.y + n.y) * 4 };
      return <line x1={t1.x} y1={t1.y} x2={t2.x} y2={t2.y} className="dim-line dim-tick" />;
    };
    const text = fmt.m(isCurved(w) ? wallLength(plan, w) : dist(a, b));
    let ang = (Math.atan2(u.y, u.x) * 180) / Math.PI;
    if (ang > 90) ang -= 180;
    if (ang <= -90) ang += 180;
    const mid = at({ x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 }, off);
    const e1 = at(A, base + 4);
    const e2 = at(B, base + 4);
    const x1 = at(A, off + 5);
    const x2 = at(B, off + 5);
    return (
      <g key={`dim${w.id}`}>
        <line x1={e1.x} y1={e1.y} x2={x1.x} y2={x1.y} className="dim-line dim-ext" />
        <line x1={e2.x} y1={e2.y} x2={x2.x} y2={x2.y} className="dim-line dim-ext" />
        <line x1={D1.x} y1={D1.y} x2={D2.x} y2={D2.y} className="dim-line" />
        {tick(D1)}
        {tick(D2)}
        {L > text.length * 6.8 + 14 && (
          <text x={mid.x} y={mid.y} transform={`rotate(${ang} ${mid.x} ${mid.y})`} textAnchor="middle" dominantBaseline="central" className="dim-text">{text}</text>
        )}
      </g>
    );
  }

  /** Line just inside a wall face, used to draw its finish. */
  function faceLine(f: WallFace): Vec[] {
    const w = wallById(plan, f.wallId)!;
    const off = Math.max(0, w.thickness / 2 - 0.03);
    if (isCurved(w)) return facePolyline(plan, w, f.side, off);
    const { a, u, n } = wallFrame(plan, w);
    const [s0, s1] = faceSpan(plan, w, f);
    const k = f.side === "left" ? off : -off;
    return [v(a.x + u.x * s0 + n.x * k, a.y + u.y * s0 + n.y * k), v(a.x + u.x * s1 + n.x * k, a.y + u.y * s1 + n.y * k)];
  }

  function roomFill(r: RoomInfo) {
    return materialById(plan, r.room.floorMaterialId)?.color ?? "#eee";
  }

  function renderOpening(planRef: Plan, oId: Id, ghost = false) {
    const o = planRef.openings.find((x) => x.id === oId)!;
    const w = wallById(planRef, o.wallId);
    if (!w || isCurved(w)) return null;
    const f = wallFrame(planRef, w);
    const fp = openingFootprint(planRef, w, o, 0.002);
    const selected = !ghost && isSel("opening", o.id);
    const stroke = selected ? ACCENT : "var(--neutral-12)";
    const s0 = o.offset - o.width / 2;
    const s1 = o.offset + o.width / 2;
    const ht = w.thickness / 2;
    const at = (s: number, n: number) => toS(add(add(f.a, scale(f.u, s)), scale(f.n, n)));
    if (o.type === "window") {
      const a1 = at(s0, ht * 0.35), b1 = at(s1, ht * 0.35), a2 = at(s0, -ht * 0.35), b2 = at(s1, -ht * 0.35);
      return (
        <g key={o.id} opacity={ghost ? 0.25 : 1}>
          <polygon points={pts(fp)} className="opening-gap" stroke={selected ? ACCENT : "var(--neutral-12)"} strokeWidth={selected ? 2 : 1} />
          <line x1={a1.x} y1={a1.y} x2={b1.x} y2={b1.y} stroke={stroke} strokeWidth={1.2} />
          <line x1={a2.x} y1={a2.y} x2={b2.x} y2={b2.y} stroke={stroke} strokeWidth={1.2} />
        </g>
      );
    }
    const leafW = selected ? 2.4 : 1.6;
    const style = o.style ?? "swing";
    if (style === "sliding") {
      // Two panels running in the wall, overlapping in the middle, with arrows showing the slide.
      const ov = Math.min(0.06, o.width * 0.06);
      const k = ht * 0.3;
      const p1 = [at(s0, k), at(o.offset + ov, k)];
      const p2 = [at(o.offset - ov, -k), at(s1, -k)];
      const arrow = (from: number, to: number, n: number) => {
        const a = at(from, n), b = at(to, n), d = Math.sign(to - from);
        const h1 = at(to - d * 0.06, n + 0.035), h2 = at(to - d * 0.06, n - 0.035);
        return <path d={`M ${a.x} ${a.y} L ${b.x} ${b.y} M ${h1.x} ${h1.y} L ${b.x} ${b.y} L ${h2.x} ${h2.y}`} fill="none" stroke={stroke} strokeWidth={1} />;
      };
      const q = o.width / 4;
      return (
        <g key={o.id} opacity={ghost ? 0.25 : 1}>
          <polygon points={pts(fp)} className="opening-gap" stroke={selected ? ACCENT : "var(--neutral-12)"} strokeWidth={selected ? 2 : 1} />
          <line x1={p1[0].x} y1={p1[0].y} x2={p1[1].x} y2={p1[1].y} stroke={stroke} strokeWidth={leafW + 0.6} />
          <line x1={p2[0].x} y1={p2[0].y} x2={p2[1].x} y2={p2[1].y} stroke={stroke} strokeWidth={leafW + 0.6} />
          {o.width * view.s > 50 && arrow(o.offset - q * 0.4, o.offset + q, ht + 0.12)}
          {o.width * view.s > 50 && arrow(o.offset + q * 0.4, o.offset - q, -ht - 0.12)}
        </g>
      );
    }
    const side = o.flip ? -1 : 1;
    /** One hinged leaf: hinge at `sh`, closing toward `sc`, `w` wide. */
    const leaf = (sh: number, sc: number, w: number, key: string) => {
      const hinge = at(sh, side * ht);
      const tip = at(sh, side * (ht + w));
      const close = at(sc, side * ht);
      const r = w * view.s;
      const sweep = cross(sub(tip, hinge), sub(close, hinge)) > 0 ? 1 : 0;
      return (
        <g key={key}>
          <line x1={hinge.x} y1={hinge.y} x2={tip.x} y2={tip.y} stroke={stroke} strokeWidth={leafW} />
          <path d={`M ${tip.x} ${tip.y} A ${r} ${r} 0 0 ${sweep} ${close.x} ${close.y}`} fill="none" stroke={stroke} strokeWidth={1} strokeDasharray="4 3" />
        </g>
      );
    };
    const [sh, sc] = o.hingeEnd ? [s1, s0] : [s0, s1];
    return (
      <g key={o.id} opacity={ghost ? 0.25 : 1}>
        <polygon points={pts(fp)} className="opening-gap" stroke="none" />
        {style === "double"
          ? [leaf(s0, o.offset, o.width / 2, "a"), leaf(s1, o.offset, o.width / 2, "b")]
          : leaf(sh, sc, o.width, "a")}
      </g>
    );
  }

  const drawingLength = (() => {
    if (tool === "wall" && draft.wallStart && draft.cursor) return dist(draft.wallStart, draft.cursor);
    if (tool === "arc" && draft.arc.length === 1 && draft.cursor) return dist(draft.arc[0], draft.cursor);
    if (tool === "arc" && draft.arc.length === 2 && draft.cursor) {
      const [a, b] = draft.arc;
      return curveLength(a, b, Math.max(-1, Math.min(1, bulgeFromSagitta(a, b, snapTo(signedOffsetFromChord(draft.cursor, a, b), 0.05)))));
    }
    return null;
  })();

  const cursorS = draft.cursor ? toS(draft.cursor) : null;
  const cursorStyle = tool === "pan" || drag.current?.kind === "pan" ? "grab" : tool === "select" ? (draft.hoverNode || draft.hoverGrab ? "move" : "default") : tool === "text" ? "text" : "crosshair";

  return (
    <div ref={wrapRef} className="editor2d">
      <svg ref={svgRef} width={size.w} height={size.h} style={{ cursor: cursorStyle }} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp} onPointerLeave={() => setDraft((d) => ({ ...d, hoverOpening: null }))} onContextMenu={(e) => e.preventDefault()} onDoubleClick={onDoubleClick}>
        <g>{gridLines}</g>

        {/* Level below as a ghost, for alignment */}
        {below && below.visible && (
          <g opacity={0.22} pointerEvents="none">
            {plan.walls.filter((w) => w.levelId === below.id).map((w) => <polygon key={w.id} points={pts(wallFootprint(plan, w))} fill="var(--neutral-11)" />)}
          </g>
        )}

        {/* Rooms */}
        {rooms.map((r) => {
          const selected = isSel("room", r.room.id);
          return <polygon key={r.room.id} points={pts(r.netPolygon)} fill={roomFill(r)} fillOpacity={selected ? 0.75 : 0.45} stroke={selected ? ACCENT : r.room.source === "manual" ? "var(--neutral-9)" : "none"} strokeWidth={selected ? 2 : 1} strokeDasharray={r.room.source === "manual" ? "6 4" : undefined} />;
        })}

        {/* Walls */}
        {plan.walls.filter((w) => w.levelId === level.id).map((w) => {
          const selected = isSel("wall", w.id);
          return <polygon key={w.id} points={pts(wallFootprint(plan, w))} className={selected ? "wall wall-selected" : "wall"} />;
        })}

        {/* Wall finishes: a lining inside the wall on each finished side (dashed when it stops below the ceiling) */}
        <g pointerEvents="none">
          {faces.map((f) => {
            if (!f.finish.materialId) return null;
            const w = wallById(plan, f.wallId)!;
            const full = finishHeight(f.finish, w.height) >= w.height - 1e-6;
            return <polyline key={`${f.wallId}:${f.side}`} points={pts(faceLine(f))} fill="none" stroke={materialById(plan, f.finish.materialId)?.color ?? "#cfe0e6"} strokeWidth={Math.max(2, 0.05 * view.s)} strokeDasharray={full ? undefined : `${Math.max(4, 0.15 * view.s)} ${Math.max(3, 0.08 * view.s)}`} />;
          })}
          {hoverFace && (() => {
            const f = faces.find((x) => x.wallId === hoverFace.wallId && x.side === hoverFace.side);
            return f ? <polyline points={pts(faceLine(f))} fill="none" stroke={ACCENT} strokeWidth={Math.max(3, 0.06 * view.s)} strokeLinecap="round" /> : null;
          })()}
        </g>

        {/* Openings */}
        {plan.openings.filter((o) => wallById(plan, o.wallId)?.levelId === level.id).map((o) => renderOpening(plan, o.id))}

        {/* Dimension lines */}
        {dimsOn && (
          <g pointerEvents="none" className="dims">
            {plan.walls.filter((w) => w.levelId === level.id && showsDim(w)).map(renderDimension)}
          </g>
        )}

        {/* Room labels */}
        {rooms.map((r) => {
          const b = labelBox(r);
          if (!b) return null;
          const { p } = b;
          return (
            <g key={`lbl${r.room.id}`} pointerEvents="none">
              {isSel("room", r.room.id) && <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={6} className="label-box" />}
              <g className="room-label" transform={`translate(${p.x},${p.y})`}>
                <text y={-4} textAnchor="middle" className="room-name">{r.room.name}</text>
                <text y={13} textAnchor="middle" className="room-area">{fmt.m2(r.netArea)}</text>
              </g>
            </g>
          );
        })}

        {/* Text notes */}
        {levelNotes.map((n) => {
          const b = noteBox(n);
          const lh = b.fs * 1.25;
          return (
            <g key={n.id} pointerEvents="none">
              {isSel("note", n.id) && <rect x={b.x} y={b.y} width={b.w} height={b.h} rx={4} className="label-box" />}
              <text y={b.c.y - ((b.lines.length - 1) * lh) / 2} fontSize={b.fs} textAnchor="middle" dominantBaseline="central" className="note-text">
                {b.lines.map((l, i) => <tspan key={i} x={b.c.x} dy={i === 0 ? 0 : lh}>{l || " "}</tspan>)}
              </text>
            </g>
          );
        })}

        {/* Selected wall: length + endpoint handles */}
        {selectedWall && (() => {
          const [a, b] = wallEnds(plan, selectedWall);
          const L = wallLength(plan, selectedWall);
          const mid = curvePoints(a, b, selectedWall.bulge);
          const m = toS(mid[Math.floor(mid.length / 2)] ?? a);
          return (
            <g pointerEvents="none">
              {!showsDim(selectedWall) && <DimLabel x={m.x} y={m.y - 16} text={fmt.m(L)} />}
              {[a, b].map((p, i) => { const q = toS(p); return <circle key={i} cx={q.x} cy={q.y} r={5} className="handle" />; })}
            </g>
          );
        })()}

        {/* Node hover in select mode */}
        {tool === "select" && draft.hoverNode && (() => {
          const n = nodeById(plan, draft.hoverNode);
          if (!n) return null;
          const q = toS(n);
          return <circle cx={q.x} cy={q.y} r={6} className="handle" pointerEvents="none" />;
        })()}
        {selectedNode && (() => { const q = toS(selectedNode); return <circle cx={q.x} cy={q.y} r={6} className="handle handle-active" pointerEvents="none" />; })()}

        {/* Box selection */}
        {marquee && (
          <rect x={Math.min(marquee.sx, marquee.cx)} y={Math.min(marquee.sy, marquee.cy)} width={Math.abs(marquee.cx - marquee.sx)} height={Math.abs(marquee.cy - marquee.sy)} className={marquee.cx < marquee.sx ? "marquee marquee-crossing" : "marquee"} pointerEvents="none" />
        )}

        {/* Wall preview */}
        {tool === "wall" && draft.wallStart && draft.cursor && (() => {
          const end = draft.typed && len(sub(draft.cursor, draft.wallStart)) > 1e-9
            ? add(draft.wallStart, scale(norm(sub(draft.cursor, draft.wallStart)), parseFloat(draft.typed.replace(",", ".")) || 0))
            : draft.cursor;
          const a = toS(draft.wallStart);
          const b = toS(end);
          return (
            <g pointerEvents="none">
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="preview-line" strokeWidth={Math.max(2, plan.settings.defaultWallThickness * view.s)} />
              <circle cx={a.x} cy={a.y} r={4} className="handle" />
            </g>
          );
        })()}

        {/* Arc preview */}
        {tool === "arc" && draft.arc.length > 0 && draft.cursor && (() => {
          const [a, b] = draft.arc;
          if (draft.arc.length === 1) {
            const p = toS(a), q = toS(draft.cursor);
            return <line x1={p.x} y1={p.y} x2={q.x} y2={q.y} className="preview-line thin" pointerEvents="none" />;
          }
          const bulge = Math.max(-1, Math.min(1, bulgeFromSagitta(a, b, snapTo(signedOffsetFromChord(draft.cursor, a, b), 0.05))));
          return <polyline points={pts(curvePoints(a, b, bulge))} fill="none" className="preview-line" strokeWidth={Math.max(2, plan.settings.defaultWallThickness * view.s)} pointerEvents="none" />;
        })()}

        {/* Manual room preview */}
        {tool === "room" && draft.roomPts.length > 0 && (
          <g pointerEvents="none">
            <polyline points={pts([...draft.roomPts, ...(draft.cursor ? [draft.cursor] : [])])} className="preview-room" />
            {draft.roomPts.map((p, i) => { const q = toS(p); return <circle key={i} cx={q.x} cy={q.y} r={i === 0 ? 6 : 3.5} className="handle" />; })}
          </g>
        )}

        {/* Opening preview */}
        {(tool === "door" || tool === "window") && draft.hoverOpening && (() => {
          const w = wallById(plan, draft.hoverOpening.wallId)!;
          const d = OPENING_DEFAULTS[tool];
          const ho = draft.hoverOpening;
          const fake = { id: "preview", wallId: w.id, type: tool, offset: ho.offset, width: ho.width, height: d.height, sill: d.sill, flip: false, materialId: "" };
          const c = cursorS ?? toS(wallFrame(plan, w).a);
          return (
            <g pointerEvents="none">
              <polygon points={pts(openingFootprint(plan, w, fake, 0.03))} className="preview-opening" />
              <DimLabel x={c.x + 16} y={c.y - 18} text={fmt.m(ho.width)} anchor="start" />
            </g>
          );
        })()}

        {/* Snap indicator + live length */}
        {cursorS && tool !== "select" && tool !== "pan" && tool !== "door" && tool !== "window" && (
          <g pointerEvents="none">
            {draft.snap?.kind === "node" && <rect x={cursorS.x - 6} y={cursorS.y - 6} width={12} height={12} className="snap-node" />}
            {draft.snap?.kind === "wall" && <path d={`M ${cursorS.x - 6} ${cursorS.y + 5} L ${cursorS.x} ${cursorS.y - 6} L ${cursorS.x + 6} ${cursorS.y + 5} Z`} className="snap-node" />}
            {(draft.snap?.kind === "grid" || draft.snap?.kind === "angle" || draft.snap?.kind === "free") && <circle cx={cursorS.x} cy={cursorS.y} r={3} className="snap-dot" />}
            {drawingLength !== null && <DimLabel x={cursorS.x + 16} y={cursorS.y - 18} text={draft.typed ? `${t("hint.typing")}: ${draft.typed} m` : fmt.m(drawingLength)} anchor="start" />}
          </g>
        )}
      </svg>
      <ScaleBar pxPerM={view.s} />
      {menu && <ContextMenu state={menu} items={buildMenu(menu, t, fit)} onClose={() => setMenu(null)} />}
    </div>
  );
}

function DimLabel({ x, y, text, anchor = "middle" }: { x: number; y: number; text: string; anchor?: "middle" | "start" }) {
  const w = text.length * 7.4 + 14;
  const rx = anchor === "middle" ? x - w / 2 : x;
  return (
    <g className="dim-label">
      <rect x={rx} y={y - 11} width={w} height={22} rx={11} />
      <text x={rx + w / 2} y={y + 4} textAnchor="middle">{text}</text>
    </g>
  );
}

function ScaleBar({ pxPerM }: { pxPerM: number }) {
  const candidates = [0.5, 1, 2, 5, 10, 20];
  const m = candidates.find((c) => c * pxPerM >= 60) ?? 20;
  return (
    <div className="scalebar">
      <div className="scalebar-bar" style={{ width: m * pxPerM }} />
      <span>{m} m</span>
    </div>
  );
}
