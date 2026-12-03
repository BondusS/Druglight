import { useState } from "react";
import { Header } from "./components/Header";
import { SearchBar } from "./components/SearchBar";
import { SettingsPanel } from "./components/SettingsPanel";
import { Transcript } from "./components/Transcript";
import { scenariosOf, type DemandInputs } from "./stub/calc";
import { periodById } from "./stub/periods";
import { decide } from "./stub/recommend";
import { buildReport, downloadMarkdown, reportFilename } from "./stub/report";
import { useRun } from "./state/run";
import { useSettings } from "./state/settings";

export function App() {
  const { settings, patch, label } = useSettings();
  const run = useRun();
  const [disease, setDisease] = useState("");
  const [periodId, setPeriodId] = useState("a-b");
  const [hint, setHint] = useState("");
  const [navOpen, setNavOpen] = useState(() => !window.matchMedia("(max-width: 960px)").matches);

  const selected = run.candidates.find((item) => item.id === run.selectedId) ?? null;
  const demand: DemandInputs | null = selected
    ? {
        eligible: selected.demand.eligible,
        access: selected.demand.access,
        months: selected.demand.months,
        packsPerMonth: selected.demand.packsPerMonth,
        price: run.sliders.price,
        share: run.sliders.share,
        launchYear: run.sliders.launchYear,
      }
    : null;
  const scenarios = demand ? scenariosOf(demand) : [];
  const decision =
    selected && demand
      ? decide(
          selected.dossier.baseAction,
          selected.dossier.basis,
          selected.dossier.risk,
          selected.dossier.revisionText,
          demand,
          settings.instructions,
        )
      : null;
  const recalculated = selected
    ? run.sliders.price !== run.defaults.price ||
      run.sliders.share !== run.defaults.share ||
      run.sliders.launchYear !== run.defaults.launchYear
    : false;

  function onSearch() {
    if (!disease.trim()) {
      setHint("Введите заболевание.");
      return;
    }
    setHint("");
    void run.search(disease, periodId);
  }

  function onDownload() {
    if (!selected || !demand || !decision) return;
    const markdown = buildReport({
      disease: run.disease,
      period: periodById(run.periodId),
      candidate: selected,
      modelLabel: label,
      instructions: settings.instructions,
      items: run.items,
      demand,
      defaults: run.defaults,
      sliders: run.sliders,
      decision,
    });
    downloadMarkdown(markdown, reportFilename(run.disease, selected.name));
  }

  return (
    <div className="app">
      <div className="aurora" aria-hidden="true" />
      <div className="grid" aria-hidden="true" />
      <Header phase={run.phase} navOpen={navOpen} onToggleNav={() => setNavOpen((open) => !open)} />
      <div className={`shell${navOpen ? "" : " is-nav-closed"}`}>
        {navOpen ? <SettingsPanel settings={settings} onChange={patch} /> : null}
        <main>
          <SearchBar
            disease={disease}
            periodId={periodId}
            hint={hint}
            onDisease={(value) => {
              setDisease(value);
              if (hint) setHint("");
            }}
            onPeriod={setPeriodId}
            onSearch={onSearch}
          />
          <Transcript
            phase={run.phase}
            modelLabel={label}
            disease={run.disease}
            items={run.items}
            candidates={run.candidates}
            selectedId={run.selectedId}
            selected={selected}
            demand={demand}
            scenarios={scenarios}
            decision={decision}
            sliders={run.sliders}
            recalculated={recalculated}
            onSelect={(id) => void run.select(id, settings.instructions)}
            onSliders={run.setSliders}
            onDownload={onDownload}
          />
        </main>
      </div>
    </div>
  );
}
