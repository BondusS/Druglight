import { HORIZON_YEAR, THRESHOLD_REVENUE, THRESHOLD_YEAR, formulaLines, type DemandInputs, type ScenarioView } from "../stub/calc";
import { formatInt, formatPct, formatRub } from "../stub/format";
import { ACTION_LABEL, type Decision } from "../stub/recommend";
import type { Candidate } from "../stub/types";
import { ScenarioSliders } from "./ScenarioSliders";
import type { SliderState } from "../stub/types";

type DossierPanelProps = {
  candidate: Candidate;
  demand: DemandInputs;
  scenarios: ScenarioView[];
  decision: Decision;
  sliders: SliderState;
  recalculated: boolean;
  onSliders: (value: SliderState) => void;
  onDownload: () => void;
};

export function DossierPanel({
  candidate,
  demand,
  scenarios,
  decision,
  sliders,
  recalculated,
  onSliders,
  onDownload,
}: DossierPanelProps) {
  const neutral = scenarios.find((item) => item.id === "neutral");
  const lines = neutral ? formulaLines(demand, neutral.result) : [];
  const sections = [
    ["Когорта пациентов", candidate.dossier.cohort],
    ["Препарат и схема", candidate.dossier.regimen],
    ["Клинические доказательства", candidate.dossier.evidence],
    ["Годовая потребность в РФ", `${candidate.dossier.demandNote} ${candidate.demand.eligibleNote}`],
    ["Продуктовая гипотеза", candidate.dossier.hypothesis],
  ];

  return (
    <section className="dossier" aria-label="Досье кандидата">
      <header className="dossier-head">
        <div>
          <p className="rail-label">Досье</p>
          <h2>{candidate.name}</h2>
          <p className="alias">{candidate.dossier.aliasNote}</p>
        </div>
        <button type="button" className="download" onClick={onDownload}>
          Скачать отчёт .md
        </button>
      </header>

      <div className="sections">
        {sections.map(([title, body]) => (
          <section key={title}>
            <h3>{title}</h3>
            <p>{body}</p>
          </section>
        ))}
      </div>

      <section className="axes">
        <h3>Перспективность</h3>
        <p className="quiet">Четыре оси. В один балл не складываются.</p>
        <ul>
          {candidate.dossier.axes.map((axis) => (
            <li key={axis.title}>
              <span className={`stance is-${axis.stance}`}>{axis.stance}</span>
              <div>
                <strong>{axis.title}</strong>
                <p>{axis.finding}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="calc">
        <h3>Потребность и выручка</h3>
        <p className="quiet">
          Горизонт {HORIZON_YEAR}. Год выхода не умножает цену: он решает, сколько месяцев горизонта попадает в расчёт.
          {recalculated ? " Пересчёт без нового поиска." : ""}
        </p>
        <ScenarioSliders value={sliders} onChange={onSliders} />
        <div className="formula">
          {lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
        <div className="scenario-grid">
          {scenarios.map((item) => (
            <article key={item.id} className={item.id === "neutral" ? "is-neutral" : ""}>
              <h4>{item.label}</h4>
              <dl>
                <div>
                  <dt>Цена</dt>
                  <dd>{formatRub(item.price)}</dd>
                </div>
                <div>
                  <dt>Доля</dt>
                  <dd>{formatPct(item.share)}</dd>
                </div>
                <div>
                  <dt>Год</dt>
                  <dd>{item.launchYear}</dd>
                </div>
                <div>
                  <dt>Упаковки</dt>
                  <dd>{formatInt(item.result.packs)}</dd>
                </div>
                <div>
                  <dt>Выручка</dt>
                  <dd>{formatRub(item.result.revenue)}</dd>
                </div>
              </dl>
            </article>
          ))}
        </div>
        <p className="threshold">
          Порог: выручка нейтрального сценария ниже {formatRub(THRESHOLD_REVENUE)} или год выхода позже {THRESHOLD_YEAR}{" "}
          переводит разработку, лицензию или производство в «наблюдать». Уже сниженный приоритет порог не поднимает.
        </p>
      </section>

      <section className={`verdict${decision.tripped ? " is-tripped" : ""}`}>
        <p className="rail-label">Рекомендация</p>
        <h3>{ACTION_LABEL[decision.action]}</h3>
        {decision.tripped ? <p className="trip">Порог сработал. Действие взято из калькулятора.</p> : null}
        <p>{decision.basis}</p>
        <dl>
          <div>
            <dt>Основной риск</dt>
            <dd>{decision.risk}</dd>
          </div>
          <div>
            <dt>Условие пересмотра</dt>
            <dd>{decision.revision}</dd>
          </div>
        </dl>
      </section>

      <section className="notes">
        <div>
          <h3>Пробелы</h3>
          <ul>
            {candidate.dossier.gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
        <div>
          <h3>Допущения</h3>
          <ul>
            {candidate.dossier.assumptions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      </section>

      <footer className="dossier-foot">
        <p>Статус прогона: завершён. Числа считает калькулятор.</p>
        <button type="button" className="download" onClick={onDownload}>
          Скачать отчёт .md
        </button>
      </footer>
    </section>
  );
}
