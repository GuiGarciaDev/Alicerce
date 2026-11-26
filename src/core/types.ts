/**
 * Plan data model — the single source of truth.
 * Units: meters. 2D plan coordinates are (x, y) with y pointing "down" on screen.
 * In 3D, plan (x, y) maps to three.js (x, z) and height is three.js y.
 */

export type Id = string;

export interface Vec {
  x: number;
  y: number;
}

export interface Level {
  id: Id;
  name: string;
  /** Height of the floor above ground, in meters. */
  elevation: number;
  /** Default wall height for this level, in meters. */
  height: number;
  visible: boolean;
}

export interface PlanNode {
  id: Id;
  levelId: Id;
  x: number;
  y: number;
}

export interface Wall {
  id: Id;
  levelId: Id;
  a: Id;
  b: Id;
  /**
   * Curvature as a DXF-style bulge: tan(sweep / 4).
   * 0 = straight. Positive bends toward the left normal of a→b.
   */
  bulge: number;
  thickness: number;
  height: number;
  materialId: Id;
}

export type OpeningType = "door" | "window";

export interface Opening {
  id: Id;
  wallId: Id;
  type: OpeningType;
  /** Distance from wall node `a` to the opening center, along the wall. */
  offset: number;
  width: number;
  height: number;
  /** Height from floor to the bottom of the opening (0 for doors). */
  sill: number;
  /** Door swing side / hinge mirror. */
  flip: boolean;
  materialId: Id;
}

export interface Room {
  id: Id;
  levelId: Id;
  name: string;
  /** "auto" rooms are detected from enclosed walls; "manual" rooms are drawn as polygons. */
  source: "auto" | "manual";
  /** Auto rooms: a point inside the room, used to keep identity when walls change. */
  anchor?: Vec;
  /** Manual rooms: the polygon. */
  polygon?: Vec[];
  floorMaterialId: Id;
}

export type MaterialCategory = "floor" | "wall" | "paint" | "door" | "window";
export type MaterialUnit = "m2" | "un";

export interface Material {
  id: Id;
  category: MaterialCategory;
  /** Translation key for built-in materials. */
  nameKey?: string;
  /** User-defined name (overrides nameKey). */
  name?: string;
  unit: MaterialUnit;
  /** Price per unit in the plan currency. */
  price: number;
  /** Waste allowance in percent (e.g. 10 = +10%). */
  waste: number;
  /** Display color (hex). */
  color: string;
}

export interface PlanSettings {
  currency: string;
  gridSnap: number;
  defaultWallThickness: number;
  /** Openings smaller than this (m²) are NOT deducted from wall area. 0 = deduct all. */
  deductOpeningsMinArea: number;
  /** Paint applied to both faces of every wall. null = no paint line in the budget. */
  paintMaterialId: Id | null;
}

export interface Plan {
  schemaVersion: 1;
  name: string;
  levels: Level[];
  nodes: PlanNode[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  materials: Material[];
  settings: PlanSettings;
}
