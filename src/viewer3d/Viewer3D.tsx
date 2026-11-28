import "./threeLogging";
import { useEffect, useMemo, useRef } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { Grid, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Level, Plan, Vec } from "../core/types";
import { boundsOf } from "../core/geometry";
import { isCurved, materialById, wallById } from "../core/plan";
import { levelRooms } from "../core/rooms";
import { faceBand, facePolyline, levelFaces } from "../core/finishes";
import { rectFootprint, wallFrame, wallPieces } from "../core/wallGeometry";
import { useStore } from "../store/store";
import { useT } from "../i18n";

const FLOOR_T = 0.03;
const SLAB_T = 0.15;

/** Extrude a plan footprint vertically. Plan (x, y) → three (x, z); height → three y. */
function extrude(fp: Vec[], z0: number, z1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(fp.map((p) => new THREE.Vector2(p.x, -p.y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, z1 - z0), bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, z0, 0);
  return g;
}

const FINISH_GAP = 0.004;

/**
 * Thin vertical quads for the finished band of each wall face (tiles…), grouped by material.
 * Plan (x, y) maps to three (x, z); height is three y.
 */
function finishGeometries(plan: Plan, level: Level, rooms: ReturnType<typeof levelRooms>) {
  const byMat = new Map<string, number[]>();
  const quad = (out: number[], p: Vec, q: Vec, z0: number, z1: number) => {
    const y0 = level.elevation + z0;
    const y1 = level.elevation + z1;
    out.push(p.x, y0, p.y, q.x, y0, q.y, q.x, y1, q.y, p.x, y0, p.y, q.x, y1, q.y, p.x, y1, p.y);
  };
  for (const f of levelFaces(plan, level.id, rooms)) {
    if (!f.finish.materialId) continue;
    const w = wallById(plan, f.wallId)!;
    const rects = faceBand(plan, w, f);
    if (!rects.length) continue;
    const out = byMat.get(f.finish.materialId) ?? [];
    byMat.set(f.finish.materialId, out);
    const off = w.thickness / 2 + FINISH_GAP;
    if (isCurved(w)) {
      const line = facePolyline(plan, w, f.side, off);
      for (const r of rects) for (let i = 0; i < line.length - 1; i++) quad(out, line[i], line[i + 1], r.z0, r.z1);
      continue;
    }
    const { a, u, n } = wallFrame(plan, w);
    const k = f.side === "left" ? off : -off;
    const at = (s: number): Vec => ({ x: a.x + u.x * s + n.x * k, y: a.y + u.y * s + n.y * k });
    for (const r of rects) quad(out, at(r.s0), at(r.s1), r.z0, r.z1);
  }
  return [...byMat.entries()].map(([materialId, pos]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    return { materialId, geo: g };
  });
}

function useDisposable<T extends { dispose: () => void }>(make: () => T, deps: unknown[]): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(make, deps);
  useEffect(() => () => value.dispose(), [value]);
  return value;
}

function LevelMesh({ plan, level, selectedKey }: { plan: Plan; level: Level; selectedKey: string }) {
  const selectedIds = useMemo(() => new Set(selectedKey ? selectedKey.split(",") : []), [selectedKey]);
  const walls = useDisposable(() => {
    const parts = plan.walls
      .filter((w) => w.levelId === level.id && !selectedIds.has(w.id))
      .flatMap((w) => wallPieces(plan, w).map((p) => extrude(p.footprint, level.elevation + p.z0, level.elevation + p.z1)));
    const merged = parts.length ? mergeGeometries(parts.map((p) => { p.clearGroups(); return p; }), false) : new THREE.BufferGeometry();
    parts.forEach((p) => p.dispose());
    merged.computeVertexNormals();
    return merged;
  }, [plan, level, selectedIds]);

  const selected = useDisposable(() => {
    const ws = plan.walls.filter((w) => w.levelId === level.id && selectedIds.has(w.id));
    if (!ws.length) return new THREE.BufferGeometry();
    const parts = ws.flatMap((w) => wallPieces(plan, w)).map((p) => { const g = extrude(p.footprint, level.elevation + p.z0, level.elevation + p.z1); g.clearGroups(); return g; });
    const m = mergeGeometries(parts, false);
    parts.forEach((p) => p.dispose());
    return m;
  }, [plan, level, selectedIds]);

  const rooms = useMemo(() => levelRooms(plan, level.id), [plan, level.id]);

  const floors = useDisposable(() => {
    const group = { items: rooms.map((r) => ({ id: r.room.id, color: materialById(plan, r.room.floorMaterialId)?.color ?? "#ddd", floor: extrude(r.netPolygon, level.elevation, level.elevation + FLOOR_T), slab: level.elevation > 0.01 ? extrude(r.polygon, level.elevation - SLAB_T, level.elevation) : null })) };
    return { ...group, dispose: () => group.items.forEach((i) => { i.floor.dispose(); i.slab?.dispose(); }) };
  }, [rooms, plan, level]);

  const finishes = useDisposable(() => {
    const items = finishGeometries(plan, level, rooms);
    return { items, dispose: () => items.forEach((i) => i.geo.dispose()) };
  }, [plan, level, rooms]);

  const openings = useDisposable(() => {
    const items = plan.openings
      .map((o) => {
        const w = wallById(plan, o.wallId);
        if (!w || w.levelId !== level.id || isCurved(w)) return null;
        const f = wallFrame(plan, w);
        const thick = o.type === "window" ? 0.02 : 0.04;
        const fp = rectFootprint(f.a, f.u, f.n, o.offset - o.width / 2 + 0.02, o.offset + o.width / 2 - 0.02, thick / 2);
        const top = Math.min(w.height, o.sill + o.height);
        const m = materialById(plan, o.materialId);
        return { id: o.id, type: o.type, glass: o.type === "window" || !!m?.glass, color: m?.color ?? "#999", geo: extrude(fp, level.elevation + o.sill + (o.type === "door" ? FLOOR_T : 0), level.elevation + top - 0.01) };
      })
      .filter((x): x is NonNullable<typeof x> => !!x);
    return { items, dispose: () => items.forEach((i) => i.geo.dispose()) };
  }, [plan, level]);

  return (
    <group>
      <mesh geometry={walls} castShadow receiveShadow>
        <meshStandardMaterial color="#f4f4f2" roughness={0.9} />
      </mesh>
      <mesh geometry={selected} castShadow>
        <meshStandardMaterial color="#0090ff" roughness={0.6} />
      </mesh>
      {finishes.items.map((f) => (
        <mesh key={f.materialId} geometry={f.geo} receiveShadow>
          <meshStandardMaterial color={materialById(plan, f.materialId)?.color ?? "#cfe0e6"} roughness={0.35} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {floors.items.map((f) => (
        <group key={f.id}>
          <mesh geometry={f.floor} receiveShadow>
            <meshStandardMaterial color={f.color} roughness={0.85} />
          </mesh>
          {f.slab && (
            <mesh geometry={f.slab} castShadow receiveShadow>
              <meshStandardMaterial color="#d9d9d9" roughness={0.95} />
            </mesh>
          )}
        </group>
      ))}
      {openings.items.map((o) =>
        o.glass ? (
          <mesh key={o.id} geometry={o.geo}>
            <meshPhysicalMaterial color={o.color} transparent opacity={0.35} roughness={0.05} metalness={0} />
          </mesh>
        ) : (
          <mesh key={o.id} geometry={o.geo} castShadow>
            <meshStandardMaterial color={o.color} roughness={0.7} />
          </mesh>
        ),
      )}
    </group>
  );
}

/** Frame the whole house, accounting for the pane's aspect ratio. Runs on load, on "fit", and when the pane is resized. */
function CameraFit({ plan, fitRequest }: { plan: Plan; fitRequest: number }) {
  const { camera, controls, size } = useThree() as unknown as { camera: THREE.PerspectiveCamera; controls: { target: THREE.Vector3; update: () => void } | null; size: { width: number; height: number } };
  const done = useRef("");
  useEffect(() => {
    const key = `${fitRequest}:${Math.round(size.width / 50)}:${Math.round(size.height / 50)}`;
    if (!controls || done.current === key) return;
    done.current = key;
    const b = boundsOf(plan.nodes);
    const cx = b ? (b.min.x + b.max.x) / 2 : 0;
    const cz = b ? (b.min.y + b.max.y) / 2 : 0;
    const top = Math.max(0, ...plan.levels.map((l) => l.elevation + l.height));
    const w = b ? b.max.x - b.min.x : 8;
    const d = b ? b.max.y - b.min.y : 8;
    const radius = Math.max(3, 0.5 * Math.sqrt(w * w + d * d + top * top));
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * (size.width / Math.max(1, size.height)));
    const dist = (radius / Math.sin(Math.min(vfov, hfov) / 2)) * 1.05;
    const dir = new THREE.Vector3(0.62, 0.62, 0.8).normalize();
    controls.target.set(cx, top * 0.35, cz);
    camera.position.set(cx + dir.x * dist, top * 0.35 + dir.y * dist, cz + dir.z * dist);
    camera.near = 0.05;
    camera.far = 2000;
    camera.updateProjectionMatrix();
    controls.update();
  }, [controls, fitRequest, plan, camera, size.width, size.height]);
  return null;
}

export function Viewer3D() {
  const t = useT();
  const plan = useStore((s) => s.plan);
  const selection = useStore((s) => s.selection);
  const fitRequest = useStore((s) => s.fitRequest);
  const visible = plan.levels.filter((l) => l.visible);
  const selectedKey = selection.filter((i) => i.kind === "wall").map((i) => i.id).sort().join(",");

  return (
    <div className="viewer3d">
      {/* "percentage" = PCFShadowMap. three r183 removed PCFSoftShadowMap (R3F's default for `shadows`) and warned on every mount. */}
      <Canvas shadows="percentage" dpr={[1, 2]} camera={{ fov: 40, position: [14, 14, 18] }} gl={{ antialias: true, preserveDrawingBuffer: true }}>
        <color attach="background" args={["#f9f9f9"]} />
        <hemisphereLight args={["#ffffff", "#d9d9d9", 1.1]} />
        <directionalLight position={[12, 22, 9]} intensity={1.7} castShadow shadow-mapSize={[2048, 2048]} shadow-camera-left={-25} shadow-camera-right={25} shadow-camera-top={25} shadow-camera-bottom={-25} shadow-bias={-0.0004} />
        <directionalLight position={[-10, 8, -12]} intensity={0.35} />
        <mesh rotation-x={-Math.PI / 2} position-y={-0.002} receiveShadow>
          <planeGeometry args={[400, 400]} />
          <shadowMaterial opacity={0.12} />
        </mesh>
        <Grid infiniteGrid cellSize={1} sectionSize={5} cellColor="#e0e0e0" sectionColor="#cecece" fadeDistance={70} fadeStrength={1.5} position={[0, -0.001, 0]} />
        {visible.map((l) => <LevelMesh key={l.id} plan={plan} level={l} selectedKey={selectedKey} />)}
        <OrbitControls makeDefault enableDamping dampingFactor={0.12} maxPolarAngle={Math.PI / 2.05} />
        <CameraFit plan={plan} fitRequest={fitRequest} />
      </Canvas>
      <div className="viewer3d-hint mono-label">{plan.walls.length ? t("view3d.hint") : t("view3d.empty")}</div>
    </div>
  );
}
