import { create } from "zustand";
import { persist } from "zustand/middleware";
import { produce } from "immer";
import type { Id, Plan, WallSide } from "../core/types";
import { createPlan, normalizeOpenings, uid, upgradePlan } from "../core/plan";
import { syncRooms } from "../core/rooms";
import { examplePlan } from "../core/example";
import { withCurrency } from "../core/currency";
import { translate, type Locale } from "../i18n/messages";

export type Tool = "select" | "wall" | "arc" | "door" | "window" | "room" | "text" | "pan";
export type Layout = "2d" | "split" | "3d";
export type Tab = "properties" | "levels" | "budget" | "materials";
export type ItemKind = "wall" | "opening" | "room" | "node" | "note";
export interface Item {
  kind: ItemKind;
  id: Id;
}
export type SelectMode = "replace" | "toggle" | "add";

export const sameItem = (a: Item, b: Item) => a.kind === b.kind && a.id === b.id;

/** Drop selected items that no longer exist in the plan. */
function pruneSelection(plan: Plan, sel: Item[]): Item[] {
  const exists = (i: Item) =>
    i.kind === "wall" ? plan.walls.some((w) => w.id === i.id)
    : i.kind === "opening" ? plan.openings.some((o) => o.id === i.id)
    : i.kind === "room" ? plan.rooms.some((r) => r.id === i.id)
    : i.kind === "note" ? (plan.notes ?? []).some((n) => n.id === i.id)
    : plan.nodes.some((n) => n.id === i.id);
  const next = sel.filter(exists);
  return next.length === sel.length ? sel : next;
}

const HISTORY_LIMIT = 100;

interface State {
  plan: Plan;
  past: Plan[];
  future: Plan[];
  gestureBase: Plan | null;
  locale: Locale;
  tool: Tool;
  layout: Layout;
  tab: Tab;
  activeLevelId: Id;
  selection: Item[];
  /** Incremented to ask the 2D view to fit the drawing. */
  fitRequest: number;
  /** Short message shown as a toast. */
  notice: { text: string; at: number } | null;
  notify: (text: string) => void;
  /** Wall face pointed at in a panel, highlighted in the 2D view. */
  hoverFace: { wallId: Id; side: WallSide } | null;
  setHoverFace: (f: { wallId: Id; side: WallSide } | null) => void;

  /** Id of the open project in the browser's project list. */
  projectId: Id;
  /** The plan as last written to the project list (autosave skips it). */
  savedPlan: Plan | null;
  /** Bumped whenever the project list changes, so open lists reload. */
  projectsVersion: number;
  projectsOpen: boolean;
  setProjectsOpen: (open: boolean) => void;
  /** The "Load example" picker. */
  examplesOpen: boolean;
  setExamplesOpen: (open: boolean) => void;
  markSaved: (plan: Plan) => void;
  bumpProjects: () => void;
  /** Open a plan as a project: resets undo history, selection and view. */
  openPlan: (plan: Plan, projectId?: Id) => void;

  /** Change the plan. Rooms are re-synced after every change. */
  apply: (fn: (draft: Plan) => void, opts?: { transient?: boolean }) => void;
  startGesture: () => void;
  endGesture: () => void;
  /** Throw away the changes made since startGesture. */
  cancelGesture: () => void;
  undo: () => void;
  redo: () => void;
  setTool: (t: Tool) => void;
  setLayout: (l: Layout) => void;
  setTab: (t: Tab) => void;
  setLocale: (l: Locale) => void;
  setActiveLevel: (id: Id) => void;
  select: (items: Item | Item[] | null, mode?: SelectMode) => void;
  newPlan: () => void;
  requestFit: () => void;
}

function withRooms(plan: Plan, locale: Locale): Plan {
  return produce(plan, (d) => {
    syncRooms(d, (n) => `${translate(locale, "room.default")} ${n}`);
  });
}

function validLevel(plan: Plan, id: Id): Id {
  return plan.levels.some((l) => l.id === id) ? id : plan.levels[0].id;
}

const initialLocale: Locale = typeof navigator !== "undefined" && !navigator.language.startsWith("pt") ? "en-US" : "pt-BR";
const initialPlan = examplePlan(initialLocale);

export const useStore = create<State>()(
  persist(
    (set, get) => ({
      plan: initialPlan,
      past: [],
      future: [],
      gestureBase: null,
      locale: initialLocale,
      tool: "select",
      layout: "split",
      tab: "properties",
      activeLevelId: initialPlan.levels[0].id,
      selection: [],
      fitRequest: 0,
      notice: null,
      notify: (text) => set({ notice: { text, at: Date.now() } }),
      hoverFace: null,
      setHoverFace: (hoverFace) => set({ hoverFace }),

      projectId: uid("p"),
      savedPlan: null,
      projectsVersion: 0,
      projectsOpen: false,
      setProjectsOpen: (projectsOpen) => set({ projectsOpen }),
      examplesOpen: false,
      setExamplesOpen: (examplesOpen) => set({ examplesOpen, ...(examplesOpen ? { projectsOpen: false } : {}) }),
      markSaved: (savedPlan) => set({ savedPlan }),
      bumpProjects: () => set({ projectsVersion: get().projectsVersion + 1 }),
      openPlan: (p, projectId = uid("p")) => {
        const next = withRooms(produce(p, (d) => { upgradePlan(d); }), get().locale);
        set({
          plan: next,
          projectId,
          savedPlan: next,
          past: [],
          future: [],
          gestureBase: null,
          selection: [],
          activeLevelId: next.levels[0].id,
          fitRequest: get().fitRequest + 1,
        });
      },

      apply: (fn, opts) => {
        const { plan, locale, past, gestureBase, selection } = get();
        const next = withRooms(produce(plan, (d) => { fn(d); normalizeOpenings(plan, d); }), locale);
        if (next === plan) return;
        const sel = pruneSelection(next, selection);
        if (opts?.transient || gestureBase) {
          set({ plan: next, selection: sel });
        } else {
          set({ plan: next, selection: sel, past: [...past, plan].slice(-HISTORY_LIMIT), future: [] });
        }
      },
      startGesture: () => set({ gestureBase: get().plan }),
      cancelGesture: () => {
        const { gestureBase } = get();
        if (gestureBase) set({ plan: gestureBase, gestureBase: null, selection: pruneSelection(gestureBase, get().selection) });
      },
      endGesture: () => {
        const { gestureBase, plan, past } = get();
        if (gestureBase && gestureBase !== plan) set({ past: [...past, gestureBase].slice(-HISTORY_LIMIT), future: [] });
        set({ gestureBase: null });
      },
      undo: () => {
        const { past, plan, future, activeLevelId } = get();
        if (!past.length) return;
        const prev = past[past.length - 1];
        set({ plan: prev, past: past.slice(0, -1), future: [plan, ...future], selection: [], activeLevelId: validLevel(prev, activeLevelId) });
      },
      redo: () => {
        const { past, plan, future, activeLevelId } = get();
        if (!future.length) return;
        const next = future[0];
        set({ plan: next, past: [...past, plan], future: future.slice(1), selection: [], activeLevelId: validLevel(next, activeLevelId) });
      },
      setTool: (tool) => set({ tool, selection: tool === "select" ? get().selection : [] }),
      setLayout: (layout) => set({ layout }),
      setTab: (tab) => set({ tab }),
      setLocale: (locale) => set({ locale }),
      setActiveLevel: (activeLevelId) => set({ activeLevelId, selection: [], hoverFace: null }),
      select: (items, mode = "replace") => {
        const list = items ? (Array.isArray(items) ? items : [items]) : [];
        const cur = get().selection;
        let next: Item[];
        if (mode === "replace") next = list;
        else if (mode === "add") next = [...cur, ...list.filter((i) => !cur.some((c) => sameItem(c, i)))];
        else {
          next = cur.filter((c) => !list.some((i) => sameItem(c, i)));
          for (const i of list) if (!cur.some((c) => sameItem(c, i))) next.push(i);
        }
        set(next.length ? { selection: next, tab: "properties", hoverFace: null } : { selection: next, hoverFace: null });
      },
      newPlan: () => {
        const { locale, plan } = get();
        // A new plan keeps the currency of the one you were on (built-in prices converted).
        get().openPlan(withCurrency(createPlan(locale === "pt-BR" ? "Nova planta" : "New plan", translate(locale, "level.default")), plan.settings.currency));
      },
      requestFit: () => set({ fitRequest: get().fitRequest + 1 }),
    }),
    {
      name: "alicerce.v1",
      version: 1,
      partialize: (s) => ({ plan: s.plan, locale: s.locale, layout: s.layout, activeLevelId: s.activeLevelId, projectId: s.projectId }),
      merge: (persisted, current) => {
        const p = persisted as Partial<State> | undefined;
        if (!p?.plan || p.plan.schemaVersion !== 1) return current;
        const plan = produce(p.plan, (d) => { upgradePlan(d); });
        return { ...current, ...p, plan, activeLevelId: validLevel(plan, p.activeLevelId ?? "") };
      },
    },
  ),
);

/** Parse and validate a plan file. Throws on invalid input. */
export function parsePlanFile(text: string): Plan {
  const data = JSON.parse(text);
  if (!data || data.schemaVersion !== 1 || !Array.isArray(data.levels) || !data.levels.length) throw new Error("invalid plan");
  for (const key of ["nodes", "walls", "openings", "rooms", "materials"]) if (!Array.isArray(data[key])) throw new Error("invalid plan");
  if (!data.settings) throw new Error("invalid plan");
  return data as Plan;
}
