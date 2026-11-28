import type { Id, Plan } from "../core/types";
import { uid } from "../core/plan";
import { computeBudget } from "../core/costs";
import { levelRooms } from "../core/rooms";
import { planThumbnail } from "../core/thumbnail";
import { buildExample, type ExampleId } from "../core/example";
import { withCurrency } from "../core/currency";
import { translate } from "../i18n/messages";
import { useStore, parsePlanFile } from "./store";
import { deleteProject, getProject, listProjects, putProject, requestPersistentStorage, type ProjectRecord, type ProjectSummary } from "./projectsDb";

const SAVE_DELAY = 500;

export function summarize(plan: Plan): ProjectSummary {
  const b = computeBudget(plan);
  return {
    rooms: plan.levels.reduce((n, l) => n + levelRooms(plan, l.id).length, 0),
    floorArea: b.floorArea,
    builtArea: Object.values(b.builtArea).reduce((s, a) => s + a, 0),
    total: b.total,
    levels: plan.levels.length,
    currency: plan.settings.currency,
  };
}

async function writeProject(id: Id, plan: Plan, touch = true) {
  const existing = await getProject(id);
  const now = Date.now();
  await putProject({
    id,
    name: plan.name,
    createdAt: existing?.createdAt ?? now,
    updatedAt: touch || !existing ? now : existing.updatedAt,
    plan,
    summary: summarize(plan),
    thumbnail: planThumbnail(plan),
  });
}

// ---------------------------------------------------------------------------
// Autosave: every change to the open plan is written to the project list.
// ---------------------------------------------------------------------------

let timer: ReturnType<typeof setTimeout> | null = null;
let pending: Promise<void> = Promise.resolve();

async function saveNow() {
  timer = null;
  const { plan, projectId, savedPlan, markSaved, bumpProjects } = useStore.getState();
  if (plan === savedPlan) return;
  markSaved(plan);
  pending = writeProject(projectId, plan).then(bumpProjects, (e) => console.error("Autosave failed", e));
  await pending;
}

/** Write any pending change right away (before switching projects). */
export async function flushAutosave() {
  if (timer) {
    clearTimeout(timer);
    await saveNow();
  }
  await pending;
}

export function startAutosave() {
  requestPersistentStorage();
  // Make sure the plan restored from the last visit is in the list (and up to date there),
  // without marking it as freshly edited.
  const { plan, projectId, markSaved, bumpProjects } = useStore.getState();
  markSaved(plan);
  pending = writeProject(projectId, plan, false)
    .then(bumpProjects)
    .catch((e) => console.error("Couldn't open the project list", e));

  return useStore.subscribe((s, prev) => {
    if (s.plan === prev.plan || s.plan === s.savedPlan) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(saveNow, SAVE_DELAY);
  });
}

// ---------------------------------------------------------------------------
// Project commands
// ---------------------------------------------------------------------------

const tr = (key: Parameters<typeof translate>[1]) => translate(useStore.getState().locale, key);

/** Open a plan as a new project and save it right away. */
async function openAsNew(plan: Plan) {
  await flushAutosave();
  const id = uid("p");
  useStore.getState().openPlan(plan, id);
  const opened = useStore.getState().plan;
  await writeProject(id, opened);
  useStore.getState().bumpProjects();
}

export async function newProject() {
  await flushAutosave();
  useStore.getState().newPlan();
  const { plan, projectId, bumpProjects } = useStore.getState();
  await writeProject(projectId, plan);
  bumpProjects();
}

/** Open an example house as a new project, in the currency of the plan you were on. */
export function newExampleProject(id: ExampleId = "twoStory") {
  const { locale, plan } = useStore.getState();
  return openAsNew(withCurrency(buildExample(id, locale), plan.settings.currency));
}

export function importProjectFile() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,application/json";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      await openAsNew(parsePlanFile(await file.text()));
      useStore.getState().setProjectsOpen(false);
    } catch {
      useStore.getState().notify(tr("action.importError"));
    }
  };
  input.click();
}

export async function openProject(id: Id) {
  if (id === useStore.getState().projectId) return;
  await flushAutosave();
  const rec = await getProject(id);
  if (!rec) return;
  useStore.getState().openPlan(rec.plan, rec.id);
}

export async function duplicateProject(id: Id) {
  await flushAutosave();
  const rec = await getProject(id);
  if (!rec) return;
  const name = `${rec.name}${tr("projects.copySuffix")}`;
  const copy: ProjectRecord = { ...rec, id: uid("p"), name, plan: { ...rec.plan, name }, createdAt: Date.now(), updatedAt: Date.now() };
  await putProject(copy);
  useStore.getState().bumpProjects();
}

export async function renameProject(id: Id, name: string) {
  const st = useStore.getState();
  if (id === st.projectId) {
    st.apply((d) => { d.name = name; });
    return flushAutosave();
  }
  const rec = await getProject(id);
  if (!rec) return;
  await putProject({ ...rec, name, plan: { ...rec.plan, name }, updatedAt: Date.now() });
  st.bumpProjects();
}

/** Delete a project. If it is the open one, open the most recent other project (or a new plan). */
export async function removeProject(id: Id) {
  await flushAutosave();
  await deleteProject(id);
  const st = useStore.getState();
  if (id === st.projectId) {
    const next = (await listProjects())[0];
    const rec = next && (await getProject(next.id));
    if (rec) st.openPlan(rec.plan, rec.id);
    else await newProject();
  }
  useStore.getState().bumpProjects();
}

export { listProjects };
