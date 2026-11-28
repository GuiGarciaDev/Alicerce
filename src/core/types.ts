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
  /**
   * Per-side finish overrides. A side without an override follows the room on that side
   * (or gets paint only when there is no room there, e.g. outside the house).
   */
  finishes?: Partial<Record<WallSide, WallFinish>>;
  /** Hide this wall's dimension line in the 2D view. */
  hideDimension?: boolean;
}

/** "left" is the side to the left of a→b (the +perp direction), "right" the other one. */
export type WallSide = "left" | "right";

/** What covers one face of a wall. */
export interface WallFinish {
  /** A "finish" material (tiles, stone…) applied from the floor up. null = paint only. */
  materialId: Id | null;
  /** Height of the tiled band in meters; null = up to the top of the wall. Paint covers the rest. */
  height: number | null;
}

export type OpeningType = "door" | "window";

/** How a door opens: one hinged leaf, two hinged leaves, or panels sliding along the wall. */
export type DoorStyle = "swing" | "double" | "sliding";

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
  /** Door opens to the other side of the wall (toward -normal instead of +normal). */
  flip: boolean;
  /** Door hinge sits at the end of the opening farther from wall node `a`. */
  hingeEnd?: boolean;
  /** Doors only. Missing = "swing". */
  style?: DoorStyle;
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
  /** Finish of the room's walls (each wall side can override it). Missing = paint only. */
  wallFinish?: WallFinish;
  /** Ceiling lining (plaster, PVC…). null/missing = none. */
  ceilingMaterialId?: Id | null;
  /** Open to the sky (balcony, yard): no ceiling, no roof, and its walls count as outside walls. */
  open?: boolean;
  /** Where the user dragged the name label, relative to its automatic position. */
  labelOffset?: Vec;
}

/** Free text placed on the 2D plan (notes, details). */
export interface Note {
  id: Id;
  levelId: Id;
  x: number;
  y: number;
  text: string;
  /** Text size on screen. Missing = "m". */
  size?: NoteSize;
}

export type NoteSize = "s" | "m" | "l";

export type MaterialCategory = "floor" | "wall" | "finish" | "paint" | "ceiling" | "roof" | "door" | "window";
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
  /** Doors: glazed, drawn see-through in 3D. */
  glass?: boolean;
}

export interface PlanSettings {
  currency: string;
  gridSnap: number;
  defaultWallThickness: number;
  /** Openings smaller than this (m²) are NOT deducted from wall area. 0 = deduct all. */
  deductOpeningsMinArea: number;
  /** Paint for indoor wall faces not covered by a finish. null = no paint line in the budget. */
  paintMaterialId: Id | null;
  /** Paint for outdoor wall faces (no room, or an open room, on that side). null = none. */
  exteriorPaintMaterialId: Id | null;
  roof: RoofSettings;
  /** Dimension lines on walls in the 2D view (missing = shown). */
  showDimensions?: boolean;
}

/** Simple roof estimate: covered area not under another floor, sloped, plus eaves. */
export interface RoofSettings {
  /** null = no roof in the budget. */
  materialId: Id | null;
  /** Slope in percent (35 = 35 cm up per meter). */
  slope: number;
  /** Eaves overhang past the outside walls, m. */
  overhang: number;
}

export interface Plan {
  schemaVersion: 1;
  name: string;
  levels: Level[];
  nodes: PlanNode[];
  walls: Wall[];
  openings: Opening[];
  rooms: Room[];
  /** Text notes on the 2D plan. Missing in plans saved before notes existed. */
  notes?: Note[];
  materials: Material[];
  settings: PlanSettings;
}
