import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Vec } from "../core/types";
import { canJoinAtNode, isCurved, wallById } from "../core/plan";
import { useStore, type Item } from "../store/store";
import { addNoteAt, addOpeningAt, convertOpening, deleteItems, editNote, flipOpening, resetRoomLabel, joinAtNode, mergeSelectedRooms, selectAllOnLevel, setDimensionsVisible, setWallDimensions, splitWallAt, straightenWall } from "../store/actions";
import type { MsgKey } from "../i18n";

export interface MenuState {
  /** Position inside the editor, in pixels. */
  x: number;
  y: number;
  /** Plan point under the cursor. */
  world: Vec;
  /** What was right-clicked (null = empty space). */
  target: Item | null;
  selection: Item[];
}

export type MenuEntry = { label: string; onSelect: () => void; danger?: boolean; shortcut?: string; disabled?: boolean; title?: string } | "sep";

/** The options depend on what was clicked and what is selected. */
export function buildMenu(m: MenuState, t: (k: MsgKey) => string, fit: () => void): MenuEntry[] {
  const { plan, undo, redo, past, future, setTab } = useStore.getState();
  const sel = m.selection;
  const out: MenuEntry[] = [];
  const del = (items: Item[]) => ({ label: items.length > 1 ? t("menu.deleteN").replace("{n}", String(items.length)) : t("menu.delete"), onSelect: () => deleteItems(items), danger: true, shortcut: "Del" });
  const props = { label: t("menu.properties"), onSelect: () => setTab("properties") };
  const dimsOn = plan.settings.showDimensions !== false;
  /** Show/hide the dimensions of the given walls. */
  const wallDims = (ids: string[]): MenuEntry => {
    const anyShown = dimsOn && ids.some((id) => !wallById(plan, id)?.hideDimension);
    const n = ids.length;
    const key = anyShown ? (n > 1 ? "dim.hideN" : "dim.hideWall") : n > 1 ? "dim.showN" : "dim.showWall";
    return { label: t(key).replace("{n}", String(n)), onSelect: () => setWallDimensions(ids, !anyShown) };
  };

  if (sel.length > 1) {
    const rooms = sel.filter((i) => i.kind === "room");
    if (rooms.length >= 2) out.push({ label: t("menu.mergeRooms"), onSelect: mergeSelectedRooms, title: t("merge.hint") }, "sep");
    const walls = sel.filter((i) => i.kind === "wall").map((i) => i.id);
    if (walls.length) out.push(wallDims(walls), "sep");
    out.push(props, del(sel));
    return out;
  }

  const target = m.target ?? sel[0] ?? null;
  if (!target) {
    out.push(
      { label: t("menu.selectAll"), onSelect: selectAllOnLevel, shortcut: "Ctrl+A" },
      { label: t("menu.addText"), onSelect: () => addNoteAt(m.world) },
      { label: t("action.fitView"), onSelect: fit },
      { label: t(dimsOn ? "dim.hideAll" : "dim.showAll"), onSelect: () => setDimensionsVisible(!dimsOn) },
      "sep",
      { label: t("action.undo"), onSelect: undo, shortcut: "Ctrl+Z", disabled: !past.length },
      { label: t("action.redo"), onSelect: redo, shortcut: "Ctrl+Y", disabled: !future.length },
    );
    return out;
  }

  if (target.kind === "wall") {
    const w = wallById(plan, target.id);
    if (w && !isCurved(w)) {
      out.push(
        { label: t("menu.addDoorHere"), onSelect: () => addOpeningAt(w.id, "door", m.world) },
        { label: t("menu.addWindowHere"), onSelect: () => addOpeningAt(w.id, "window", m.world) },
        { label: t("menu.splitWall"), onSelect: () => splitWallAt(w.id) },
      );
    }
    if (w && isCurved(w)) out.push({ label: t("menu.straighten"), onSelect: () => straightenWall(w.id) });
    if (w) out.push(wallDims([w.id]));
    out.push("sep", props, del([target]));
  } else if (target.kind === "opening") {
    const o = plan.openings.find((x) => x.id === target.id);
    const style = o?.style ?? "swing";
    if (o?.type === "door" && style !== "sliding") out.push({ label: t("menu.flip"), onSelect: () => flipOpening(o.id, "side") });
    if (o?.type === "door" && style === "swing") out.push({ label: t("menu.flipHinge"), onSelect: () => flipOpening(o.id, "hinge") });
    if (o) out.push({ label: t(o.type === "door" ? "menu.toWindow" : "menu.toDoor"), onSelect: () => convertOpening(o.id) });
    out.push("sep", props, del([target]));
  } else if (target.kind === "room") {
    const r = plan.rooms.find((x) => x.id === target.id);
    if (r?.labelOffset) out.push({ label: t("room.resetLabel"), onSelect: () => resetRoomLabel(r.id) }, "sep");
    out.push(props);
    if (r?.source === "manual") out.push("sep", del([target]));
  } else if (target.kind === "note") {
    out.push({ label: t("note.edit"), onSelect: () => editNote(target.id) }, "sep", del([target]));
  } else if (target.kind === "node") {
    if (canJoinAtNode(plan, target.id)) out.push({ label: t("menu.joinWalls"), onSelect: () => joinAtNode(target.id) }, "sep");
    out.push({ ...del([target]), label: t("menu.deletePoint") });
  }
  return out;
}

export function ContextMenu({ state, items, onClose }: { state: MenuState; items: MenuEntry[]; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x: state.x, y: state.y });

  // Keep the menu inside the editor.
  useLayoutEffect(() => {
    const el = ref.current;
    const parent = el?.parentElement;
    if (!el || !parent) return;
    const x = Math.min(state.x, parent.clientWidth - el.offsetWidth - 8);
    const y = Math.min(state.y, parent.clientHeight - el.offsetHeight - 8);
    setPos({ x: Math.max(8, x), y: Math.max(8, y) });
  }, [state.x, state.y]);

  useEffect(() => {
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("keydown", key);
    window.addEventListener("wheel", onClose, { passive: true });
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("keydown", key);
      window.removeEventListener("wheel", onClose);
    };
  }, [onClose]);

  if (!items.length) return null;
  return (
    <div ref={ref} className="ctx-menu" role="menu" style={{ left: pos.x, top: pos.y }} onContextMenu={(e) => e.preventDefault()}>
      {items.map((it, i) =>
        it === "sep" ? (
          <div key={`s${i}`} className="ctx-sep" />
        ) : (
          <button key={it.label} role="menuitem" className={`ctx-item ${it.danger ? "is-danger" : ""}`} disabled={it.disabled} title={it.title} onClick={() => { onClose(); it.onSelect(); }}>
            <span>{it.label}</span>
            {it.shortcut && <span className="ctx-key">{it.shortcut}</span>}
          </button>
        ),
      )}
    </div>
  );
}
