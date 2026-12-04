import { useEffect, useRef } from "react";
import type { DemandInputs, ScenarioView } from "../stub/calc";
import type { Decision } from "../stub/recommend";
import type { Candidate, Phase, SliderState, TranscriptItem } from "../stub/types";
import { CandidateList } from "./CandidateList";
import { DossierPanel } from "./DossierPanel";
import { PromptBadge } from "./PromptBadge";
import { ReasoningBlock } from "./ReasoningBlock";
import { ToolCall } from "./ToolCall";

type TranscriptProps = {
  phase: Phase;
  modelLabel: string;
  disease: string;
  items: TranscriptItem[];
  candidates: Candidate[];
  selectedId: string | null;
  selected: Candidate | null;
  demand: DemandInputs | null;
  scenarios: ScenarioView[];
  decision: Decision | null;
  sliders: SliderState;
  recalculated: boolean;
  onSelect: (id: string) => void;
  onSliders: (value: SliderState) => void;
  onDownload: () => void;
};

export function Transcript({
  phase,
  modelLabel,
  disease,
  items,
  candidates,
  selectedId,
  selected,
  demand,
  scenarios,
  decision,
  sliders,
  recalculated,
  onSelect,
  onSliders,
  onDownload,
}: TranscriptProps) {
  const endRef = useRef<HTMLDivElement>(null);
  const lastId = items[items.length - 1]?.id ?? "";
  const live = items.reduce((sum, item) => sum + (item.kind === "reasoning" ? item.text.length : 0), 0);
  const act1 = items.filter((item) => item.act === 1);
  const act2 = items.filter((item) => item.act === 2);
  const showCards = phase === "candidates" || phase === "analyzing" || phase === "report";

  useEffect(() => {
    endRef.current?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "end",
    });
  }, [lastId, phase, live]);

  return (
    <div className="transcript">
      <div className="stage">
        {phase === "idle" ? <Idle /> : null}
        {phase !== "idle" ? (
          <div className="run-head">
            <span>Druglight</span>
            <span>контур · {modelLabel}</span>
            <span className="run-disease">{disease}</span>
          </div>
        ) : null}
        {act1.length > 0 ? <ol className="timeline">{act1.map((item) => <Step key={item.id} item={item} />)}</ol> : null}
        {showCards ? <CandidateList candidates={candidates} selectedId={selectedId} onSelect={onSelect} /> : null}
        {act2.length > 0 ? <ol className="timeline">{act2.map((item) => <Step key={item.id} item={item} />)}</ol> : null}
        {phase === "report" && selected && demand && decision ? (
          <DossierPanel
            candidate={selected}
            demand={demand}
            scenarios={scenarios}
            decision={decision}
            sliders={sliders}
            recalculated={recalculated}
            onSliders={onSliders}
            onDownload={onDownload}
          />
        ) : null}
        <div ref={endRef} />
      </div>
    </div>
  );
}

function Step({ item }: { item: TranscriptItem }) {
  return (
    <li className={`step is-${item.kind}`}>
      <span className="node" aria-hidden="true" />
      {item.kind === "reasoning" ? <ReasoningBlock text={item.text} done={item.done} /> : null}
      {item.kind === "tool" ? (
        <ToolCall name={item.name} detail={item.detail} status={item.status} result={item.result} />
      ) : null}
      {item.kind === "prompt" ? <PromptBadge blocks={item.blocks} /> : null}
    </li>
  );
}

function Idle() {
  return (
    <section className="idle">
      <div className="idle-radar" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <h2>Заболевание, против которого смотрим решения</h2>
      <p>Дальше — поиск по каталогу источников БИОСБОРКА, карточки кандидатов и досье с расчётом.</p>
      <ol>
        <li>Каталог реестров, без эмбеддингов</li>
        <li>Модель отбирает кандидатов</li>
        <li>Досье, три сценария, отчёт</li>
      </ol>
    </section>
  );
}
