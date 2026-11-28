import { useStore, type Item } from "./store";
import type { DoorStyle, Id, Vec } from "../core/types";
import { dist, projectOnSegment } from "../core/geometry";
import { addOpening, deleteWall, DOOR_STYLE_WIDTH, fitOpening, joinWallsAtNode, removeOrphanNodes, splitWallInHalf, uid, wallById, wallEnds } from "../core/plan";
import { mergeRooms } from "../core/rooms";
import { translate, type MsgKey } from "../i18n/messages";

const tr = (key: MsgKey) => translate(useStore.getState().locale, key);

export function deleteItems(items: Item[]) {
  if (!items.length) return;
  const { apply, select } = useStore.getState();
  apply((d) => {
    const ids = (k: Item["kind"]) => new Set(items.filter((i) => i.kind === k).map((i) => i.id));
    const openings = ids("opening");
    const rooms = ids("room");
    const walls = ids("wall");
    const nodes = ids("node");
    const notes = ids("note");
    d.openings = d.openings.filter((o) => !openings.has(o.id));
    if (d.notes) d.notes = d.notes.filter((n) => !notes.has(n.id));
    d.rooms = d.rooms.filter((r) => !(rooms.has(r.id) && r.source === "manual"));
    for (const w of d.walls.filter((x) => nodes.has(x.a) || nodes.has(x.b))) walls.add(w.id);
    for (const id of walls) deleteWall(d, id);
    removeOrphanNodes(d);
  });
  select(null);
}

export function deleteSelection() {
  deleteItems(useStore.getState().selection);
}

export function mergeSelectedRooms() {
  const { selection, apply, select, notify } = useStore.getState();
  const roomIds = selection.filter((i) => i.kind === "room").map((i) => i.id);
  let result: ReturnType<typeof mergeRooms> | null = null;
  apply((d) => {
    result = mergeRooms(d, roomIds);
  });
  const r = result as ReturnType<typeof mergeRooms> | null;
  if (r?.ok) select({ kind: "room", id: r.roomId });
  else if (r) notify(tr(`merge.${r.reason}` as MsgKey));
}

export function splitWallAt(wallId: Id) {
  const { apply, select } = useStore.getState();
  let nodeId: Id | null = null;
  apply((d) => {
    nodeId = splitWallInHalf(d, wallId);
  });
  if (nodeId) select({ kind: "node", id: nodeId });
}

export function joinAtNode(nodeId: Id) {
  const { apply, select } = useStore.getState();
  let wallId: Id | null = null;
  apply((d) => {
    wallId = joinWallsAtNode(d, nodeId);
  });
  if (wallId) select({ kind: "wall", id: wallId });
}

export function straightenWall(wallId: Id) {
  useStore.getState().apply((d) => {
    const w = wallById(d, wallId);
    if (w) w.bulge = 0;
  });
}

/** Door: "side" opens it to the other side of the wall, "hinge" moves the hinge to the other jamb. */
export function flipOpening(id: Id, what: "side" | "hinge" = "side") {
  useStore.getState().apply((d) => {
    const o = d.openings.find((x) => x.id === id);
    if (!o) return;
    if (what === "side") o.flip = !o.flip;
    else o.hingeEnd = !o.hingeEnd;
  });
}

/** Turn a door into a window or vice versa, using the default sizes and material for the new type. */
export function convertOpening(id: Id) {
  useStore.getState().apply((d) => {
    const o = d.openings.find((x) => x.id === id);
    const w = o && wallById(d, o.wallId);
    if (!o || !w) return;
    const type = o.type === "door" ? "window" : "door";
    o.type = type;
    o.sill = type === "door" ? 0 : 1.0;
    o.height = Math.min(type === "door" ? 2.1 : 1.2, w.height - o.sill - 0.05);
    o.materialId = d.materials.find((m) => m.category === type)?.id ?? "";
  });
}

export function addOpeningAt(wallId: Id, type: "door" | "window", at: Vec) {
  const { apply, select, notify } = useStore.getState();
  let id: Id | null = null;
  apply((d) => {
    const w = wallById(d, wallId);
    if (!w) return;
    const [a, b] = wallEnds(d, w);
    id = addOpening(d, wallId, type, dist(a, projectOnSegment(at, a, b).point));
  });
  if (id) select({ kind: "opening", id });
  else notify(tr("menu.noRoom"));
}

export function selectAllOnLevel() {
  const { plan, activeLevelId, select } = useStore.getState();
  const walls = plan.walls.filter((w) => w.levelId === activeLevelId);
  const wallIds = new Set(walls.map((w) => w.id));
  select([
    ...walls.map((w) => ({ kind: "wall" as const, id: w.id })),
    ...plan.openings.filter((o) => wallIds.has(o.wallId)).map((o) => ({ kind: "opening" as const, id: o.id })),
    ...plan.rooms.filter((r) => r.levelId === activeLevelId).map((r) => ({ kind: "room" as const, id: r.id })),
    ...(plan.notes ?? []).filter((n) => n.levelId === activeLevelId).map((n) => ({ kind: "note" as const, id: n.id })),
  ]);
}

/** A note whose text box should take the focus when its panel opens (just created, or double-clicked). */
export const noteFocus = { id: null as Id | null };

/** Select a note and open its text for editing. */
export function editNote(id: Id) {
  const { select, setTab } = useStore.getState();
  noteFocus.id = id;
  select({ kind: "note", id });
  setTab("properties");
}

/** Add a text note at a plan point on the active level and start editing it. */
export function addNoteAt(at: Vec) {
  const { apply, activeLevelId, setTool } = useStore.getState();
  const id = uid("n");
  apply((d) => { (d.notes ??= []).push({ id, levelId: activeLevelId, x: at.x, y: at.y, text: tr("note.default") }); });
  setTool("select");
  editNote(id);
}

/** Put a room's name label back in its automatic spot. */
export function resetRoomLabel(roomId: Id) {
  useStore.getState().apply((d) => {
    const r = d.rooms.find((x) => x.id === roomId);
    if (r) delete r.labelOffset;
  });
}

/** Change how a door opens; widens it to the usual size for the style when there is room. */
export function setDoorStyle(id: Id, style: DoorStyle) {
  useStore.getState().apply((d) => {
    const o = d.openings.find((x) => x.id === id);
    const w = o && wallById(d, o.wallId);
    if (!o || !w || o.type !== "door") return;
    if (style === "swing") delete o.style;
    else o.style = style;
    const want = DOOR_STYLE_WIDTH[style];
    if (o.width < want) {
      const fit = fitOpening(d, w, want, o.offset, o.width, o.id);
      if (fit) Object.assign(o, fit);
    }
  });
}

export function exportPlanFile() {
  const { plan } = useStore.getState();
  const blob = new Blob([JSON.stringify(plan, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = plan.name.replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || "alicerce";
  a.href = url;
  a.download = `${safe}.alicerce.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Show or hide every dimension line in the plan. */
export function setDimensionsVisible(visible: boolean) {
  useStore.getState().apply((d) => { d.settings.showDimensions = visible; });
}

/** Show or hide the dimension lines of some walls (turns the plan-wide setting on when showing). */
export function setWallDimensions(wallIds: Id[], visible: boolean) {
  const ids = new Set(wallIds);
  useStore.getState().apply((d) => {
    for (const w of d.walls) {
      if (!ids.has(w.id)) continue;
      if (visible) delete w.hideDimension;
      else w.hideDimension = true;
    }
    if (visible) d.settings.showDimensions = true;
  });
}
