import type { Plan, Vec } from "./types";
import { boundsOf } from "./geometry";
import { materialById, sortedLevels } from "./plan";
import { levelRooms } from "./rooms";
import { wallFootprint } from "./wallGeometry";

/** A small SVG preview of the lowest floor that has walls (rooms tinted by floor color, walls dark). */
export function planThumbnail(plan: Plan, width = 240, height = 160): string {
  const level = sortedLevels(plan).find((l) => plan.walls.some((w) => w.levelId === l.id)) ?? plan.levels[0];
  const walls = plan.walls.filter((w) => w.levelId === level.id).map((w) => wallFootprint(plan, w));
  const rooms = levelRooms(plan, level.id);
  const b = boundsOf([...walls.flat(), ...rooms.flatMap((r) => r.polygon)]);
  const empty = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}"></svg>`;
  if (!b) return empty;
  const pad = 12;
  const s = Math.min((width - 2 * pad) / Math.max(0.1, b.max.x - b.min.x), (height - 2 * pad) / Math.max(0.1, b.max.y - b.min.y));
  const ox = (width - (b.max.x - b.min.x) * s) / 2;
  const oy = (height - (b.max.y - b.min.y) * s) / 2;
  const pts = (poly: Vec[]) => poly.map((p) => `${((p.x - b.min.x) * s + ox).toFixed(1)},${((p.y - b.min.y) * s + oy).toFixed(1)}`).join(" ");
  const roomSvg = rooms.map((r) => `<polygon points="${pts(r.netPolygon)}" fill="${materialById(plan, r.room.floorMaterialId)?.color ?? "#eee"}" fill-opacity="0.6"/>`).join("");
  const wallSvg = walls.map((w) => `<polygon points="${pts(w)}" fill="#202020"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${roomSvg}${wallSvg}</svg>`;
}
