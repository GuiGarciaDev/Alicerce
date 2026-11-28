import { useEffect, useMemo } from "react";
import { useStore } from "../store/store";
import { newExampleProject } from "../store/projects";
import { EXAMPLES, type ExampleId } from "../core/example";
import { withCurrency } from "../core/currency";
import { planThumbnail } from "../core/thumbnail";
import { summarize } from "../store/projects";
import { useFormat, useT, type MsgKey } from "../i18n";
import { Icon } from "./controls";

/** "Load example": pick one of the example houses. It opens as a new project. */
export function ExamplesDialog() {
  const t = useT();
  const fmt = useFormat();
  const open = useStore((s) => s.examplesOpen);
  const setOpen = useStore((s) => s.setExamplesOpen);
  const locale = useStore((s) => s.locale);
  const currency = useStore((s) => s.plan.settings.currency);

  // Built once per language/currency while the dialog is open, for the previews and figures.
  const items = useMemo(() => {
    if (!open) return [];
    return EXAMPLES.map((ex) => {
      const plan = withCurrency(ex.build(locale).plan, currency);
      return { id: ex.id, thumbnail: planThumbnail(plan, 360, 240), summary: summarize(plan) };
    });
  }, [open, locale, currency]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, setOpen]);

  if (!open) return null;
  const close = () => setOpen(false);
  const pick = async (id: ExampleId) => {
    close();
    await newExampleProject(id);
  };

  return (
    <div className="overlay" onPointerDown={(e) => e.target === e.currentTarget && close()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="examples-title">
        <div className="dialog-head">
          <div>
            <h2 id="examples-title">{t("examples.title")}</h2>
            <span className="hint">{t("examples.subtitle")}</span>
          </div>
          <button className="icon-btn" onClick={close} aria-label={t("projects.close")}><Icon name="close" /></button>
        </div>

        <div className="project-grid example-grid">
          {items.map((ex) => (
            <article key={ex.id} className="project-card">
              <button className="project-thumb" onClick={() => pick(ex.id)} title={t("examples.use")}>
                <img alt="" src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(ex.thumbnail)}`} />
              </button>
              <div className="project-body">
                <h3 className="project-name">{t(`example.${ex.id}.name` as MsgKey)}</h3>
                <p className="example-desc">{t(`example.${ex.id}.desc` as MsgKey)}</p>
                <div className="project-stats">
                  <span>{t(ex.summary.levels > 1 ? "examples.floorsN" : "examples.floors1").replace("{n}", String(ex.summary.levels))}</span>
                  <span>{fmt.m2(ex.summary.floorArea)}</span>
                  <span>{t("projects.rooms").replace("{n}", String(ex.summary.rooms))}</span>
                  <span className="strong">{fmt.money(ex.summary.total)}</span>
                </div>
                <div className="project-actions">
                  <button className="btn btn-solid btn-sm" onClick={() => pick(ex.id)}>{t("examples.use")}</button>
                </div>
              </div>
            </article>
          ))}
        </div>

        <p className="hint dialog-note">{t("examples.note")}</p>
      </div>
    </div>
  );
}
